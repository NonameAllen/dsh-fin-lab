/**
 * 数据门面：统一入口 + 多源降级 + 熔断。
 * 东方财富字段最全，腾讯最稳，新浪列表可用。
 */
import * as em from './eastmoney.js'
import * as sina from './sina.js'
import * as tx from './tencent.js'
import { getJson, num } from './net.js'
import { normalize } from './symbols.js'

const FAIL_THRESHOLD = 2
const COOLDOWN_MS = 60000
const health = new Map()

function available(name) {
  const h = health.get(name)
  return !h || h.until <= Date.now()
}

function markFail(name, reason) {
  const h = health.get(name) ?? { fails: 0, until: 0, lastError: '' }
  h.fails += 1
  h.lastError = reason ? String(reason).slice(0, 120) : h.lastError
  if (h.fails >= FAIL_THRESHOLD) h.until = Date.now() + COOLDOWN_MS
  health.set(name, h)
}

function markOk(name) {
  const h = health.get(name)
  if (h) h.fails = 0
}

async function tryProvider(name, fn) {
  if (!available(name)) return null
  try {
    const value = await fn()
    if (value === null || value === undefined) return null
    if (Array.isArray(value) && value.length === 0) return null
    if (value.rows && value.rows.length === 0) return null
    markOk(name)
    return value
  } catch (error) {
    markFail(name, error?.message)
    return null
  }
}

export function healthSnapshot() {
  return [...health.entries()].map(([name, h]) => ({
    name,
    failures: h.fails,
    cooling: h.until > Date.now(),
    retryInMs: Math.max(0, h.until - Date.now()),
    lastError: h.lastError,
  }))
}

/** 批量实时行情 */
export async function quotes(inputs) {
  const wanted = Array.isArray(inputs) ? inputs : [inputs]
  const symbols = wanted.map((x) => {
    try {
      return normalize(String(x))
    } catch {
      return null
    }
  })
  const keys = symbols.map((s) => (s ? s.symbol : null))
  const result = new Map()
  const missing = () => keys.filter((k) => k && !result.has(k))
  const pendingArgs = () => missing()

  const fromEm = await tryProvider('eastmoney.quote', () => em.quotes(pendingArgs()))
  for (const row of fromEm ?? []) result.set(row.symbol, row)

  if (missing().length) {
    const fromEmSingle = await tryProvider('eastmoney.quote-one', () =>
      em.quotesBySymbol(pendingArgs()),
    )
    for (const row of fromEmSingle ?? []) result.set(row.symbol, row)
  }
  if (missing().length) {
    const fromTx = await tryProvider('tencent.quote', () => tx.quotes(pendingArgs()))
    for (const row of fromTx ?? []) result.set(row.symbol, row)
  }
  if (missing().length) {
    const fromSina = await tryProvider('sina.quote', () => sina.quotes(pendingArgs()))
    for (const row of fromSina ?? []) result.set(row.symbol, row)
  }

  // 场外基金没有盘口，用净值兜底
  for (const sym of symbols) {
    if (!sym || sym.market !== 'OF' || result.has(sym.symbol)) continue
    const fund = await tryProvider('eastmoney.fund', () => em.fundDetail(sym.code))
    if (!fund) continue
    result.set(sym.symbol, {
      ...fund,
      symbol: sym.symbol,
      code: sym.code,
      name: fund.name,
      market: 'OF',
      kind: 'fund',
      source: 'eastmoney-fund',
    })
  }

  return keys.map((k) => result.get(k)).filter(Boolean)
}

export async function quote(input) {
  const [row] = await quotes([input])
  return row ?? null
}

/** 历史 K 线 */
export async function klines(input, options = {}) {
  const fromEm = await tryProvider('eastmoney.kline', () => em.klines(input, options))
  if (fromEm) return fromEm
  const fromTx = await tryProvider('tencent.kline', () => tx.klines(input, options))
  if (fromTx) return fromTx
  throw new Error(`无法获取 ${input} 的历史 K 线，数据源均不可用`)
}

/** 全市场筛选列表 */
export async function screen(query = {}) {
  const fromEm = await tryProvider('eastmoney.screen', () => em.screen(query))
  if (fromEm) return fromEm
  const fromSina = await tryProvider('sina.screen', () => sina.screen(query))
  if (fromSina) return fromSina
  throw new Error('全市场列表暂不可用（东财与新浪均失败）')
}

/** 大盘指数 */
export async function indices() {
  const fromEm = await tryProvider('eastmoney.indices', () => em.indices())
  if (fromEm && fromEm.length) return fromEm
  const fromSina = await tryProvider('sina.indices', () => sina.indices())
  if (fromSina && fromSina.length) return fromSina
  return []
}

/** 场外基金净值与历史 */
export async function fund(input) {
  return tryProvider('eastmoney.fund', () => em.fundDetail(input))
}

/** 标的搜索联想（东财搜索接口） */
export async function search(keyword, count = 10) {
  const url = `https://searchapi.eastmoney.com/api/suggest/get?input=${encodeURIComponent(
    keyword,
  )}&type=14&token=D43BF722C8E33BDC906FB84D85E326E8&count=${count}`
  try {
    const json = await getJson(url, { timeoutMs: 7000 })
    const rows = json?.QuotationCodeTable?.Data ?? []
    return rows
      .filter((row) => ['ABStock', 'HKStock', 'Fund', 'Index'].includes(row?.SecurityTypeName) || row?.MktNum)
      .map((row) => ({
        code: row.Code,
        name: row.Name,
        marketNumber: String(row.MktNum),
        type: row.SecurityTypeName ?? row.SecurityType,
        secid: `${row.MktNum}.${row.Code}`,
        pinyin: row.PinYin,
      }))
  } catch {
    return []
  }
}

export { em, sina, tx, num }
