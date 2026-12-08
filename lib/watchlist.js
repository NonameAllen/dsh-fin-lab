/** 自选池。 */
import * as market from './market.js'
import { normalize } from './symbols.js'
import { readJson, writeJson } from './store.js'

const DEFAULT = { codes: [] }

export async function listCodes() {
  const state = await readJson('watchlist', DEFAULT)
  return Array.isArray(state.codes) ? state.codes : []
}

/** 带行情的自选列表 */
export async function listWithQuotes() {
  const codes = await listCodes()
  if (codes.length === 0) return []
  try {
    return await market.quotes(codes)
  } catch {
    return codes.map((code) => ({ symbol: code, code, name: '', price: null, pct: null }))
  }
}

export async function add(inputs) {
  const list = Array.isArray(inputs) ? inputs : [inputs]
  const codes = await listCodes()
  const added = []
  for (const input of list) {
    try {
      const sym = normalize(input)
      if (!codes.includes(sym.symbol)) {
        codes.push(sym.symbol)
        added.push(sym.symbol)
      }
    } catch {
      /* 忽略非法代码 */
    }
  }
  await writeJson('watchlist', { codes })
  return { codes, added }
}

export async function remove(inputs) {
  const list = Array.isArray(inputs) ? inputs : [inputs]
  const targets = new Set()
  for (const input of list) {
    try {
      targets.add(normalize(input).symbol)
    } catch {
      targets.add(String(input))
    }
  }
  const codes = (await listCodes()).filter((c) => !targets.has(c))
  await writeJson('watchlist', { codes })
  return { codes }
}
