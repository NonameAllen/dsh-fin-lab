import assert from 'node:assert/strict'
import test from 'node:test'

import {
  annualizedReturn,
  annualVol,
  atr,
  clamp,
  correlation,
  ema,
  highest,
  lowest,
  maxDrawdown,
  percentileRank,
  returns,
  rsi,
  sharpe,
  sma,
  stdev,
} from '../lib/indicators.js'

test('sma 前 period-1 项为 null，之后为算术平均', () => {
  const out = sma([1, 2, 3, 4, 5], 3)
  assert.deepEqual(out, [null, null, 2, 3, 4])
})

test('ema 收敛于常数序列', () => {
  const out = ema([5, 5, 5, 5, 5], 3)
  assert.equal(out[4], 5)
  assert.equal(out[0], null)
})

test('rsi 单边上涨接近 100', () => {
  const values = Array.from({ length: 20 }, (_, i) => 100 + i)
  const out = rsi(values, 14)
  assert.ok(out[19] > 99)
  assert.equal(out[0], null)
})

test('rsi 单边下跌接近 0', () => {
  const values = Array.from({ length: 20 }, (_, i) => 100 - i)
  assert.ok(rsi(values, 14)[19] < 1)
})

test('atr 对恒定振幅给出稳定值', () => {
  const n = 20
  const highs = Array.from({ length: n }, () => 11)
  const lows = Array.from({ length: n }, () => 9)
  const closes = Array.from({ length: n }, () => 10)
  const out = atr(highs, lows, closes, 14)
  assert.equal(out[13], 2)
  assert.equal(out[0], null)
})

test('stdev 用样本标准差', () => {
  const out = stdev([2, 4, 4, 4, 5, 5, 7, 9], 8)
  assert.ok(Math.abs(out[7] - 2.138) < 0.01)
})

test('maxDrawdown 识别回撤幅度', () => {
  assert.ok(Math.abs(maxDrawdown([100, 120, 60, 80]) + 0.5) < 1e-9)
  assert.equal(maxDrawdown([1, 2, 3]), 0)
})

test('returns 与年化指标', () => {
  const r = returns([100, 110, 99])
  assert.equal(r[0], null)
  assert.ok(Math.abs(r[1] - 0.1) < 1e-9)
  const annual = annualizedReturn(0.1, 126)
  assert.ok(annual > 0.2 && annual < 0.22)
})

test('annualVol 与 sharpe 对常数收益为 0 或 null', () => {
  const flat = new Array(30).fill(0)
  assert.equal(annualVol(flat), 0)
  assert.equal(sharpe(flat), null)
})

test('correlation 完全同向为 1，反向为 -1', () => {
  const a = [1, 2, 3, 4, 5]
  assert.ok(Math.abs(correlation(a, a) - 1) < 1e-9)
  assert.ok(Math.abs(correlation(a, a.map((x) => -x)) + 1) < 1e-9)
})

test('percentileRank / highest / lowest', () => {
  assert.equal(percentileRank([1, 2, 3, 4], 3), 0.5)
  assert.deepEqual(highest([1, 5, 3], 2), [null, 5, 5])
  assert.deepEqual(lowest([4, 2, 3], 2), [null, 2, 2])
})

test('clamp 边界', () => {
  assert.equal(clamp(1.5, 0, 1), 1)
  assert.equal(clamp(-1, 0, 1), 0)
  assert.equal(clamp(Number.NaN), null)
})
