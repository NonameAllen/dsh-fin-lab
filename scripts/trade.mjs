#!/usr/bin/env node
/**
 * 模拟盘下单入口。
 *
 * 用法：
 *   node scripts/trade.mjs buy  601668 500
 *   node scripts/trade.mjs buy  510300 200 --price=4.065
 *   node scripts/trade.mjs sell 588000 1200 --note="时间止损"
 *   node scripts/trade.mjs --snapshot
 *
 * 不带 --price 时按最新价成交；成交后打印持仓与仓位占比，便于核对规则边界。
 */
import * as portfolio from '../lib/portfolio.js'

function parseArgs(argv) {
  const opts = { price: null, note: null }
  const rest = []
  for (const arg of argv) {
    const m = /^--([a-zA-Z]+)=(.*)$/.exec(arg)
    if (m) {
      const [, key, value] = m
      if (key === 'price') opts.price = Number(value)
      else if (key === 'note') opts.note = value
      continue
    }
    rest.push(arg)
  }
  return { opts, rest }
}

function pct(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-'
  return `${(value * 100).toFixed(2)}%`
}

function money(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-'
  return value.toFixed(2)
}

async function printSnapshot(label = 'PORTFOLIO') {
  const snap = await portfolio.snapshot()
  const total = snap.totalAsset || 1
  const weight = snap.marketValue / total
  console.log(
    `${label} 总资产=${money(snap.totalAsset)} 现金=${money(snap.cash)}(${pct(snap.cash / total)}) 市值=${money(snap.marketValue)}(${pct(weight)}) 累计=${pct(snap.totalPnlPct)}`,
  )
  for (const p of snap.positions) {
    const w = (p.marketValue ?? 0) / total
    console.log(
      `  ${p.code} ${p.name} ${p.shares}股 成本=${p.avgCost} 现价=${p.price ?? '-'} 浮盈亏=${pct(p.pnlPct)} 占比=${pct(w)}`,
    )
    if (w > 0.35 + 1e-9) console.log(`  !! 超单只上限 35%：${p.code} ${pct(w)}`)
  }
  if (snap.cash / total < 0.10 - 1e-9) console.log(`  !! 现金低于 10% 底线：${pct(snap.cash / total)}`)
  return snap
}

async function main() {
  const argv = process.argv.slice(2)
  if (!argv.length || argv[0] === '--snapshot' || argv[0] === 'snapshot') {
    await printSnapshot()
    return
  }
  const { opts, rest } = parseArgs(argv)
  const [sideRaw, code, sharesRaw] = rest
  const side = sideRaw === 'sell' ? 'sell' : sideRaw === 'buy' ? 'buy' : null
  if (!side || !code || !sharesRaw) {
    console.error('用法：node scripts/trade.mjs <buy|sell> <代码> <股数> [--price=..] [--note=..]')
    process.exit(1)
  }
  const order = await portfolio.placeOrder({
    side,
    code,
    shares: Number(sharesRaw),
    price: opts.price ?? undefined,
    note: opts.note ?? undefined,
  })
  console.log(
    `FILLED ${order.side} ${order.code} ${order.name} ${order.shares}股 @${order.price} 金额=${money(order.amount)} 费用=${money(order.fee)}`,
  )
  await printSnapshot('AFTER')
}

main().catch((error) => {
  console.error(`ORDER FAILED: ${error?.message ?? error}`)
  process.exit(1)
})
