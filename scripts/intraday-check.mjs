/**
 * 盘中/盘后触发器：检查持仓是否触发止损、异动、负面公告，并按需扫描新信号。
 *
 * 设计意图：**代码负责发现，模型负责判断**。这个脚本不自己下单，只输出结构化的
 * TRIGGER/SCAN 行；定时任务把输出交给模型，由模型决定要不要动仓。
 *
 * 用法：
 *   node scripts/intraday-check.mjs           # 只检查持仓
 *   node scripts/intraday-check.mjs --scan    # 额外扫描可执行信号
 */
import * as portfolio from '../lib/portfolio.js'
import { analyze, marketRegime } from '../lib/quant.js'
import * as market from '../lib/market.js'
import { scanWeekly } from '../lib/scan.js'
import { liteFactors } from '../lib/scoring.js'

const args = process.argv.slice(2)
const wantScan = args.includes('--scan')
const STOP_HARD = -0.03 // R-018（2026-12-24 起）：当断则断，硬止损从 -6% 收紧到 -3%
const STOP_WARN = -0.02
// R-005（2026-12-10 生效）：+6% 减半、+10% 再减半；5 个交易日涨幅 <2% 且大盘偏弱则时间止损
const TAKE_PROFIT_1 = 0.06
const TAKE_PROFIT_2 = 0.1
const TIME_STOP_DAYS = 5
const TIME_STOP_FLOOR = 0.02

/** 精确计算「买入后过了几个交易日」：按本地日期数工作日，避免 calendar×5/7 的近似误差 */
function tradingDaysSince(iso) {
  const start = new Date(iso)
  if (Number.isNaN(start.getTime())) return 0
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const today = new Date()
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  let count = 0
  while (cursor < end) {
    cursor.setDate(cursor.getDate() + 1)
    const weekday = cursor.getDay()
    if (weekday !== 0 && weekday !== 6) count += 1
  }
  return count
}

const out = { at: new Date().toISOString(), triggers: [], positions: [], degraded: [], scan: null }
const snap = await portfolio.snapshot()

/** 取已完成收盘日（剔掉今天盘中尚未收盘的那根 K 线） */
function completedCloses(klines) {
  const rows = (klines ?? []).filter((k) => Number.isFinite(k.close))
  const t = new Date()
  const ymd = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  return rows.filter((k) => k.date !== ymd).map((k) => k.close)
}

/** 连续 2 个交易日收于 20 日线下方 */
function belowMa20TwoDays(closes) {
  const n = closes.length
  if (n < 21) return false
  const ma = (i) => closes.slice(i - 19, i + 1).reduce((a, b) => a + b, 0) / 20
  return closes[n - 2] < ma(n - 2) && closes[n - 1] < ma(n - 1)
}

/**
 * R-008 锁定口径：上证指数 与 沪深300（510300 代理）**都**连续 2 个交易日收于 20 日线下方
 * → 大盘转弱。注意用**收盘价**，不是盘中价，也不是单指数——12-15 与 12-22 两次实测：
 * 单指数/盘中口径会在 0.01% 的噪声上把整个账户误清仓。
 */
async function marketIsWeak() {
  try {
    const [a, b] = await Promise.all([
      market.klines('SH000001', { klt: 101, fqt: 1, lmt: 40 }),
      market.klines('510300', { klt: 101, fqt: 1, lmt: 40 }),
    ])
    return belowMa20TwoDays(completedCloses(a)) && belowMa20TwoDays(completedCloses(b))
  } catch {
    return null
  }
}

let regime = null
try {
  regime = await marketRegime()
} catch {
  regime = null
}
const marketWeak = await marketIsWeak()

for (const pos of snap.positions) {
  const item = {
    code: pos.code,
    name: pos.name,
    pnlPct: pos.pnlPct,
    price: pos.price,
    shares: pos.shares,
  }
  try {
    const detail = await analyze(pos.code)
    const sig = detail.signal
    item.setup = sig.setup
    item.score = sig.score
    item.tags = sig.tags
    item.dayPct = detail.quote.pct
    item.lite = liteFactors(sig.structure)

    if (pos.pnlPct !== null && pos.pnlPct <= STOP_HARD) {
      out.triggers.push({
        level: 'STOP',
        code: pos.code,
        name: pos.name,
        reason: `浮亏 ${(pos.pnlPct * 100).toFixed(2)}%，触发 -3% 硬止损`,
      })
    } else if (pos.pnlPct !== null && pos.pnlPct <= STOP_WARN) {
      out.triggers.push({
        level: 'WARN',
        code: pos.code,
        name: pos.name,
        reason: `浮亏 ${(pos.pnlPct * 100).toFixed(2)}%，接近止损位`,
      })
    }

    // 止盈（R-005 + R-009，2026-12-22 生效）：以**首仓成本**为基准，加仓不抬高触发线
    const tpBase = pos.firstCost ?? pos.avgCost
    const tpPct = tpBase && pos.price !== null && pos.price !== undefined ? pos.price / tpBase - 1 : pos.pnlPct
    if (tpPct !== null && tpPct >= TAKE_PROFIT_2) {
      out.triggers.push({
        level: 'TP2',
        code: pos.code,
        name: pos.name,
        reason: `相对首仓成本 ${(tpPct * 100).toFixed(2)}%，触发 +10% 再减半`,
      })
    } else if (tpPct !== null && tpPct >= TAKE_PROFIT_1) {
      out.triggers.push({
        level: 'TP1',
        code: pos.code,
        name: pos.name,
        reason: `相对首仓成本 ${(tpPct * 100).toFixed(2)}%，触发 +6% 减半`,
      })
    }

    // 时间止损（R-005）：占着仓位不涨，比亏钱更贵
    // 口径与 ACCOUNT.md 的 R-007/R-008 一致：大盘偏弱 = 指数收在 20 日线下方，
    // 而不是"跌的指数数量多"。用宽度指标会在指数仍在线上时误判偏弱
    // （2026-12-15 实测：6 个指数 4 跌 → mood 偏弱，但上证 3627 仍在 MA20 3600 上方，
    //  三条持仓被同时误触 TIME，照做会把整个账户清成现金）。
    if (pos.openedAt && pos.pnlPct !== null) {
      const held = tradingDaysSince(pos.openedAt)
      if (held >= TIME_STOP_DAYS && pos.pnlPct < TIME_STOP_FLOOR && marketWeak === true) {
        out.triggers.push({
          level: 'TIME',
          code: pos.code,
          name: pos.name,
          reason: `持有 ${held} 个交易日，涨幅 ${(pos.pnlPct * 100).toFixed(2)}%，大盘连续 2 日收于 20 日线下方，触发时间止损`,
        })
      }
    }

    // R-022 移动止盈 / 保本止损（2026-12-31 起）：涨过就要保护，别等跌回来
    if (pos.openedAt && pos.price !== null && pos.price !== undefined && pos.avgCost) {
      const od = new Date(pos.openedAt)
      const openYmd = `${od.getFullYear()}-${String(od.getMonth() + 1).padStart(2, '0')}-${String(od.getDate()).padStart(2, '0')}`
      const closes = (detail.klines ?? [])
        .filter((k) => Number.isFinite(k.close) && typeof k.date === 'string' && k.date >= openYmd)
        .map((k) => k.close)
      if (closes.length) {
        const peak = Math.max(...closes)
        const peakGain = peak / pos.avgCost - 1
        if (peakGain >= 0.03 && pos.price <= peak * 0.985) {
          out.triggers.push({
            level: 'TRAIL',
            code: pos.code,
            name: pos.name,
            reason: `持仓最高收盘 ${peak}（浮盈 ${(peakGain * 100).toFixed(1)}%），现价 ${pos.price} 回撤 ≥1.5%，触发移动止盈`,
          })
        } else if (peakGain >= 0.02 && pos.price <= pos.avgCost) {
          out.triggers.push({
            level: 'BREAKEVEN',
            code: pos.code,
            name: pos.name,
            reason: `曾浮盈 ${(peakGain * 100).toFixed(1)}% 后跌回成本 ${pos.avgCost}，触发保本止损`,
          })
        }
      }
    }

    if (detail.quote.pct !== null && detail.quote.pct <= -6) {
      out.triggers.push({
        level: 'DROP',
        code: pos.code,
        name: pos.name,
        reason: `当日下跌 ${detail.quote.pct}%，需要复核是否止损`,
      })
    }

    if (sig.flags.length) {
      out.triggers.push({
        level: 'RISK',
        code: pos.code,
        name: pos.name,
        reason: sig.flags.join('；'),
      })
    }

    if (sig.setup === 'none' && sig.score < 50) {
      out.triggers.push({
        level: 'WEAK',
        code: pos.code,
        name: pos.name,
        reason: `质量分 ${sig.score}，形态未成立，趋势走弱`,
      })
    }

    const negative = (sig.news?.hits ?? []).filter((h) => h.polarity < 0 && h.relevant)
    // ETF/基金是一篮子资产，单条个股新闻不构成它的风险
    const isBasket = detail.quote.kind === 'etf' || detail.quote.kind === 'fund'
    if (negative.length && !isBasket) {
      out.triggers.push({
        level: 'NEWS',
        code: pos.code,
        name: pos.name,
        reason: `负面资讯：${negative[0].title.slice(0, 50)}`,
      })
    }
  } catch (error) {
    item.error = error.message
    out.degraded.push(pos.code)
    out.triggers.push({ level: 'ERR', code: pos.code, name: pos.name, reason: `分析失败：${error.message}` })
    // R-013：K 线不可用时只允许基于实时报价的价格型判定（STOP / WARN / TP）
    if (pos.pnlPct !== null && pos.pnlPct <= STOP_HARD) {
      out.triggers.push({ level: 'STOP', code: pos.code, name: pos.name, reason: `浮亏 ${(pos.pnlPct * 100).toFixed(2)}%，触发 -3% 硬止损（价格型）` })
    } else if (pos.pnlPct !== null && pos.pnlPct <= STOP_WARN) {
      out.triggers.push({ level: 'WARN', code: pos.code, name: pos.name, reason: `浮亏 ${(pos.pnlPct * 100).toFixed(2)}%，接近止损位（价格型）` })
    }
    const tpBase = pos.firstCost ?? pos.avgCost
    const tpPct = tpBase && pos.price !== null && pos.price !== undefined ? pos.price / tpBase - 1 : pos.pnlPct
    if (tpPct !== null && tpPct >= TAKE_PROFIT_2) {
      out.triggers.push({ level: 'TP2', code: pos.code, name: pos.name, reason: `相对首仓成本 ${(tpPct * 100).toFixed(2)}%，触发 +10% 再减半（价格型）` })
    } else if (tpPct !== null && tpPct >= TAKE_PROFIT_1) {
      out.triggers.push({ level: 'TP1', code: pos.code, name: pos.name, reason: `相对首仓成本 ${(tpPct * 100).toFixed(2)}%，触发 +6% 减半（价格型）` })
    }
  }
  out.positions.push(item)
}

// R-017 持仓复检：组合内 LITE 三因子截面 z 综合分 ≤ −2 且浮亏 ≤ −3% → 主动清仓
{
  const withLite = out.positions.filter((p) => p.lite && p.pnlPct !== null)
  if (withLite.length >= 2) {
    const zs = (key) => {
      const vals = withLite.map((p) => p.lite[key]).filter((v) => v !== null && v !== undefined && Number.isFinite(v))
      if (vals.length < 2) return withLite.map(() => 0)
      const m = vals.reduce((a, b) => a + b, 0) / vals.length
      const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length) || 1
      return withLite.map((p) => {
        const v = p.lite[key]
        return v === null || v === undefined || !Number.isFinite(v) ? 0 : (v - m) / sd
      })
    }
    const zHigh = zs('distHigh20')
    const zRsi = zs('rsi14')
    const zAtr = zs('atrPct')
    withLite.forEach((p, i) => {
      const comp = zHigh[i] + zRsi[i] - zAtr[i]
      p.liteComposite = Math.round(comp * 100) / 100
      if (comp <= -2 && p.pnlPct <= -0.03) {
        out.triggers.push({
          level: 'EXIT',
          code: p.code,
          name: p.name,
          reason: `R-017 持仓复检：综合分 ${p.liteComposite} ≤ −2 且浮亏 ${(p.pnlPct * 100).toFixed(2)}% ≤ −3%，主动清仓`,
        })
      }
    })
  }
}

if (wantScan) {
  try {
    const scan = await scanWeekly({ pool: 30 })
    out.scan = {
      regime: { mood: scan.regime.mood, aboveMa20: scan.regime.indexAboveMa20 },
      actionable: scan.actionable.map(({ row, detail }) => ({
        code: row.code,
        name: row.name,
        setup: detail.signal.setup,
        score: detail.signal.score,
        timing: detail.signal.timing,
        tags: detail.signal.tags,
        winRate: detail.signal.expected?.winRate ?? null,
      })),
      top: scan.byScore.slice(0, 5).map(({ row, detail }) => ({
        code: row.code,
        name: row.name,
        score: detail.signal.score,
        setup: detail.signal.setup,
      })),
      // v2-lite 排序（R-016 修订版）：只看 breakout，按 distHigh20 + rsi14 - atrPct 截面 z 排序
      lite: (scan.lite ?? []).slice(0, 5).map((x) => ({
        code: x.code,
        name: x.name,
        composite: x.composite,
        factors: x.factors,
      })),
      rejected: (scan.rejected ?? []).map((x) => ({
        code: x.code,
        name: x.name,
        setup: x.setup,
        reason: x.reason,
      })),
    }
  } catch (error) {
    out.scan = { error: error.message }
  }
}

// 人类可读摘要
const pct = (v) => (v === null || v === undefined ? '-' : `${(v * 100).toFixed(2)}%`)
console.log(`PORTFOLIO 总资产=${snap.totalAsset} 现金=${snap.cash} 市值=${snap.marketValue} 仓位=${((snap.marketValue / snap.totalAsset) * 100).toFixed(1)}%`)
for (const p of out.positions) {
  console.log(
    `HOLD ${p.code} ${p.name} 股数=${p.shares} 现价=${p.price ?? '-'} 浮盈亏=${pct(p.pnlPct)} 形态=${p.setup ?? '-'} 质量=${p.score ?? '-'} 复检=${p.liteComposite ?? '-'}`,
  )
}
if (out.triggers.length === 0) {
  console.log('NO_TRIGGER 持仓未触发任何止损或异动条件')
} else {
  for (const t of out.triggers) console.log(`TRIGGER ${t.level} ${t.code} ${t.name} :: ${t.reason}`)
}
if (out.scan) {
  if (out.scan.error) console.log(`SCAN_ERROR ${out.scan.error}`)
  else {
    console.log(`SCAN 可执行=${out.scan.actionable.length} 大盘=${out.scan.regime.mood} 指数在20日线上方=${out.scan.regime.aboveMa20} 大盘转弱=${marketWeak}`)
    for (const s of out.scan.actionable) {
      console.log(
        `SIGNAL ${s.code} ${s.name} 形态=${s.setup} 质量=${s.score} 择时=${s.timing} 胜率=${s.winRate === null ? '-' : (s.winRate * 100).toFixed(0) + '%'} 标签=${(s.tags || []).join('/')}`,
      )
    }
    for (const s of out.scan.lite ?? []) {
      const f = s.factors || {}
      const p = (v) => (v === null || v === undefined ? '-' : `${(v * 100).toFixed(2)}%`)
      console.log(
        `LITE ${s.code} ${s.name} 综合=${s.composite} 距20日高=${p(f.distHigh20)} rsi14=${f.rsi14 === null || f.rsi14 === undefined ? '-' : f.rsi14.toFixed(1)} atr=${p(f.atrPct)}`,
      )
    }
    for (const s of out.scan.rejected ?? []) {
      console.log(`SKIP ${s.code} ${s.name} 形态=${s.setup} 原因=${s.reason}`)
    }
  }
}
if (out.degraded.length) {
  console.log(
    `DEGRADED 以下持仓 K 线不可用=${out.degraded.join(',')} :: 仅允许价格型判定（STOP/TP）；TIME/WEAK/DROP 不可用，不得据缺失数据下单`,
  )
  process.exitCode = 2
}
console.log(`JSON ${JSON.stringify(out)}`)
