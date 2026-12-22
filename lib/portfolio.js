/** 模拟盘：撮合、费用、持仓盯市与委托单生成。真实下单走 broker 适配器，默认关闭。 */
import { randomUUID } from 'node:crypto'

import * as market from './market.js'
import { round } from './net.js'
import { normalize } from './symbols.js'
import { readJson, writeJson } from './store.js'

export const FEE = {
  commissionRate: 0.00025,
  commissionMin: 5,
  stampDutyRate: 0.0005,
  transferRate: 0.00001,
}

const DEFAULT_STATE = {
  version: 1,
  initialCash: 100000,
  cash: 100000,
  positions: [],
  orders: [],
  trades: [],
  updatedAt: null,
}

export function computeFee(side, amount) {
  const commission = Math.max(amount * FEE.commissionRate, FEE.commissionMin)
  const transfer = amount * FEE.transferRate
  const stamp = side === 'sell' ? amount * FEE.stampDutyRate : 0
  return { commission, transfer, stamp, total: commission + transfer + stamp }
}

export function lotSize(sym) {
  if (sym.market === 'HK') return 100
  return 100
}

async function load() {
  const state = await readJson('portfolio', DEFAULT_STATE)
  return { ...DEFAULT_STATE, ...state }
}

async function save(state) {
  const next = { ...state, updatedAt: new Date().toISOString() }
  await writeJson('portfolio', next)
  return next
}

export async function reset(cash = DEFAULT_STATE.initialCash) {
  return save({ ...DEFAULT_STATE, initialCash: cash, cash, positions: [], orders: [], trades: [] })
}

export async function deposit(amount) {
  const value = Number(amount)
  if (!Number.isFinite(value) || value <= 0) throw new Error('入金金额必须为正数')
  const state = await load()
  state.cash = round(state.cash + value, 2)
  state.initialCash = round(state.initialCash + value, 2)
  state.trades.unshift({
    id: randomUUID(),
    type: 'deposit',
    amount: round(value, 2),
    at: new Date().toISOString(),
  })
  return save(state)
}

/**
 * 模拟下单。price 缺省时取最新价。
 * @param {{side:'buy'|'sell', code:string, shares:number, price?:number, note?:string}} order
 */
export async function placeOrder(order) {
  const side = order.side === 'sell' ? 'sell' : 'buy'
  const sym = normalize(order.code)
  const shares = Number(order.shares)
  if (!Number.isFinite(shares) || shares <= 0) throw new Error('股数必须为正数')
  const lot = lotSize(sym)
  if (shares % lot !== 0) throw new Error(`股数需为 ${lot} 的整数倍`)

  const [quote] = await market.quotes([sym.symbol])
  if (!quote || !Number.isFinite(quote.price)) throw new Error(`无法获取 ${sym.symbol} 的实时价格`)
  const price = Number.isFinite(Number(order.price)) && Number(order.price) > 0 ? Number(order.price) : quote.price
  const amount = round(price * shares, 2)
  const fee = computeFee(side, amount)
  const state = await load()
  const now = new Date().toISOString()

  if (side === 'buy') {
    const cost = amount + fee.total
    if (cost > state.cash + 0.001) {
      throw new Error(`资金不足：需要 ${round(cost, 2)}，可用 ${round(state.cash, 2)}`)
    }
    state.cash = round(state.cash - cost, 2)
    const existing = state.positions.find((p) => p.code === sym.symbol)
    if (existing) {
      // R-009：加仓不改首仓成本（止盈基准绑定首仓成本）
      if (existing.firstCost == null) existing.firstCost = existing.avgCost
      const totalShares = existing.shares + shares
      const totalCost = existing.avgCost * existing.shares + amount + fee.total
      existing.avgCost = round(totalCost / totalShares, 4)
      existing.shares = totalShares
      existing.updatedAt = now
    } else {
      const unitCost = round((amount + fee.total) / shares, 4)
      state.positions.push({
        code: sym.symbol,
        name: quote.name,
        shares,
        avgCost: unitCost,
        firstCost: unitCost,
        openedAt: now,
        updatedAt: now,
      })
    }
  } else {
    const existing = state.positions.find((p) => p.code === sym.symbol)
    if (!existing) throw new Error(`没有 ${sym.symbol} 的持仓`)
    if (existing.shares < shares) throw new Error(`持仓不足：可卖 ${existing.shares} 股`)
    const proceeds = amount - fee.total
    state.cash = round(state.cash + proceeds, 2)
    existing.shares -= shares
    existing.updatedAt = now
    if (existing.shares === 0) {
      state.positions = state.positions.filter((p) => p.code !== sym.symbol)
    }
  }

  const record = {
    id: randomUUID(),
    side,
    code: sym.symbol,
    name: quote.name,
    shares,
    price: round(price, 4),
    amount,
    fee: round(fee.total, 2),
    status: 'filled',
    note: order.note ?? '模拟盘成交',
    createdAt: now,
  }
  state.orders.unshift(record)
  state.trades.unshift({
    id: record.id,
    type: side,
    code: sym.symbol,
    name: quote.name,
    shares,
    price: record.price,
    amount,
    fee: record.fee,
    at: now,
  })
  state.orders = state.orders.slice(0, 300)
  state.trades = state.trades.slice(0, 500)
  await save(state)
  return record
}

function localYmd(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 持仓盯市快照 */
export async function snapshot() {
  const state = await load()
  // 当日交易（本地日期）：用于把已卖出/已买入的部分计入当日盈亏
  // 原来是 sum(当前持仓 dayPnl)，会漏掉当天清仓的已实现亏损与费用（12-22 实测少算约 46 元）
  const today = localYmd()
  const todayTrades = (state.trades ?? []).filter((t) => t.at && localYmd(new Date(t.at)) === today)
  const codes = [...new Set([...state.positions.map((p) => p.code), ...todayTrades.map((t) => t.code)])]
  let quotes = []
  if (codes.length) {
    try {
      quotes = await market.quotes(codes)
    } catch {
      quotes = []
    }
  }
  const byCode = new Map(quotes.map((q) => [q.symbol, q]))
  const positions = state.positions.map((p) => {
    const q = byCode.get(p.code)
    const price = q?.price ?? null
    const marketValue = price === null ? null : round(price * p.shares, 2)
    const cost = round(p.avgCost * p.shares, 2)
    const pnl = marketValue === null ? null : round(marketValue - cost, 2)
    const pnlPct = marketValue === null || cost === 0 ? null : round(pnl / cost, 4)
    const dayPnl = q?.change === null || q?.change === undefined ? null : round(q.change * p.shares, 2)
    return {
      ...p,
      name: p.name || q?.name || p.code,
      price,
      pct: q?.pct ?? null,
      cost,
      marketValue,
      pnl,
      pnlPct,
      dayPnl,
    }
  })
  const marketValue = positions.reduce((sum, p) => sum + (p.marketValue ?? p.cost), 0)
  const totalAsset = round(state.cash + marketValue, 2)
  const totalPnl = round(totalAsset - state.initialCash, 2)

  // 当日盈亏 = 持仓昨收→现价 + 当日卖出相对昨收 − 费用 + 当日买入现价相对买入价 − 费用
  let dayPnl = 0
  for (const p of state.positions) {
    const q = byCode.get(p.code)
    if (!q || q.price == null || q.change == null) continue
    const yestClose = q.price - q.change
    const bought = todayTrades.filter((t) => t.code === p.code && t.type === 'buy').reduce((s, t) => s + t.shares, 0)
    const sold = todayTrades.filter((t) => t.code === p.code && t.type === 'sell').reduce((s, t) => s + t.shares, 0)
    const sharesYest = p.shares + sold - bought
    if (sharesYest > 0) dayPnl += (q.price - yestClose) * sharesYest
  }
  for (const t of todayTrades) {
    const q = byCode.get(t.code)
    if (!q || q.price == null || q.change == null) continue
    const yestClose = q.price - q.change
    if (t.type === 'sell') dayPnl += (t.price - yestClose) * t.shares - (t.fee ?? 0)
    else if (t.type === 'buy') dayPnl += (q.price - t.price) * t.shares - (t.fee ?? 0)
  }
  dayPnl = round(dayPnl, 2)

  return {
    cash: round(state.cash, 2),
    initialCash: state.initialCash,
    marketValue: round(marketValue, 2),
    totalAsset,
    totalPnl,
    totalPnlPct: state.initialCash ? round(totalPnl / state.initialCash, 4) : null,
    dayPnl,
    positions: positions.sort((a, b) => (b.marketValue ?? 0) - (a.marketValue ?? 0)),
    orders: state.orders.slice(0, 20),
    trades: state.trades.slice(0, 20),
    updatedAt: state.updatedAt,
  }
}

/** 生成可照抄到券商 App 的委托清单 */
export function orderTicket(orders) {
  const lines = [
    '| 方向 | 代码 | 名称 | 股数 | 参考价 | 金额 | 备注 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const o of orders) {
    lines.push(
      `| ${o.side === 'buy' ? '买入' : '卖出'} | ${o.code} | ${o.name ?? ''} | ${o.shares} | ${o.price ?? '-'} | ${o.amount ?? '-'} | ${o.note ?? ''} |`,
    )
  }
  return lines.join('\n')
}

export async function listOrders(limit = 20) {
  const state = await load()
  return state.orders.slice(0, limit)
}
