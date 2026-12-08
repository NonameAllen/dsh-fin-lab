/** 量化引擎：技术快照、多因子打分、横截面排名、组合权重与轻量回测。 */
import {
  annualVol,
  annualizedReturn,
  atr,
  clamp,
  correlation,
  highest,
  lowest,
  maxDrawdown,
  percentileRank,
  returns,
  rsi,
  sharpe,
  sma,
} from './indicators.js'
import * as market from './market.js'
import { newsFor } from './news.js'
import { scoreForWeek } from './scoring.js'

const pct = (v) => (Number.isFinite(v) ? Math.round(v * 10000) / 100 : null)

/** 由 K 线计算技术面快照 */
export function technicalSnapshot(klines) {
  const rows = (klines ?? []).filter((k) => Number.isFinite(k.close))
  if (rows.length < 20) {
    return { bars: rows.length, insufficient: true }
  }
  const closes = rows.map((k) => k.close)
  const highs = rows.map((k) => (Number.isFinite(k.high) ? k.high : k.close))
  const lows = rows.map((k) => (Number.isFinite(k.low) ? k.low : k.close))
  const volumes = rows.map((k) => (Number.isFinite(k.volume) ? k.volume : 0))
  const i = closes.length - 1

  const ma5 = sma(closes, 5)[i]
  const ma10 = sma(closes, 10)[i]
  const ma20 = sma(closes, 20)[i]
  const ma60 = sma(closes, 60)[i]
  const rsi14 = rsi(closes, 14)[i]
  const atr14 = atr(highs, lows, closes, 14)[i]
  const daily = returns(closes)
  const vol20 = annualVol(daily.slice(-20))
  const high60 = highest(closes, 60)[i]
  const low60 = lowest(closes, 60)[i]
  const vol5 = sma(volumes, 5)[i]
  const vol20avg = sma(volumes, 20)[i]

  const close = closes[i]
  return {
    bars: rows.length,
    asOf: rows[i].date,
    close,
    ma5,
    ma10,
    ma20,
    ma60,
    rsi14,
    atrPct: atr14 && close ? atr14 / close : null,
    vol20,
    high60,
    low60,
    drawdown60: high60 ? close / high60 - 1 : null,
    mom20: closes.length > 20 ? closes[i] / closes[i - 20] - 1 : null,
    mom60: closes.length > 60 ? closes[i] / closes[i - 60] - 1 : null,
    volumeSurge: vol20avg ? vol5 / vol20avg : null,
    aligned: Boolean(ma5 && ma20 && ma60 && ma5 > ma20 && ma20 > ma60),
    aboveYearLine: Boolean(ma60 && close > ma60),
  }
}

/**
 * 技术面打分（0~100），并给出各分项。
 * 设计取向：趋势跟随 + 温和动量 + 控制波动，避免追高与高波动标的。
 */
export function scoreTechnical(snap) {
  if (!snap || snap.insufficient) {
    return { total: null, parts: {}, reasons: ['历史数据不足，无法评分'] }
  }
  const reasons = []
  const momentum =
    clamp(((snap.mom20 ?? 0) * 2.2 + (snap.mom60 ?? 0) * 1.6 + 0.12) / 0.6, 0, 1) ?? 0
  const trend =
    (snap.aligned ? 1 : 0.45) * 0.6 +
    (snap.aboveYearLine ? 0.25 : 0) +
    (snap.close > (snap.ma20 ?? snap.close) ? 0.15 : 0)
  const rsiScore = clamp(1 - Math.abs((snap.rsi14 ?? 55) - 58) / 32, 0, 1) ?? 0.5
  const volScore = clamp(1 - ((snap.vol20 ?? 0.35) - 0.15) / 0.45, 0, 1) ?? 0.5
  const ddScore = clamp(1 - Math.abs(snap.drawdown60 ?? 0) / 0.3, 0, 1) ?? 0.5
  const volumeScore = clamp(((snap.volumeSurge ?? 1) - 0.7) / 0.9, 0, 1) ?? 0.5

  const parts = {
    动量: Math.round(momentum * 100),
    趋势: Math.round(trend * 100),
    RSI位置: Math.round(rsiScore * 100),
    波动控制: Math.round(volScore * 100),
    回撤控制: Math.round(ddScore * 100),
    量能: Math.round(volumeScore * 100),
  }
  const total = Math.round(
    momentum * 24 + trend * 26 + rsiScore * 14 + volScore * 14 + ddScore * 12 + volumeScore * 10,
  )

  if (snap.aligned) reasons.push('MA5/MA20/MA60 多头排列')
  else if (snap.aboveYearLine) reasons.push('站在 60 日均线上方，但均线尚未完全多头')
  else reasons.push('均线仍处空头，趋势未确认')

  if ((snap.mom20 ?? 0) > 0.08) reasons.push(`近 20 日涨幅 ${pct(snap.mom20)}%，动量强但需防追高`)
  if ((snap.rsi14 ?? 50) > 75) reasons.push(`RSI ${Math.round(snap.rsi14)}，短线过热`)
  if ((snap.rsi14 ?? 50) < 30) reasons.push(`RSI ${Math.round(snap.rsi14)}，超卖区，可能反弹也可能继续下跌`)
  if ((snap.drawdown60 ?? 0) < -0.25) reasons.push(`距 60 日高点回撤 ${pct(snap.drawdown60)}%，趋势受损`)
  if ((snap.volumeSurge ?? 1) > 1.6) reasons.push(`5 日量能是 20 日均量的 ${snap.volumeSurge.toFixed(2)} 倍`)

  return { total, parts, reasons }
}

/**
 * 列表行（无 K 线）的横截面打分：同页内相对排名，用于快速筛选排序。
 * @param {Array<Record<string, number|null>>} rows
 */
export function crossSectionScore(rows) {
  const list = rows ?? []
  const pcts = list.map((r) => r.pct ?? 0)
  const turns = list.map((r) => r.turnover ?? 0)
  const amounts = list.map((r) => Math.log10(Math.max(r.amount ?? 1, 1)))
  const pes = list.map((r) => (r.pe && r.pe > 0 ? r.pe : null))
  const peValid = pes.filter((v) => v !== null)

  return list.map((row) => {
    const pPct = percentileRank(pcts, row.pct ?? 0) ?? 0.5
    const pTurn = percentileRank(turns, row.turnover ?? 0) ?? 0.5
    const pAmt = percentileRank(amounts, Math.log10(Math.max(row.amount ?? 1, 1))) ?? 0.5
    const peScore = row.pe && row.pe > 0 ? 1 - (percentileRank(peValid, row.pe) ?? 0.5) : 0.5
    const score = Math.round((pPct * 0.32 + pAmt * 0.24 + pTurn * 0.14 + peScore * 0.3) * 100)
    return { ...row, quickScore: score }
  })
}

export const PRESETS = {
  momentum: { label: '动量强势', universe: 'a' },
  value: { label: '低估值', universe: 'a', maxPe: 60 },
  active: { label: '交投活跃', universe: 'a' },
  flow: { label: '主力流入', universe: 'a' },
  growth: { label: '60 日强势', universe: 'a' },
  etf: { label: 'ETF 活跃', universe: 'etf' },
  hk: { label: '港股活跃', universe: 'hk' },
}

/**
 * 取数排序。东财 clist 只对部分字段真正生效（实测 f3/f8 生效、f9 被忽略并回落默认排序），
 * 所以取数时挑一个数据源一定支持的字段拿到有代表性的候选池，再在本地按口径重排。
 */
const FETCH = {
  momentum: { sort: 'f3', order: 'desc' },
  value: { sort: 'f20', order: 'desc' },
  active: { sort: 'f8', order: 'desc' },
  flow: { sort: 'f6', order: 'desc' },
  growth: { sort: 'f24', order: 'desc' },
  etf: { sort: 'f6', order: 'desc' },
  hk: { sort: 'f6', order: 'desc' },
}

/**
 * 排序口径。数据源对 fid 排序的支持不一致，因此榜单顺序在前端按同一口径重排，
 * 保证「低估值」真的按 PE 升序。
 */
const RANKERS = {
  momentum: (a, b) => (b.pct ?? -1e9) - (a.pct ?? -1e9),
  value: (a, b) => (a.pe && a.pe > 0 ? a.pe : 1e9) - (b.pe && b.pe > 0 ? b.pe : 1e9),
  active: (a, b) => (b.turnover ?? -1e9) - (a.turnover ?? -1e9),
  flow: (a, b) => (b.mainNetInflow ?? -1e18) - (a.mainNetInflow ?? -1e18),
  growth: (a, b) => (b.pct60d ?? -1e9) - (a.pct60d ?? -1e9),
  etf: (a, b) => (b.amount ?? -1e9) - (a.amount ?? -1e9),
  hk: (a, b) => (b.amount ?? -1e9) - (a.amount ?? -1e9),
}

const DEBT_ETF_NAME = /债|短融|日利|添益|货币|信用|国开|政金|理财/
const DEBT_ETF_CODE = /^(511|551|1597|1599)/

/**
 * 货币/债券 ETF 成交额巨大但没有股票 Beta，混进「ETF 活跃」榜单会污染筛选与评分。
 * 只在 ETF 口径下过滤，不影响其他预设。
 */
function isEquityEtf(row) {
  return !DEBT_ETF_NAME.test(row.name || '') && !DEBT_ETF_CODE.test(row.code || '')
}

/**
 * 按预设或条件筛选候选。
 * @param {{preset?:string, universe?:string, pageSize?:number, minAmount?:number, maxPe?:number, minPe?:number, minTurnover?:number, top?:number}} query
 */
export async function screenCandidates(query = {}) {
  const {
    preset = 'momentum',
    universe,
    pageSize = 300,
    minAmount = 0,
    maxPe = null,
    minPe = null,
    minTurnover = null,
    top = 20,
  } = query
  const base = PRESETS[preset] ?? PRESETS.momentum
  const fetchOrder = FETCH[preset] ?? FETCH.momentum
  const peCap = maxPe ?? base.maxPe ?? null
  const result = await market.screen({
    universe: universe ?? base.universe,
    sort: fetchOrder.sort,
    order: fetchOrder.order,
    pageSize,
  })

  const filtered = result.rows.filter((row) => {
    if (row.price === null || row.pct === null) return false
    if (preset === 'etf' && !isEquityEtf(row)) return false
    if (minAmount && (row.amount ?? 0) < minAmount) return false
    if (peCap !== null && (row.pe === null || row.pe <= 0 || row.pe > peCap)) return false
    if (minPe !== null && (row.pe === null || row.pe < minPe)) return false
    if (minTurnover !== null && (row.turnover ?? 0) < minTurnover) return false
    return true
  })

  const ranker = RANKERS[preset] ?? RANKERS.momentum
  const ordered = [...filtered].sort(ranker).slice(0, top)
  const scored = crossSectionScore(ordered)

  return {
    preset,
    label: base.label,
    universe: universe ?? base.universe,
    total: filtered.length,
    pool: result.total,
    source: result.source ?? 'eastmoney',
    rows: scored,
  }
}

/**
 * 个股/ETF/基金的深度分析：行情 + 技术面 + 相对大盘 + 资讯 + 1 周信号。
 * @param {string} input
 * @param {{regime?:{mood?:string,indexAboveMa20?:boolean}, news?:boolean}} options
 */
export async function analyze(input, options = {}) {
  const [quote] = await market.quotes([input])
  if (!quote) throw new Error(`未找到标的：${input}`)

  let series = []
  let seriesError = null
  try {
    series = await market.klines(input, { days: 250, period: 'day', adjust: 1 })
  } catch (error) {
    seriesError = error.message
  }

  const snap = technicalSnapshot(series)

  let benchmark = null
  let indexSnap = null
  try {
    // 必须用带市场前缀的写法：'1.000001' 这类 secid 形式无法被 normalize 识别
    const indexKlines = await market.klines('SH000001', { days: 250 })
    indexSnap = technicalSnapshot(indexKlines)
    const stockReturns = returns(series.map((k) => k.close)).slice(-60)
    const indexReturns = returns(indexKlines.map((k) => k.close)).slice(-60)
    const betaCorr = correlation(stockReturns.slice(-60), indexReturns.slice(-60))
    benchmark = {
      index: '上证指数',
      indexMom20: indexSnap.mom20 ?? null,
      relative20: (snap.mom20 ?? 0) - (indexSnap.mom20 ?? 0),
      correlation: betaCorr,
    }
  } catch {
    benchmark = null
  }

  let news = []
  if (options.news !== false) {
    try {
      news = await newsFor(input, { name: quote.name, limit: 8 })
    } catch {
      news = []
    }
  }

  const regime = options.regime ?? {
    indexAboveMa20: indexSnap && indexSnap.ma20 ? indexSnap.close > indexSnap.ma20 : undefined,
  }

  const signal = scoreForWeek({ quote, klines: series, news, regime })
  const score = { total: signal.score, parts: signal.parts, reasons: signal.summary }

  return {
    quote,
    snapshot: snap,
    score,
    signal,
    benchmark,
    news,
    seriesError,
    klines: series.slice(-60),
  }
}

/**
 * 组合权重。
 * @param {Array<{code:string, dailyReturns:number[], vol?:number}>} assets
 * @param {'equal'|'inverse-vol'|'risk-parity'} method
 */
export function portfolioWeights(assets, method = 'equal') {
  const n = assets.length
  if (n === 0) return []
  if (method === 'equal') return assets.map((a) => ({ code: a.code, weight: 1 / n }))

  const vols = assets.map((a) => {
    if (Number.isFinite(a.vol) && a.vol > 0) return a.vol
    const v = annualVol(a.dailyReturns ?? [])
    return v && v > 0 ? v : 0.3
  })
  const inv = vols.map((v) => 1 / v)
  const sum = inv.reduce((a, b) => a + b, 0)
  return assets.map((a, i) => ({ code: a.code, weight: inv[i] / sum, vol: vols[i] }))
}

/**
 * 双均线回测（日线，含双边手续费）。
 * @param {Array<{date:string, close:number}>} klines
 */
export function backtestMa(klines, options = {}) {
  const { fast = 5, slow = 20, feeRate = 0.0015 } = options
  const rows = (klines ?? []).filter((k) => Number.isFinite(k.close))
  if (rows.length < slow + 5) throw new Error('K 线数量不足，无法回测')

  const closes = rows.map((k) => k.close)
  const fastMa = sma(closes, fast)
  const slowMa = sma(closes, slow)

  let equity = 1
  let position = 0
  let entryPrice = null
  let lastPrice = null
  let trades = 0
  let wins = 0
  const curve = []

  for (let i = 0; i < rows.length; i += 1) {
    const price = closes[i]
    if (position === 1 && lastPrice !== null && lastPrice > 0) {
      equity *= price / lastPrice
    }
    lastPrice = price

    const fc = fastMa[i]
    const sc = slowMa[i]
    const prevFc = fastMa[i - 1]
    const prevSc = slowMa[i - 1]

    if (fc !== null && sc !== null && prevFc !== null && prevSc !== null) {
      const goldenCross = prevFc <= prevSc && fc > sc
      const deathCross = prevFc >= prevSc && fc < sc
      if (goldenCross && position === 0) {
        position = 1
        equity *= 1 - feeRate
        entryPrice = price
        trades += 1
        curve.push({ date: rows[i].date, equity, action: 'buy' })
        continue
      }
      if (deathCross && position === 1) {
        position = 0
        equity *= 1 - feeRate
        if (entryPrice !== null && price > entryPrice) wins += 1
        entryPrice = null
        curve.push({ date: rows[i].date, equity, action: 'sell' })
        continue
      }
    }
    curve.push({ date: rows[i].date, equity })
  }

  const totalReturn = equity - 1
  const equitySeries = curve.length ? curve.map((c) => c.equity) : [1, equity]
  const daily = returns(equitySeries)
  return {
    params: { fast, slow, feeRate },
    bars: rows.length,
    start: rows[0].date,
    end: rows[rows.length - 1].date,
    totalReturn,
    annualized: annualizedReturn(totalReturn, rows.length),
    maxDrawdown: maxDrawdown(equitySeries),
    sharpe: sharpe(daily),
    trades,
    winRate: trades ? wins / trades : null,
    finalEquity: equity,
    curve: curve.slice(-120),
  }
}

/** 大盘环境快判 */
export async function marketRegime() {
  const board = await market.indices()
  const scored = board.map((item) => ({
    ...item,
    tone: item.pct === null ? 'unknown' : item.pct > 0.6 ? 'strong' : item.pct < -0.6 ? 'weak' : 'flat',
  }))
  const strong = scored.filter((x) => x.tone === 'strong').length
  const weak = scored.filter((x) => x.tone === 'weak').length
  const mood = strong > weak ? '偏强' : weak > strong ? '偏弱' : '震荡'

  let indexAboveMa20
  try {
    const indexSnap = technicalSnapshot(await market.klines('SH000001', { days: 120 }))
    indexAboveMa20 = indexSnap.ma20 ? indexSnap.close > indexSnap.ma20 : undefined
  } catch {
    indexAboveMa20 = undefined
  }

  return { indices: scored, mood, indexAboveMa20, strongCount: strong, weakCount: weak }
}

export { pct }
