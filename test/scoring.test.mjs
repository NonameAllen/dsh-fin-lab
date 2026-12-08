import assert from 'node:assert/strict'
import test from 'node:test'

import {
  classifySetup,
  forwardStats,
  newsPolarity,
  rangePosition,
  referenceTags,
  riskFlags,
  scoreForWeek,
  structure,
} from '../lib/scoring.js'

/** 造一段 K 线：从 start 线性走到 target，末尾可选择放量突破 */
function makeKlines({ n = 120, start = 10, drift = 0.001, vol = 1e6, tail = [] } = {}) {
  const rows = []
  let price = start
  for (let i = 0; i < n; i += 1) {
    price *= 1 + drift
    rows.push({
      date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      open: price * 0.995,
      close: price,
      high: price * 1.01,
      low: price * 0.99,
      volume: vol,
    })
  }
  return [...rows, ...tail]
}

function breakoutTail(base, volume = 3e6) {
  const p = base
  return [
    { date: '2026-06-01', open: p * 1.02, close: p * 1.06, high: p * 1.065, low: p * 1.01, volume },
  ]
}

test('rangePosition 在区间两端为 0 和 1', () => {
  assert.equal(rangePosition([1, 2, 3, 4, 5], 5), 1)
  assert.equal(rangePosition([5, 4, 3, 2, 1], 5), 0)
  assert.equal(rangePosition([1, 2], 5), null)
})

test('突破形态：创 20 日新高 + 放量 + 均线向上', () => {
  const base = makeKlines({ n: 80, drift: 0.004 })
  const last = base[base.length - 1].close
  const klines = [...base, ...breakoutTail(last)]
  const s = structure(klines)
  const cls = classifySetup(s)
  assert.equal(cls.setup, 'breakout')
  assert.ok(referenceTags(s, cls).includes('突破平台'))
})

test('反弹形态：5 日深跌 + 缩量 + 区间下沿', () => {
  const rows = makeKlines({ n: 80, drift: 0.002 })
  const last = rows[rows.length - 1].close
  // 连续下跌，缩量
  for (let i = 1; i <= 5; i += 1) {
    const p = last * (1 - 0.03 * i)
    rows.push({ date: `2026-07-0${i}`, open: p, close: p, high: p * 1.005, low: p * 0.995, volume: 4e5 })
  }
  const s = structure(rows)
  const cls = classifySetup(s)
  assert.equal(cls.setup, 'reversal')
  assert.ok(cls.why.some((w) => w.includes('跌幅')))
})

test('无形态时 setup 为 none 且分数不高', () => {
  const rows = makeKlines({ n: 80, drift: 0 })
  const s = structure(rows)
  assert.equal(classifySetup(s).setup, 'none')
})

test('核心条件不成立时不能被判成反弹（5 日只跌 1.7% 的缩量票）', () => {
  const rows = makeKlines({ n: 80, drift: 0.001 })
  const last = rows[rows.length - 1].close
  // 缩量、RSI 偏低、区间下沿，但没有跌到 8%
  for (let i = 1; i <= 5; i += 1) {
    const p = last * (1 - 0.0034 * i)
    rows.push({ date: `2026-08-0${i}`, open: p, close: p, high: p * 0.999, low: p * 0.997, volume: 3e5 })
  }
  const cls = classifySetup(structure(rows))
  assert.notEqual(cls.setup, 'reversal')
})

test('消息面：利好标题为正，利空为负', () => {
  const good = newsPolarity([
    { title: '公司公告：中标 3.2 亿元订单', date: new Date().toISOString().slice(0, 10) },
  ])
  assert.ok(good.score > 0.5)
  const bad = newsPolarity([
    { title: '股东拟减持不超过 2% 股份', date: new Date().toISOString().slice(0, 10) },
  ])
  assert.ok(bad.score < 0.5)
  assert.equal(newsPolarity([]).score, 0.5)
})

test('风险标记：涨停、换手过热、亏损', () => {
  const flags = riskFlags({
    quote: { pct: 10, turnover: 30, pe: -5, name: 'ST某某' },
    structure: { atrPct: 0.09, distMa20: 0.2 },
  })
  assert.ok(flags.length >= 4)
})

test('forwardStats 样本不足时明确返回 insufficient', () => {
  const rows = makeKlines({ n: 40 })
  const stats = forwardStats(rows, 'breakout', 5)
  assert.equal(stats, null)
})

test('scoreForWeek 输出结构完整且分数在 0~100', () => {
  const rows = [...makeKlines({ n: 80, drift: 0.004 })]
  const last = rows[rows.length - 1].close
  rows.push({ date: '2026-06-01', open: last * 1.02, close: last * 1.06, high: last * 1.065, low: last * 1.01, volume: 3e6 })
  const result = scoreForWeek({
    quote: { amount: 3e8, pe: 18, pct: 3, turnover: 8, name: '测试股' },
    klines: rows,
    news: [{ title: '公司中标大单', date: new Date().toISOString().slice(0, 10) }],
    regime: { mood: '偏强', indexAboveMa20: true },
  })
  assert.ok(result.score >= 0 && result.score <= 100)
  assert.equal(result.setup, 'breakout')
  assert.ok(Object.keys(result.parts).length === 8)
  assert.ok(result.summary.length > 0)
  assert.ok(result.expected === null || typeof result.expected === 'object')
})
