#!/usr/bin/env node
/**
 * 赢家画像：未来 5 日涨幅 ≥10% 的股票，在上涨「之前」长什么样？
 *
 * 做法：全市场抽样 → 250 日 K 线 → 每个截面日算指标 → 看之后 5 日收益。
 * 输出：① 大涨/大跌样本的指标均值对比；② 各指标五档里「大涨概率」的分布。
 *
 * 用法：node scripts/winner-profile.mjs [--limit=120] [--step=2]
 */
import { structure, classifySetup } from '../lib/scoring.js'
import * as market from '../lib/market.js'
import { screenCandidates } from '../lib/quant.js'
import { annualVol } from '../lib/indicators.js'

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')))
const LIMIT = Number(args.limit ?? 120)
const STEP = Number(args.step ?? 2)
const HORIZON = 5
const WIN = 0.10
const LOSE = -0.05

async function getUniverse() {
  const seen = new Map()
  for (const preset of ['momentum', 'active', 'value']) {
    try {
      const r = await screenCandidates({ preset, top: Math.ceil(LIMIT / 3) + 5, pageSize: 300 })
      for (const row of r.rows) if (row.code && !seen.has(row.code)) seen.set(row.code, row)
    } catch (e) {
      console.log(`universe ${preset} failed: ${e.message}`)
    }
  }
  return [...seen.values()].slice(0, LIMIT)
}

function vol20Of(rows) {
  if (rows.length < 21) return null
  const rets = []
  for (let i = rows.length - 20; i < rows.length; i += 1) rets.push(rows[i].close / rows[i - 1].close - 1)
  return annualVol(rets, 250)
}

function feats(slice, s) {
  return {
    distHigh20: s.distHigh20,
    rsi14: s.rsi14,
    rsi6: s.rsi6,
    atrPct: s.atrPct,
    pos20: s.pos20,
    distMa20: s.distMa20,
    volRatio: s.volRatio,
    ret5: s.ret5,
    ret20: s.ret20,
    ret1: s.ret1,
    closeToMa5: s.ma5 ? s.close / s.ma5 - 1 : null,
    closeToMa10: s.ma10 ? s.close / s.ma10 - 1 : null,
    closeToMa60: s.ma60 ? s.close / s.ma60 - 1 : null,
    ma20Slope: s.ma20Slope,
    vol20: vol20Of(slice),
  }
}

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
const pct = (v) => (v === null || v === undefined ? '-' : `${(v * 100).toFixed(2)}%`)

async function main() {
  const universe = await getUniverse()
  console.log(`universe=${universe.length} step=${STEP}`)
  const samples = []
  let ok = 0
  let fail = 0
  for (const row of universe) {
    let k
    try {
      k = await market.klines(row.code, { klt: 101, fqt: 1, lmt: 250 })
    } catch {
      fail += 1
      continue
    }
    if (!Array.isArray(k) || k.length < 80) {
      fail += 1
      continue
    }
    ok += 1
    for (let i = 60; i < k.length - HORIZON; i += STEP) {
      const slice = k.slice(0, i + 1)
      const s = structure(slice)
      if (!s) continue
      const fut = k[i + HORIZON]
      if (!fut || !Number.isFinite(fut.close)) continue
      const fwd = fut.close / k[i].close - 1
      samples.push({ date: k[i].date, code: row.code, setup: classifySetup(s).setup, fwd, f: feats(slice, s) })
    }
    process.stdout.write('.')
  }
  console.log(`\nstocks ok=${ok} fail=${fail} samples=${samples.length}`)

  const winners = samples.filter((x) => x.fwd >= WIN)
  const losers = samples.filter((x) => x.fwd <= LOSE)
  const base = samples
  console.log(`\n大涨(≥+10%)样本 n=${winners.length}（占比 ${((winners.length / base.length) * 100).toFixed(1)}%）`);
  console.log(`大跌(≤−5%)样本 n=${losers.length}（占比 ${((losers.length / base.length) * 100).toFixed(1)}%）`);
  console.log(`全样本 5 日均值=${pct(mean(base.map((x) => x.fwd)))}`)

  const keys = Object.keys(samples[0].f)
  console.log('\n=== ① 指标均值：大涨前 vs 大跌前 vs 全样本 ===')
  console.log('factor       大涨前均值   大跌前均值   全样本均值   方向')
  for (const key of keys) {
    const w = mean(winners.map((x) => x.f[key]).filter(Number.isFinite))
    const l = mean(losers.map((x) => x.f[key]).filter(Number.isFinite))
    const a = mean(base.map((x) => x.f[key]).filter(Number.isFinite))
    if (w === null || a === null) continue
    const dir = w > a ? '↑ 越高越好' : '↓ 越低越好'
    console.log(
      `${key.padEnd(13)} ${(w).toFixed(4).padStart(10)} ${(l === null ? '-' : l.toFixed(4)).padStart(10)} ${a.toFixed(4).padStart(10)}   ${dir}`,
    )
  }

  console.log('\n=== ② 按指标分五档看「5 日大涨概率」 ===')
  for (const key of keys) {
    const rows = samples.filter((x) => Number.isFinite(x.f[key]))
    if (rows.length < 100) continue
    rows.sort((a, b) => a.f[key] - b.f[key])
    const qs = []
    for (let q = 0; q < 5; q += 1) {
      const part = rows.slice(Math.floor((q * rows.length) / 5), Math.floor(((q + 1) * rows.length) / 5))
      const pWin = part.filter((x) => x.fwd >= WIN).length / part.length
      const avg = mean(part.map((x) => x.fwd))
      qs.push(`${(pWin * 100).toFixed(1)}%/${(avg * 100).toFixed(2)}%`)
    }
    console.log(`${key.padEnd(13)} Q1..Q5 大涨率/均值: ${qs.join('  ')}`)
  }

  console.log('\n=== ③ 按形态 ===')
  for (const st of ['breakout', 'reversal', 'none']) {
    const part = samples.filter((x) => x.setup === st)
    if (!part.length) continue
    const pWin = part.filter((x) => x.fwd >= WIN).length / part.length
    console.log(`${st.padEnd(10)} n=${part.length} 大涨率=${(pWin * 100).toFixed(1)}% 均值=${pct(mean(part.map((x) => x.fwd)))}`)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
