#!/usr/bin/env node
/**
 * 因子体检（评分 v2 的第一步）。
 *
 * 对每个截面日，计算候选因子与「该日之后 5 个交易日收益」的截面 Pearson 相关系数（Rank IC 的简化版），
 * 然后对全部截面日取平均，并检查前后两段时间是否稳定。
 *
 * 用法：node scripts/factor-scan.mjs [--limit=120] [--step=3]
 */
import { structure, classifySetup } from '../lib/scoring.js'
import * as market from '../lib/market.js'
import { screenCandidates } from '../lib/quant.js'

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')),
)
const LIMIT = Number(args.limit ?? 120)
const STEP = Number(args.step ?? 3)
const HORIZON = 5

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

function dailyStats(rows) {
  // 日收益波动年化
  if (rows.length < 21) return null
  const rets = []
  for (let i = rows.length - 20; i < rows.length; i += 1) {
    const prev = rows[i - 1]?.close
    const cur = rows[i]?.close
    if (prev && cur) rets.push(cur / prev - 1)
  }
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length
  const v = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length
  return Math.sqrt(v) * Math.sqrt(250)
}

function factors(rows, s) {
  if (!s) return null
  const amp20 = (() => {
    const vals = []
    for (let i = rows.length - 20; i < rows.length; i += 1) {
      const prev = rows[i - 1]?.close
      const r = rows[i]
      if (prev && r && Number.isFinite(r.high) && Number.isFinite(r.low)) vals.push((r.high - r.low) / prev)
    }
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  })()
  const amtApprox5 = rows.slice(-5).reduce((a, r) => a + (r.amount ?? (r.volume ?? 0) * (r.close ?? 0)), 0) / 5
  const amtApprox20 = rows.slice(-20).reduce((a, r) => a + (r.amount ?? (r.volume ?? 0) * (r.close ?? 0)), 0) / 20
  const turn5 = rows.slice(-5).reduce((a, r) => a + (r.turnover ?? 0), 0) / 5
  return {
    ret1: s.ret1,
    ret5: s.ret5,
    ret20: s.ret20,
    pos20: s.pos20,
    distMa20: s.distMa20,
    distHigh20: s.distHigh20,
    volRatio: s.volRatio,
    ma20Slope: s.ma20Slope,
    rsi6: s.rsi6,
    rsi14: s.rsi14,
    atrPct: s.atrPct,
    vol20: dailyStats(rows),
    amp20: amp20 || null,
    amtRatio: amtApprox20 ? amtApprox5 / amtApprox20 : null,
    turn5: turn5 || null,
    closeToMa5: s.ma5 ? s.close / s.ma5 - 1 : null,
    closeToMa10: s.ma10 ? s.close / s.ma10 - 1 : null,
    closeToMa60: s.ma60 ? s.close / s.ma60 - 1 : null,
  }
}

function pearson(xs, ys) {
  const n = xs.length
  if (n < 5) return null
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  let num = 0
  let dx = 0
  let dy = 0
  for (let i = 0; i < n; i += 1) {
    num += (xs[i] - mx) * (ys[i] - my)
    dx += (xs[i] - mx) ** 2
    dy += (ys[i] - my) ** 2
  }
  return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : null
}

function mean(a) {
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null
}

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
      const cls = classifySetup(s)
      const f = factors(slice, s)
      const fut = k[i + HORIZON]
      if (!f || !fut || !Number.isFinite(fut.close)) continue
      samples.push({
        date: k[i].date,
        code: row.code,
        setup: cls.setup,
        fwd: fut.close / k[i].close - 1,
        f,
      })
    }
    process.stdout.write('.')
  }
  console.log(`\nstocks ok=${ok} fail=${fail} samples=${samples.length}`)

  // 按日期分组做截面相关
  const byDate = new Map()
  for (const s of samples) {
    if (!byDate.has(s.date)) byDate.set(s.date, [])
    byDate.get(s.date).push(s)
  }
  const dates = [...byDate.keys()].sort()
  const mid = dates[Math.floor(dates.length / 2)]
  const keys = Object.keys(samples[0].f)

  const icSeries = (subset, factorKey) => {
    const out = []
    for (const d of dates) {
      const rows = (subset === 'all' ? byDate.get(d) : byDate.get(d).filter((r) => r.setup === subset)) ?? []
      const xs = []
      const ys = []
      for (const r of rows) {
        const v = r.f[factorKey]
        if (v === null || v === undefined || !Number.isFinite(v)) continue
        xs.push(v)
        ys.push(r.fwd)
      }
      if (xs.length < 8) continue
      const c = pearson(xs, ys)
      if (c !== null) out.push({ date: d, ic: c })
    }
    return out
  }

  const summarize = (series) => {
    if (!series.length) return { n: 0, ic: null, pos: 0, first: null, second: null }
    const ics = series.map((x) => x.ic)
    const first = series.filter((x) => x.date < mid).map((x) => x.ic)
    const second = series.filter((x) => x.date >= mid).map((x) => x.ic)
    return {
      n: series.length,
      ic: mean(ics),
      pos: ics.filter((v) => v > 0).length / ics.length,
      first: mean(first),
      second: mean(second),
    }
  }

  const pct = (v) => (v === null || v === undefined ? '-' : `${(v * 100).toFixed(2)}%`)
  const lines = []
  lines.push('factor              allIC    pos%  firstIC  secondIC | boIC    pos%  | rvIC    pos%')
  for (const key of keys) {
    const all = summarize(icSeries('all', key))
    const bo = summarize(icSeries('breakout', key))
    const rv = summarize(icSeries('reversal', key))
    lines.push(
      `${key.padEnd(18)} ${pct(all.ic).padStart(7)} ${(all.pos * 100).toFixed(0).padStart(4)}% ${pct(all.first).padStart(7)} ${pct(all.second).padStart(7)} | ` +
        `${pct(bo.ic).padStart(7)} ${(bo.pos * 100).toFixed(0).padStart(4)}% | ${pct(rv.ic).padStart(7)} ${(rv.pos * 100).toFixed(0).padStart(4)}%`,
    )
  }
  console.log(lines.join('\n'))

  // —— 组合候选：按日截面标准化后合成 ——
  const composites = {
    '参考 volRatio': ['volRatio'],
    '稳定6: 位置+RSI+区间+10日+5日+低波': ['distHigh20', 'rsi14', 'pos20', 'closeToMa10', 'ret5', '-atrPct'],
    '简洁4: 位置+RSI+10日+低波': ['distHigh20', 'rsi14', 'closeToMa10', '-atrPct'],
    '简洁3: 位置+RSI+低波': ['distHigh20', 'rsi14', '-atrPct'],
    '量能+位置+趋势-低波': ['volRatio', 'distHigh20', 'ma20Slope', 'rsi14', '-atrPct'],
    'old-style 追高': ['ret5', 'distMa20', 'pos20', 'volRatio', '-atrPct'],
  }
  const zByDate = new Map()
  for (const d of dates) {
    const rows = byDate.get(d)
    const zs = rows.map(() => ({}))
    const allKeys = [...new Set(Object.values(composites).flat().map((k) => k.replace(/^-/, '')))]
    for (const key of allKeys) {
      const vals = rows.map((r) => r.f[key]).filter((v) => v !== null && v !== undefined && Number.isFinite(v))
      if (vals.length < 8) continue
      const m = vals.reduce((a, b) => a + b, 0) / vals.length
      const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length) || 1
      rows.forEach((r, idx) => {
        const v = r.f[key]
        zs[idx][key] = v === null || v === undefined || !Number.isFinite(v) ? 0 : (v - m) / sd
      })
    }
    zByDate.set(d, { rows, zs })
  }
  const compositeSeries = (name) => {
    const list = composites[name]
    const out = []
    for (const d of dates) {
      const { rows, zs } = zByDate.get(d)
      const xs = []
      const ys = []
      rows.forEach((r, idx) => {
        let s = 0
        for (const term of list) {
          const neg = term.startsWith('-')
          const key = neg ? term.slice(1) : term
          s += (neg ? -1 : 1) * (zs[idx][key] ?? 0)
        }
        xs.push(s)
        ys.push(r.fwd)
      })
      if (xs.length < 8) continue
      const c = pearson(xs, ys)
      if (c !== null) out.push({ date: d, ic: c })
    }
    return summarize(out)
  }
  console.log('\n组合候选（按日标准化合成）:')
  for (const name of Object.keys(composites)) {
    const s = compositeSeries(name)
    console.log(
      `${name.padEnd(22)} IC=${pct(s.ic).padStart(7)}  正比例=${(s.pos * 100).toFixed(0).padStart(3)}%  前半=${pct(s.first).padStart(7)}  后半=${pct(s.second).padStart(7)}`,
    )
  }

  // 组合 quintile 收益（用 -量能+位置+趋势 合成）
  const bestName = '简洁3: 位置+RSI+低波'
  const scored = []
  for (const d of dates) {
    const { rows, zs } = zByDate.get(d)
    const list = composites[bestName]
    rows.forEach((r, idx) => {
      let s = 0
      for (const term of list) {
        const neg = term.startsWith('-')
        const key = neg ? term.slice(1) : term
        s += (neg ? -1 : 1) * (zs[idx][key] ?? 0)
      }
      scored.push({ date: d, s, fwd: r.fwd, setup: r.setup })
    })
  }
  scored.sort((a, b) => a.s - b.s)
  console.log(`\n${bestName} 五档（全样本）:`)
  for (let q = 0; q < 5; q += 1) {
    const part = scored.slice(Math.floor((q * scored.length) / 5), Math.floor(((q + 1) * scored.length) / 5))
    const f = part.map((x) => x.fwd)
    console.log(
      `Q${q + 1} n=${part.length} 均值=${(mean(f) * 100).toFixed(2)}% 胜率=${((f.filter((v) => v > 0).length / f.length) * 100).toFixed(0)}%`,
    )
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
