#!/usr/bin/env node
/**
 * 评分模型的样本外检验。
 *
 * 做法：全市场抽样 → 拉 250 日 K 线 → 在历史每一个截面日，用「截至当日」的数据打分
 * （与线上 scoreForWeek 同一套函数，只关掉最后的前瞻统计），再看之后 5 个交易日的真实收益。
 * 关注的问题只有一个：**分数越高，未来 5 日收益是不是真的越高？**
 *
 * 用法：node scripts/score-backtest.mjs [--limit=60] [--step=3]
 */
import { scoreForWeek } from '../lib/scoring.js'
import * as market from '../lib/market.js'
import { screenCandidates } from '../lib/quant.js'

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')),
)
const LIMIT = Number(args.limit ?? 60)
const STEP = Number(args.step ?? 3)
const HORIZON = 5

async function getUniverse() {
  const seen = new Map()
  for (const preset of ['momentum', 'active', 'value']) {
    try {
      const r = await screenCandidates({ preset, top: Math.ceil(LIMIT / 3) + 5, pageSize: 300 })
      for (const row of r.rows) {
        if (row.code && !seen.has(row.code)) seen.set(row.code, row)
      }
    } catch (e) {
      console.log(`universe ${preset} failed: ${e.message}`)
    }
  }
  return [...seen.values()].slice(0, LIMIT)
}

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
const pct = (v) => (v === null || v === undefined ? '-' : `${(v * 100).toFixed(2)}%`)
const fmt = (v) => (v === null ? '-' : v.toFixed(3))

function bucketOf(score) {
  if (score < 50) return '<50'
  if (score < 60) return '50-59'
  if (score < 70) return '60-69'
  if (score < 80) return '70-79'
  return '80+'
}

function summarize(rows, label) {
  const f = rows.map((r) => r.fwd)
  if (!f.length) {
    console.log(`${label}: 无样本`)
    return
  }
  console.log(
    `${label.padEnd(22)} n=${String(rows.length).padStart(5)}  均值=${pct(mean(f)).padStart(7)}  ` +
      `中位=${pct([...f].sort((a, b) => a - b)[Math.floor(f.length / 2)]).padStart(7)}  ` +
      `胜率=${pct(f.filter((v) => v > 0).length / f.length).padStart(7)}`,
  )
}

function pearson(xs, ys) {
  const n = xs.length
  if (n < 3) return null
  const mx = mean(xs)
  const my = mean(ys)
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

async function main() {
  const universe = await getUniverse()
  console.log(`universe=${universe.length}  step=${STEP}  horizon=${HORIZON}d\n`)

  const samples = []
  let okStocks = 0
  let failStocks = 0
  for (const row of universe) {
    let k
    try {
      k = await market.klines(row.code, { klt: 101, fqt: 1, lmt: 250 })
    } catch {
      failStocks += 1
      continue
    }
    if (!Array.isArray(k) || k.length < 80) {
      failStocks += 1
      continue
    }
    okStocks += 1
    for (let i = 60; i < k.length - HORIZON; i += STEP) {
      const bar = k[i]
      if (!Number.isFinite(bar.close) || !bar.close) continue
      const future = k[i + HORIZON]
      if (!future || !Number.isFinite(future.close)) continue
      const quote = {
        code: row.code,
        name: row.name,
        price: bar.close,
        pct: bar.pct ?? null,
        amount: bar.amount ?? null,
        turnover: bar.turnover ?? null,
        pe: null,
      }
      let res
      try {
        res = scoreForWeek({
          quote,
          klines: k.slice(0, i + 1),
          news: [],
          regime: {},
          skipForward: true,
        })
      } catch {
        continue
      }
      samples.push({
        code: row.code,
        date: bar.date,
        setup: res.setup,
        score: res.score,
        flags: res.flags.length,
        actionable: res.actionable,
        fwd: future.close / bar.close - 1,
        parts: res.parts,
      })
    }
    process.stdout.write('.')
  }
  console.log(`\n\nstocks ok=${okStocks} fail=${failStocks}  samples=${samples.length}\n`)
  if (!samples.length) return

  summarize(samples, '全样本（基准）')
  for (const setup of ['breakout', 'reversal', 'none']) {
    summarize(samples.filter((s) => s.setup === setup), `形态=${setup}`)
  }
  summarize(samples.filter((s) => s.actionable), '可执行信号')

  console.log('\n按分数分档（全样本）：')
  for (const b of ['<50', '50-59', '60-69', '70-79', '80+']) {
    summarize(samples.filter((s) => bucketOf(s.score) === b), `分档 ${b}`)
  }

  console.log('\n按分数分档（仅 breakout）：')
  for (const b of ['<50', '50-59', '60-69', '70-79', '80+']) {
    summarize(samples.filter((s) => s.setup === 'breakout' && bucketOf(s.score) === b), `breakout ${b}`)
  }

  console.log('\n按分数分档（仅 reversal）：')
  for (const b of ['<50', '50-59', '60-69', '70-79', '80+']) {
    summarize(samples.filter((s) => s.setup === 'reversal' && bucketOf(s.score) === b), `reversal ${b}`)
  }

  const corrAll = pearson(samples.map((s) => s.score), samples.map((s) => s.fwd))
  const bo = samples.filter((s) => s.setup === 'breakout')
  const corrBo = pearson(bo.map((s) => s.score), bo.map((s) => s.fwd))
  console.log(`\n相关系数 score~fwd5 全样本=${fmt(corrAll)}  breakout=${fmt(corrBo)}`)

  const keys = Object.keys(samples[0].parts ?? {})
  const ic = keys.map((k) => ({
    k,
    ic: pearson(
      samples.map((s) => s.parts?.[k] ?? 0),
      samples.map((s) => s.fwd),
    ),
    icBo: pearson(
      bo.map((s) => s.parts?.[k] ?? 0),
      bo.map((s) => s.fwd),
    ),
  }))
  ic.sort((a, b) => (b.icBo ?? -9) - (a.icBo ?? -9))
  console.log('\n分项与未来 5 日收益的相关系数（>0 才有正预测力）：')
  for (const row of ic) {
    console.log(`${row.k.padEnd(8)} 全样本=${fmt(row.ic)}   breakout=${fmt(row.icBo)}`)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
