// 1 万本金建仓：核心 ETF + 进攻 ETF + 两只价值股，仓位 9%~25%，留 20% 以上现金。
import { placeOrder, snapshot } from '../lib/portfolio.js'

const PLAN = [
  { code: '510300', shares: 600, note: '核心仓：沪深300ETF' },
  { code: '588000', shares: 1200, note: '进攻仓：科创50ETF' },
  { code: '000001', shares: 200, note: '价值仓：平安银行 PE5.4 评分68' },
  { code: '601668', shares: 200, note: '价值仓：中国建筑 PE6.5 评分59' },
]

for (const item of PLAN) {
  try {
    const r = await placeOrder({ side: 'buy', ...item })
    console.log(
      `成交 ${r.code} ${r.name} ${r.shares}股 @${r.price} 金额${r.amount} 费用${r.fee}`,
    )
  } catch (error) {
    console.log(`失败 ${item.code}: ${error.message}`)
  }
}

const snap = await snapshot()
const line = (p) =>
  `${p.code} ${p.name} ${p.shares}股 成本${p.avgCost} 现价${p.price} 市值${p.marketValue ?? '-'} 盈亏${p.pnl ?? '-'}`
console.log('\n=== 持仓 ===')
snap.positions.forEach((p) => console.log(line(p)))
console.log(
  `现金 ${snap.cash} | 市值 ${snap.marketValue} | 总资产 ${snap.totalAsset} | 仓位 ${(
    (snap.marketValue / snap.totalAsset) * 100
  ).toFixed(1)}%`,
)
