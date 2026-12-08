// 建仓前的数据准备：大盘环境 + 候选池 + 深度评分，输出紧凑 JSON 供决策。
import { analyze, marketRegime, screenCandidates } from '../lib/quant.js'

const out = {}

try {
  out.regime = await marketRegime()
} catch (e) {
  out.regimeError = e.message
}

const pools = {}
for (const preset of ['momentum', 'active', 'value', 'etf']) {
  try {
    const r = await screenCandidates({ preset, top: 12, pageSize: 300 })
    pools[preset] = {
      source: r.source,
      rows: r.rows.map((x) => ({
        code: x.code,
        name: x.name,
        price: x.price,
        pct: x.pct,
        turnover: x.turnover,
        amount: x.amount ? Math.round(x.amount / 1e8) + '亿' : null,
        pe: x.pe,
        quick: x.quickScore,
      })),
    }
  } catch (e) {
    pools[preset] = { error: e.message }
  }
}
out.pools = pools

const shortlist = (pools.momentum?.rows ?? [])
  .filter((r) => r.pe && r.pe > 0 && r.pe <= 60)
  .filter((r) => r.pct !== null && r.pct < 15)
  .slice(0, 6)

out.shortlist = []
for (const row of shortlist) {
  try {
    const a = await analyze(row.code)
    out.shortlist.push({
      code: row.code,
      name: row.name,
      price: a.quote.price,
      pct: a.quote.pct,
      pe: a.quote.pe,
      score: a.score.total,
      reasons: a.score.reasons,
      mom20: a.snapshot.mom20,
      dd60: a.snapshot.drawdown60,
      vol: a.snapshot.vol20,
      ma60: a.snapshot.ma60,
      aligned: a.snapshot.aligned,
      rel20: a.benchmark?.relative20 ?? null,
    })
  } catch (e) {
    out.shortlist.push({ code: row.code, error: e.message })
  }
}

const etfCandidates = (pools.etf?.rows ?? []).slice(0, 5)
out.etfs = []
for (const row of etfCandidates) {
  try {
    const a = await analyze(row.code)
    out.etfs.push({
      code: row.code,
      name: row.name,
      price: a.quote.price,
      pct: a.quote.pct,
      amount: a.quote.amount ? Math.round(a.quote.amount / 1e8) + '亿' : null,
      score: a.score.total,
      mom20: a.snapshot.mom20,
      vol: a.snapshot.vol20,
      dd60: a.snapshot.drawdown60,
      aligned: a.snapshot.aligned,
    })
  } catch (e) {
    out.etfs.push({ code: row.code, error: e.message })
  }
}

console.log(JSON.stringify(out, null, 1))
