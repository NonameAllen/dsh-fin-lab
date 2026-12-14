// 1 万本金下的候选评估：一手成本、技术评分、是否买得起。
// !! 注意：第 15 行会调用 reset() 清空模拟盘，这是建仓期的一次性脚本，账户已有持仓时不要运行。
import { analyze } from '../lib/quant.js'
import { reset, snapshot } from '../lib/portfolio.js'

const BUDGET = 10000
const MAX_POSITION = 0.35 // 单只不超过 35%（R-007，2026-12-14 起）
const MIN_POSITION = 0.08 // 低于 8% 的仓位费用摊薄不划算

const ETF = ['510300', '510500', '588000', '159915', '512100', '512880']
const STOCK = ['601390', '000001', '601229', '601668', '600016']

await reset(BUDGET)
const before = await snapshot()
console.log('reset ->', before.cash, '仓位上限/只 =', Math.round(BUDGET * MAX_POSITION))

const rows = []
for (const code of [...ETF, ...STOCK]) {
  try {
    const a = await analyze(code)
    const price = a.quote.price
    const lot = price ? Math.round(price * 100 * 100) / 100 : null
    rows.push({
      code,
      name: a.quote.name,
      kind: a.quote.kind,
      price,
      lot,
      lotPct: lot ? Math.round((lot / BUDGET) * 1000) / 10 : null,
      affordable: lot ? lot <= BUDGET * MAX_POSITION : false,
      pct: a.quote.pct,
      score: a.score.total,
      mom20: a.snapshot.mom20,
      dd60: a.snapshot.drawdown60,
      vol: a.snapshot.vol20,
      aligned: a.snapshot.aligned,
      rel20: a.benchmark?.relative20 ?? null,
      pe: a.quote.pe,
    })
  } catch (e) {
    rows.push({ code, error: e.message })
  }
}

console.log(JSON.stringify(rows, null, 1))
