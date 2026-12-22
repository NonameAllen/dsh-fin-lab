/**
 * 1 周（5 个交易日）视角的信号模型。
 *
 * 设计出发点（不照搬任何现成打分表）：
 *  1. A 股 1~5 日尺度上，短期反转与量价结构比 20/60 日动量更有效；用长周期动量选短炒标的
 *     容易买在波段末端。
 *  2. T+1 制度决定了「当天买、当天不能卖」，所以位置与流动性比日内强度更重要：
 *     追在 20 日高点上方、换手 25% 以上的票，次日承接不足时跑不掉。
 *  3. 因此这里不是给所有股票一个通用分，而是先判形态（突破跟随 / 超跌反弹），
 *     再按该形态的失效条件逐项扣分，最后用「该股自己历史上同类信号之后的 5 日收益」
 *     给出经验分布，作为可证伪的预期。
 *  4. 消息面只作为加减项，不做主因子；估值只做风险惩罚，不做收益来源。
 */
import { atr, rsi, sma } from './indicators.js'

const clamp01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** 收盘价在过去 n 日区间中的位置：0=区间最低，1=区间最高 */
export function rangePosition(closes, n = 20) {
  if (closes.length < n) return null
  const window = closes.slice(-n)
  const max = Math.max(...window)
  const min = Math.min(...window)
  if (!(max > min)) return null
  return (closes[closes.length - 1] - min) / (max - min)
}

function retOver(closes, n) {
  if (closes.length <= n) return null
  const past = closes[closes.length - 1 - n]
  if (!past) return null
  return closes[closes.length - 1] / past - 1
}

/** 取标的自身最后一根 K 线的量价结构 */
export function structure(klines) {
  const rows = (klines ?? []).filter((k) => Number.isFinite(k.close))
  if (rows.length < 30) return null
  const closes = rows.map((k) => k.close)
  const highs = rows.map((k) => (Number.isFinite(k.high) ? k.high : k.close))
  const lows = rows.map((k) => (Number.isFinite(k.low) ? k.low : k.close))
  const volumes = rows.map((k) => (Number.isFinite(k.volume) ? k.volume : 0))
  const i = closes.length - 1
  const close = closes[i]

  const ma5 = sma(closes, 5)[i]
  const ma10 = sma(closes, 10)[i]
  const ma20 = sma(closes, 20)[i]
  const ma60 = sma(closes, 60)[i]
  const ma20Prev = sma(closes, 20)[Math.max(0, i - 5)]
  const atr14 = atr(highs, lows, closes, 14)[i]
  const vol5 = sma(volumes, 5)[i]
  const vol20 = sma(volumes, 20)[i]
  const high20 = Math.max(...highs.slice(-21, -1))
  const low20 = Math.min(...lows.slice(-21, -1))

  return {
    bars: rows.length,
    close,
    ma5,
    ma10,
    ma20,
    ma60,
    ma20Slope: ma20 && ma20Prev ? ma20 / ma20Prev - 1 : null,
    rsi6: rsi(closes, 6)[i],
    rsi14: rsi(closes, 14)[i],
    atrPct: atr14 && close ? atr14 / close : null,
    volRatio: vol20 ? vol5 / vol20 : null,
    ret1: retOver(closes, 1),
    ret5: retOver(closes, 5),
    ret20: retOver(closes, 20),
    pos20: rangePosition(closes, 20),
    high20,
    low20,
    distHigh20: high20 ? close / high20 - 1 : null,
    distMa20: ma20 ? close / ma20 - 1 : null,
  }
}

/**
 * 形态识别。返回 'breakout'（突破跟随）、'reversal'（超跌反弹）或 'none'。
 * 条件刻意写得保守：宁可漏，不可错。
 */
export function classifySetup(s) {
  if (!s) return { setup: 'none', why: ['历史数据不足'] }

  const breakoutWhys = []
  const breakoutCore = s.close >= s.high20 * 0.995
  if (breakoutCore) breakoutWhys.push('收盘贴近 20 日高点')
  if ((s.volRatio ?? 0) >= 1.2) breakoutWhys.push('5 日量能放大 1.2 倍以上')
  if (s.ma20 && s.close > s.ma20) breakoutWhys.push('站上 20 日线')
  if ((s.ma20Slope ?? 0) > 0) breakoutWhys.push('20 日线向上')
  if (s.ret5 !== null && s.ret5 <= 0.15) breakoutWhys.push('5 日涨幅未透支')

  const reversalWhys = []
  // 核心条件是「真的跌到位」，其余只是佐证；否则跌 1% 的缩量票也会被当成超跌反弹
  const reversalCore = s.ret5 !== null && s.ret5 <= -0.08
  if (reversalCore) reversalWhys.push('5 日跌幅超过 8%')
  if (s.rsi6 !== null && s.rsi6 <= 30) reversalWhys.push('RSI6 进入超卖')
  if ((s.volRatio ?? 1) <= 0.9) reversalWhys.push('下跌过程中缩量')
  if (s.ma60 && s.close > s.ma60 * 0.85) reversalWhys.push('未跌破 60 日线 15%')
  if (s.pos20 !== null && s.pos20 <= 0.25) reversalWhys.push('处于 20 日区间下沿')

  if (breakoutCore && breakoutWhys.length >= 4) return { setup: 'breakout', why: breakoutWhys }
  if (reversalCore && reversalWhys.length >= 4) return { setup: 'reversal', why: reversalWhys }
  return { setup: 'none', why: [...breakoutWhys, ...reversalWhys].slice(0, 3) }
}

/** 分项中文名，只影响展示，不参与计算 */
const LABELS = {
  trend: '趋势',
  momentum: '动量质量',
  volume: '量能',
  position: '区间位置',
  volatility: '波动控制',
  liquidity: '流动性',
  valuation: '估值风险',
  news: '消息面',
}

/** 各形态的权重：形态不同，哪一项重要也不同 */
const WEIGHTS = {  breakout: { trend: 0.22, momentum: 0.16, volume: 0.18, position: 0.1, volatility: 0.1, liquidity: 0.1, valuation: 0.06, news: 0.08 },
  reversal: { trend: 0.1, momentum: 0.24, volume: 0.16, position: 0.14, volatility: 0.12, liquidity: 0.1, valuation: 0.06, news: 0.08 },
  none: { trend: 0.2, momentum: 0.15, volume: 0.15, position: 0.1, volatility: 0.12, liquidity: 0.14, valuation: 0.08, news: 0.06 },
}

function trendScore(s, setup) {
  let v = 0
  if (s.close > s.ma20) v += 0.45
  if ((s.ma20Slope ?? 0) > 0) v += 0.3
  if (s.ma60 && s.close > s.ma60) v += 0.15
  if (s.ma5 && s.ma10 && s.ma5 > s.ma10) v += 0.1
  return clamp01(v)
}

function momentumScore(s, setup) {
  const r5 = s.ret5 ?? 0
  if (setup === 'reversal') {
    // 跌得够深但不崩：-8% ~ -18% 最佳，超过 -25% 视为趋势破坏
    if (r5 <= -0.08 && r5 >= -0.18) return 0.9
    if (r5 < -0.18 && r5 >= -0.25) return 0.55
    if (r5 < -0.25) return 0.2
    return 0.4
  }
  // 突破形态：温和上涨最好，5 日涨超 15% 视为透支，隔日风险高
  if (r5 >= 0.02 && r5 <= 0.08) return 1
  if (r5 > 0.08 && r5 <= 0.15) return 0.75
  if (r5 > 0.15) return 0.2
  if (r5 > 0 && r5 < 0.02) return 0.6
  return 0.35
}

function volumeScore(s, setup) {
  const r = s.volRatio
  if (r === null) return 0.4
  if (setup === 'reversal') {
    if (r <= 0.7) return 1
    if (r <= 0.9) return 0.8
    if (r <= 1.2) return 0.45
    return 0.15
  }
  if (r >= 1.2 && r <= 2.2) return 1
  if (r > 2.2 && r <= 3) return 0.6
  if (r > 3) return 0.25
  if (r >= 0.9) return 0.55
  return 0.3
}

function positionScore(s, setup) {
  const p = s.pos20
  if (p === null) return 0.4
  if (setup === 'reversal') {
    if (p <= 0.15) return 1
    if (p <= 0.25) return 0.8
    if (p <= 0.4) return 0.45
    return 0.2
  }
  if (p >= 0.75 && p <= 1) return 1
  if (p >= 0.6) return 0.75
  if (p >= 0.4) return 0.45
  return 0.2
}

function volatilityScore(s) {
  const a = s.atrPct
  if (a === null) return 0.5
  if (a >= 0.02 && a <= 0.05) return 1
  if (a > 0.05 && a <= 0.07) return 0.65
  if (a > 0.07) return 0.25
  if (a >= 0.012) return 0.7
  return 0.4
}

function liquidityScore(amount) {
  if (!Number.isFinite(amount) || amount <= 0) return 0.3
  const yi = amount / 1e8
  if (yi >= 20) return 1
  if (yi >= 10) return 0.85
  if (yi >= 5) return 0.7
  if (yi >= 2) return 0.5
  if (yi >= 1) return 0.3
  return 0.1
}

function valuationScore(pe) {
  if (pe === null || pe === undefined) return 0.55
  if (pe <= 0) return 0.1
  if (pe <= 20) return 1
  if (pe <= 35) return 0.8
  if (pe <= 60) return 0.6
  if (pe <= 100) return 0.35
  return 0.15
}

/** 新闻极性：-1 ~ 1，按最近 3 天的标题/摘要命中数加权 */
const POSITIVE = /增持|回购|中标|订单|涨价|超预期|扭亏|预增|新高|扩产|获批|签约|合作|分红|业绩预喜|净利增长|龙虎榜净买/
const NEGATIVE = /减持|亏损|预亏|立案|问询|处罚|退市|质押|商誉|违规|诉讼|下调|暴雷|终止|延期|冻结|风险提示|净利下滑/

export function newsPolarity(items = []) {
  if (!items.length) return { score: 0.5, hits: [], positive: 0, negative: 0 }
  let positive = 0
  let negative = 0
  const hits = []
  const now = Date.now()
  for (const item of items) {
    const text = `${item.title ?? ''} ${item.digest ?? item.content ?? ''}`
    const when = item.date ? new Date(String(item.date).replace(/-/g, '/')).getTime() : now
    const ageDays = Number.isFinite(when) ? (now - when) / 86400000 : 7
    const weight = ageDays <= 1 ? 1 : ageDays <= 3 ? 0.6 : 0.25
    if (POSITIVE.test(text)) {
      // 与标的无关的大盘综述只记半分，避免"提到利好词就加分"
      const factor = item.relevant === false ? 0.4 : 1
      positive += weight * factor
      hits.push({ polarity: 1, title: item.title ?? '', date: item.date ?? '', relevant: item.relevant !== false })
    }
    if (NEGATIVE.test(text)) {
      const factor = item.relevant === false ? 0.4 : 1
      negative += weight * factor
      hits.push({ polarity: -1, title: item.title ?? '', date: item.date ?? '', relevant: item.relevant !== false })
    }
  }
  const net = positive - negative
  const score = clamp01(0.5 + net / 6)
  return { score, hits: hits.slice(0, 6), positive, negative }
}

/**
 * 该股历史上出现同类形态后，未来 n 日的收益分布（自证伪的经验预期）。
 * 没有 8 个以上样本就返回 null，避免拿个例当规律。
 */
export function forwardStats(klines, setup, horizon = 5) {
  const rows = (klines ?? []).filter((k) => Number.isFinite(k.close))
  if (rows.length < 80 || setup === 'none') return null
  const closes = rows.map((k) => k.close)
  const found = []
  for (let i = 60; i < closes.length - horizon; i += 1) {
    const slice = rows.slice(0, i + 1)
    const s = structure(slice)
    if (!s) continue
    const cls = classifySetup(s)
    if (cls.setup !== setup) continue
    found.push(closes[i + horizon] / closes[i] - 1)
  }
  if (found.length < 8) return { samples: found.length, insufficient: true }
  const sorted = [...found].sort((a, b) => a - b)
  const mean = found.reduce((a, b) => a + b, 0) / found.length
  const winRate = found.filter((v) => v > 0).length / found.length
  const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
  return {
    samples: found.length,
    winRate,
    mean,
    median: pick(0.5),
    p10: pick(0.1),
    p90: pick(0.9),
    worst: sorted[0],
    best: sorted[sorted.length - 1],
  }
}

/** 风险标记：这些情况直接降低分数或禁止入场 */
export function riskFlags({ quote, structure: s }) {
  const flags = []
  if (!quote) return flags
  const pct = quote.pct
  if (pct !== null && pct > 9.5) flags.push('当日涨幅超过 9.5%，次日缺口风险')
  if (quote.turnover !== null && quote.turnover > 25) flags.push('换手率超过 25%，筹码高度松动')
  if (quote.pe !== null && quote.pe <= 0) flags.push('市盈率为负（亏损）')
  if (quote.name && /ST|退/.test(quote.name)) flags.push('ST/退市风险标的')
  if (s && s.atrPct !== null && s.atrPct > 0.08) flags.push('日均波幅超过 8%')
  if (s && s.distMa20 !== null && s.distMa20 > 0.15) flags.push('偏离 20 日线超过 15%，均值回归压力')
  return flags
}

/**
 * 参考 InStock（myhhub/stock）策略库里的形态口径，做成可解释的标签。
 * 只借「怎么判定」，不借它的权重与打分——那是两回事。
 */
export function referenceTags(s, cls) {
  if (!s) return []
  const tags = []
  if ((s.ret1 ?? 0) >= 0.02 && (s.volRatio ?? 0) >= 1.5) tags.push('放量上涨')
  if (s.ma5 && s.ma20 && s.close > s.ma20 && s.ma5 > s.ma20 && (s.ma20Slope ?? 0) > 0) tags.push('均线多头')
  if (s.atrPct !== null && s.atrPct <= 0.03) tags.push('低 ATR')
  if (s.ma60 && Math.abs(s.close / s.ma60 - 1) <= 0.02) tags.push('贴近年线')
  if ((s.volRatio ?? 1) <= 0.8 && Math.abs(s.ret5 ?? 0) <= 0.03) tags.push('缩量整理')
  if (cls?.setup === 'breakout' && s.close >= s.high20 * 0.995) tags.push('突破平台')
  return tags
}

/**
 * 主入口：给出形态、分项、总分、经验预期与风险标记。
 * @param {{quote:object, klines:Array, news?:Array, regime?:{mood?:string, indexAboveMa20?:boolean, breadth?:number}}} input
 */
/**
 * v2-lite 候选因子（R-016 修订版，2026-12-22）。
 * 只保留在 3+ 次独立回测里方向一致、前后半段同号的原始因子：
 *   - distHigh20：收盘距 20 日高点（越接近 0 越好）
 *   - rsi14：14 日 RSI（动量健康，不超买）
 *   - atrPct：ATR 占价格比（波动越低越好，取负号）
 *   - pos20 / closeToMa10 / ret5：扩展项（可选）
 * 这些只是原始值，排序时在「当日候选池截面」内做 z 标准化后等权相加。
 */
export function liteFactors(s) {
  if (!s) return null
  return {
    distHigh20: s.distHigh20 ?? null,
    rsi14: s.rsi14 ?? null,
    atrPct: s.atrPct ?? null,
    pos20: s.pos20 ?? null,
    distMa20: s.distMa20 ?? null,
    closeToMa10: s.ma10 ? s.close / s.ma10 - 1 : null,
    ret5: s.ret5 ?? null,
  }
}

export function scoreForWeek({ quote, klines, news = [], regime = {}, skipForward = false }) {
  const s = structure(klines)
  const cls = classifySetup(s)
  const newsInfo = newsPolarity(news)
  const weights = WEIGHTS[cls.setup] ?? WEIGHTS.none

  const parts = {
    trend: trendScore(s, cls.setup),
    momentum: momentumScore(s, cls.setup),
    volume: volumeScore(s, cls.setup),
    position: positionScore(s, cls.setup),
    volatility: volatilityScore(s),
    liquidity: liquidityScore(quote?.amount),
    valuation: valuationScore(quote?.pe),
    news: newsInfo.score,
  }

  let weighted = 0
  for (const [key, weight] of Object.entries(weights)) {
    weighted += (parts[key] ?? 0.4) * weight
  }

  const flags = riskFlags({ quote, structure: s })
  // 风险标记按条扣分，但最多扣 20 分，避免单一规则一票否决
  const penalty = Math.min(20, flags.length * 6)

  // 市场环境：指数在 20 日线下方时整体打折
  let regimeMult = 1
  if (regime.indexAboveMa20 === false) regimeMult = 0.88
  if (regime.mood === '偏弱') regimeMult *= 0.94
  if (regime.mood === '偏强') regimeMult *= 1.03

  const score = Math.round(Math.min(100, Math.max(0, weighted * 100 * regimeMult - penalty)))

  // 质量分回答「这票好不好」，择时分回答「现在能不能入手」，两者分开避免误读
  const timing = cls.setup === 'breakout' ? 90 : cls.setup === 'reversal' ? 80 : 30
  const actionable = cls.setup !== 'none' && score >= 60 && flags.length <= 1
  const stopPct = cls.setup === 'reversal' ? 0.06 : 0.05

  const expected = skipForward ? null : forwardStats(klines, cls.setup, 5)

  return {
    setup: cls.setup,
    setupWhy: cls.why,
    tags: referenceTags(s, cls),
    score,
    timing,
    actionable,
    stopPct,
    parts: Object.fromEntries(
      Object.entries(parts).map(([k, v]) => [LABELS[k] ?? k, Math.round(v * 100)]),
    ),
    weights,
    flags,
    penalty,
    news: { score: Math.round(newsInfo.score * 100), hits: newsInfo.hits },
    expected,
    structure: s,
    summary: buildSummary(cls, parts, flags, expected, score),
  }
}

function buildSummary(cls, parts, flags, expected, score) {
  const lines = []
  if (cls.setup === 'breakout') lines.push('形态：突破跟随（20 日高点附近 + 量能放大 + 均线向上）')
  else if (cls.setup === 'reversal') lines.push('形态：超跌反弹（5 日深跌 + RSI6 超卖 + 缩量）')
  else lines.push('形态：未触发标准信号，仅作观察')

  const worst = Object.entries(parts).sort((a, b) => a[1] - b[1])[0]
  if (worst) lines.push(`最弱项：${worst[0]} ${Math.round(worst[1] * 100)} 分`)

  if (expected && !expected.insufficient) {
    lines.push(
      `历史同类信号 ${expected.samples} 次，5 日胜率 ${(expected.winRate * 100).toFixed(0)}%，中位数 ${(expected.median * 100).toFixed(2)}%，最差 ${(expected.worst * 100).toFixed(2)}%`,
    )
  } else if (expected?.insufficient) {
    lines.push('历史同类信号不足 8 次，经验分布不可用')
  }

  if (flags.length) lines.push(`风险：${flags.join('；')}`)
  if (score >= 70 && cls.setup !== 'none') lines.push('结论：质量与择时同时成立，可按纪律建仓')
  else if (score >= 60 && cls.setup !== 'none') lines.push('结论：可小仓位试错，按 -5% 止损')
  else if (cls.setup !== 'none') lines.push('结论：形态成立但质量一般，观察')
  else lines.push('结论：没有标准形态，只观察不参与')
  return lines
}
