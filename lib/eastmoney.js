/**
 * 东方财富行情/基金数据源。
 * 全部为公开接口，无需 key；失败时由上层降级到腾讯/新浪。
 */
import { createCache, getJson, getText, num, parseJsonish, round } from './net.js'
import { normalize, secidOf, tencentId } from './symbols.js'

const QUOTE_FIELDS = 'f2,f3,f4,f5,f6,f7,f8,f9,f10,f12,f13,f14,f15,f16,f17,f18,f20,f21,f23,f62'
const LIST_FIELDS =
  'f2,f3,f5,f6,f7,f8,f9,f10,f12,f14,f15,f16,f17,f18,f20,f21,f23,f24,f25,f62,f100'
const KLINE_FIELDS2 = 'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61'

const cache = createCache({ ttl: 5000, max: 800 })
const klineCache = createCache({ ttl: 60000, max: 200 })
const listCache = createCache({ ttl: 20000, max: 60 })

export const UNIVERSE = {
  a: 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048',
  sh: 'm:1+t:2,m:1+t:23',
  sz: 'm:0+t:6,m:0+t:80',
  cyb: 'm:0+t:80',
  kcb: 'm:1+t:23',
  bj: 'm:0+t:81+s:2048',
  etf: 'b:MK0021,b:MK0022,b:MK0023,b:MK0024',
  hk: 'm:128+t:3,m:128+t:4,m:128+t:1,m:128+t:2',
}

export const INDEX_BOARD = [
  '1.000001', // 上证指数
  '0.399001', // 深证成指
  '0.399006', // 创业板指
  '1.000688', // 科创50
  '100.HSI', // 恒生指数
  '100.HSCEI', // 国企指数
]

function marketFromNumber(n) {
  const m = Number(n)
  if (m === 1) return 'SH'
  if (m === 0) return 'SZ'
  if (m === 116 || m === 128) return 'HK'
  if (m === 100) return 'HK'
  return 'SH'
}

export function symbolFromRow(row) {
  const code = String(row.f12 ?? '')
  const market = marketFromNumber(row.f13)
  if (!/^\d{5,6}$/.test(code)) return null
  try {
    return normalize(market === 'HK' ? `${code}.HK` : `${code}.${market}`)
  } catch {
    return null
  }
}

function toQuote(row, sym) {
  const price = num(row.f2)
  return {
    symbol: sym.symbol,
    code: sym.code,
    name: row.f14 ?? '',
    market: sym.market,
    kind: sym.kind,
    price,
    prevClose: num(row.f18),
    open: num(row.f17),
    high: num(row.f15),
    low: num(row.f16),
    change: num(row.f4),
    pct: num(row.f3),
    amplitude: num(row.f7),
    volume: num(row.f5),
    volumeUnit: sym.market === 'HK' ? '股' : '手',
    amount: num(row.f6),
    turnover: num(row.f8),
    pe: num(row.f9),
    pb: num(row.f23),
    volumeRatio: num(row.f10),
    marketCap: num(row.f20),
    floatCap: num(row.f21),
    mainNetInflow: num(row.f62),
    pct60d: num(row.f24),
    pctYtd: num(row.f25),
    industry: row.f100 && row.f100 !== '-' ? String(row.f100) : null,
    source: 'eastmoney',
    suspended: price === null || price === 0,
  }
}

/* ------------------------------------------------------------------ 行情 */

async function ulistQuotes(symbols) {
  const secids = symbols.map((s) => s.secid).join(',')
  const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?secids=${secids}&fltt=2&invt=2&fields=${QUOTE_FIELDS}&ut=fa5fd1943c7b386f172d6893dbfba10b`
  const json = await getJson(url, { headers: { Referer: 'https://quote.eastmoney.com/' } })
  const diff = json?.data?.diff
  if (!diff) return []
  const rows = Array.isArray(diff) ? diff : Object.values(diff)
  const byCode = new Map()
  for (const row of rows) {
    const sym = symbolFromRow(row)
    if (sym) byCode.set(`${sym.code}.${sym.market}`, { row, sym })
  }
  const out = []
  for (const sym of symbols) {
    const hit = byCode.get(`${sym.code}.${sym.market}`)
    if (hit) out.push(toQuote(hit.row, sym))
  }
  return out
}

/** 腾讯行情兜底，GBK 编码 */
async function tencentQuotes(symbols) {
  const ids = symbols.map((s) => tencentId(s)).join(',')
  const text = await getText(`https://qt.gtimg.cn/q=${ids}`, { encoding: 'gb18030' })
  const out = []
  for (const line of text.split(';')) {
    const m = line.match(/v_([a-z]{2}\d{5,6})="([^"]*)"/)
    if (!m) continue
    const fields = m[2].split('~')
    if (fields.length < 40) continue
    const code = fields[2]
    const isHK = m[1].startsWith('hk')
    let sym
    try {
      sym = normalize(isHK ? `${code}.HK` : `${m[1].slice(0, 2).toUpperCase()}${code}`)
    } catch {
      continue
    }
    const price = num(fields[3])
    out.push({
      symbol: sym.symbol,
      code: sym.code,
      name: fields[1] ?? '',
      market: sym.market,
      kind: sym.kind,
      price,
      prevClose: num(fields[4]),
      open: num(fields[5]),
      high: num(fields[33]),
      low: num(fields[34]),
      change: num(fields[31]),
      pct: num(fields[32]),
      amplitude: num(fields[43]),
      volume: num(fields[36]),
      volumeUnit: isHK ? '股' : '手',
      amount: num(fields[37]) !== null ? num(fields[37]) * 10000 : null,
      turnover: num(fields[38]),
      pe: num(fields[39]),
      pb: num(fields[46]),
      volumeRatio: null,
      marketCap: num(fields[45]) !== null ? num(fields[45]) * 100000000 : null,
      floatCap: num(fields[44]) !== null ? num(fields[44]) * 100000000 : null,
      mainNetInflow: null,
      pct60d: null,
      pctYtd: null,
      industry: null,
      source: 'tencent',
      suspended: price === null || price === 0,
    })
  }
  return out
}

/** 新浪行情兜底（仅 A 股） */
async function sinaQuotes(symbols) {
  const ids = symbols
    .filter((s) => s.market === 'SH' || s.market === 'SZ')
    .map((s) => tencentId(s))
    .join(',')
  if (!ids) return []
  const text = await getText(`https://hq.sinajs.cn/list=${ids}`, {
    encoding: 'gb18030',
    headers: { Referer: 'https://finance.sina.com.cn/' },
  })
  const out = []
  for (const line of text.split(';')) {
    const m = line.match(/var hq_str_([a-z]{2}\d{6})="([^"]*)"/)
    if (!m) continue
    const f = m[2].split(',')
    if (f.length < 32 || !f[0]) continue
    let sym
    try {
      sym = normalize(`${m[1].slice(0, 2).toUpperCase()}${m[1].slice(2)}`)
    } catch {
      continue
    }
    const price = num(f[3])
    const prevClose = num(f[2])
    const change = price !== null && prevClose ? price - prevClose : null
    out.push({
      symbol: sym.symbol,
      code: sym.code,
      name: f[0],
      market: sym.market,
      kind: sym.kind,
      price,
      prevClose,
      open: num(f[1]),
      high: num(f[4]),
      low: num(f[5]),
      change: round(change, 3),
      pct: price && prevClose ? round(((price - prevClose) / prevClose) * 100, 2) : null,
      amplitude: null,
      volume: num(f[8]) !== null ? num(f[8]) / 100 : null,
      volumeUnit: '手',
      amount: num(f[9]),
      turnover: null,
      pe: null,
      pb: null,
      volumeRatio: null,
      marketCap: null,
      floatCap: null,
      mainNetInflow: null,
      pct60d: null,
      pctYtd: null,
      industry: null,
      source: 'sina',
      suspended: !price,
    })
  }
  return out
}

/**
 * 批量实时行情，带缓存与三级降级。
 * @param {string[]} inputs
 */
export async function quotes(inputs) {
  const symbols = inputs.map((i) => normalize(i))
  const key = `q:${symbols.map((s) => s.symbol).sort().join(',')}`
  return cache.wrap(key, async () => {
    const missing = new Set(symbols.map((s) => s.symbol))
    const result = new Map()

    for (const loader of [ulistQuotes, tencentQuotes, sinaQuotes]) {
      if (missing.size === 0) break
      const pending = symbols.filter((s) => missing.has(s.symbol))
      if (pending.length === 0) break
      try {
        const rows = await loader(pending)
        for (const row of rows) {
          if (!result.has(row.symbol)) {
            result.set(row.symbol, row)
            missing.delete(row.symbol)
          }
        }
      } catch {
        /* 换下一个数据源 */
      }
    }
    return symbols.map((s) => result.get(s.symbol)).filter(Boolean)
  })
}

export async function quote(input) {
  const [row] = await quotes([input])
  return row ?? null
}

const SINGLE_FIELDS =
  'f43,f44,f45,f46,f47,f48,f50,f57,f58,f59,f60,f62,f116,f117,f162,f167,f168,f169,f170'

async function quoteOne(sym) {
  const url = `https://push2.eastmoney.com/api/qt/stock/get?secid=${sym.secid}&fltt=2&invt=2&fields=${SINGLE_FIELDS}&ut=fa5fd1943c7b386f172d6893dbfba10b`
  const json = await getJson(url, { headers: { Referer: 'https://quote.eastmoney.com/' }, timeoutMs: 6000 })
  const d = json?.data
  if (!d) return null
  const scale = 10 ** (num(d.f59) ?? 2)
  const div = (v) => {
    const n = num(v)
    return n === null ? null : n / scale
  }
  return {
    symbol: sym.symbol,
    code: sym.code,
    name: d.f58 ?? '',
    market: sym.market,
    kind: sym.kind,
    price: div(d.f43),
    prevClose: div(d.f60),
    open: div(d.f46),
    high: div(d.f44),
    low: div(d.f45),
    change: div(d.f169),
    pct: num(d.f170) === null ? null : num(d.f170) / 100,
    amplitude: null,
    volume: num(d.f47),
    volumeUnit: sym.market === 'HK' ? '股' : '手',
    amount: num(d.f48),
    turnover: num(d.f168) === null ? null : num(d.f168) / 100,
    pe: num(d.f162) === null ? null : num(d.f162) / 100,
    pb: num(d.f167) === null ? null : num(d.f167) / 100,
    volumeRatio: num(d.f50) === null ? null : num(d.f50) / 100,
    marketCap: num(d.f116),
    floatCap: num(d.f117),
    mainNetInflow: num(d.f62),
    pct60d: null,
    pctYtd: null,
    industry: null,
    source: 'eastmoney',
    suspended: div(d.f43) === null || div(d.f43) === 0,
  }
}

/** 逐只查询（列表接口不可用时的富字段兜底） */
export async function quotesBySymbol(inputs) {
  const symbols = inputs.map((i) => normalize(i)).filter((s) => s.secid)
  const out = []
  for (let i = 0; i < symbols.length; i += 6) {
    const batch = symbols.slice(i, i + 6)
    const settled = await Promise.allSettled(batch.map((sym) => quoteOne(sym)))
    for (const item of settled) {
      if (item.status === 'fulfilled' && item.value) out.push(item.value)
    }
  }
  return out
}

/* ------------------------------------------------------------------ K 线 */

/**
 * 历史 K 线
 * @param {string} input
 * @param {{days?:number, period?:'day'|'week'|'month', adjust?:0|1|2}} options
 */
export async function klines(input, options = {}) {
  const sym = normalize(input)
  if (sym.market === 'OF') return fundKlines(sym, options)
  const { days = 120, period = 'day', adjust = 1 } = options
  const klt = period === 'week' ? 102 : period === 'month' ? 103 : 101
  const key = `k:${sym.secid}:${klt}:${adjust}:${days}`
  return klineCache.wrap(key, async () => {
    const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${sym.secid}&klt=${klt}&fqt=${adjust}&lmt=${days}&end=20500101&fields1=f1,f2,f3,f4,f5,f6&fields2=${KLINE_FIELDS2}`
    const json = await getJson(url, { headers: { Referer: 'https://quote.eastmoney.com/' } })
    const list = json?.data?.klines
    if (!Array.isArray(list)) return []
    return list.map((line) => {
      const [date, open, close, high, low, volume, amount, amplitude, pct, change, turnover] =
        String(line).split(',')
      return {
        date,
        open: num(open),
        close: num(close),
        high: num(high),
        low: num(low),
        volume: num(volume),
        amount: num(amount),
        amplitude: num(amplitude),
        pct: num(pct),
        change: num(change),
        turnover: num(turnover),
      }
    })
  })
}

/* --------------------------------------------------------------- 场外基金 */

async function fundProfile(code) {
  return klineCache.wrap(`fund-profile:${code}`, async () => {
    const text = await getText(`https://fund.eastmoney.com/pingzhongdata/${code}.js`, {
      headers: { Referer: 'https://fund.eastmoney.com/' },
      timeoutMs: 12000,
    })
    const pick = (name) => {
      const m = text.match(new RegExp(`var\\s+${name}\\s*=\\s*(\\[[^\\]]*\\]|"[^"]*"|[^;]+);`))
      return m ? m[1] : null
    }
    const nameMatch = text.match(/var\s+fS_name\s*=\s*"([^"]*)"/)
    const codeMatch = text.match(/var\s+fS_code\s*=\s*"([^"]*)"/)
    const typeMatch = text.match(/var\s+fS_type\s*=\s*"([^"]*)"/)
    const trendRaw = pick('Data_netWorthTrend')
    let trend = []
    if (trendRaw) {
      try {
        const parsed = JSON.parse(trendRaw)
        trend = parsed
          .map((p) => ({
            date: new Date(p.x).toISOString().slice(0, 10),
            close: num(p.y),
            pct: num(p.equityReturn),
          }))
          .filter((p) => p.close !== null)
      } catch {
        trend = []
      }
    }
    return {
      name: nameMatch ? nameMatch[1] : code,
      code: codeMatch ? codeMatch[1] : code,
      type: typeMatch ? typeMatch[1] : null,
      trend,
    }
  }, 600000)
}

async function fundKlines(sym, options) {
  const { days = 120 } = options
  const profile = await fundProfile(sym.code)
  return profile.trend.slice(-days).map((p) => ({
    date: p.date,
    open: p.close,
    close: p.close,
    high: p.close,
    low: p.close,
    volume: null,
    amount: null,
    amplitude: null,
    pct: p.pct,
    change: null,
    turnover: null,
  }))
}

export async function fundDetail(input) {
  const sym = normalize(input)
  const code = sym.market === 'OF' ? sym.code : sym.code
  const profile = await fundProfile(code)
  const trend = profile.trend
  const last = trend[trend.length - 1]
  const prev = trend[trend.length - 2]
  const change = last && prev ? last.close - prev.close : null
  return {
    symbol: `${code}.OF`,
    code,
    name: profile.name,
    market: 'OF',
    kind: 'fund',
    type: profile.type,
    price: last?.close ?? null,
    prevClose: prev?.close ?? null,
    change: change === null ? null : round(change, 4),
    pct: last?.pct ?? null,
    date: last?.date ?? null,
    history: trend.slice(-120),
    source: 'eastmoney-fund',
    suspended: false,
    volume: null,
    amount: null,
    turnover: null,
    pe: null,
    pb: null,
    volumeRatio: null,
    marketCap: null,
    floatCap: null,
    mainNetInflow: null,
    pct60d: null,
    pctYtd: null,
    industry: null,
    volumeUnit: '份',
  }
}

/* ------------------------------------------------------------------ 选股 */

/**
 * 全市场列表筛选
 * @param {{universe?:keyof typeof UNIVERSE|string, sort?:string, order?:'desc'|'asc', page?:number, pageSize?:number, minAmount?:number, maxPe?:number, minPe?:number, minCap?:number, maxCap?:number, minTurnover?:number, maxTurnover?:number, minPct?:number, maxPct?:number}} query
 */
export async function screen(query = {}) {
  const {
    universe = 'a',
    sort = 'f3',
    order = 'desc',
    page = 1,
    pageSize = 100,
  } = query
  const fs = UNIVERSE[universe] ?? universe
  const po = order === 'asc' ? 0 : 1
  const key = `s:${fs}:${sort}:${po}:${page}:${pageSize}`
  return listCache.wrap(key, async () => {
    const url = `https://push2.eastmoney.com/api/qt/clist/get?pn=${page}&pz=${pageSize}&po=${po}&np=1&fltt=2&invt=2&fid=${sort}&fs=${encodeURIComponent(
      fs,
    )}&fields=${LIST_FIELDS}&ut=bd1d9ddb04089700cf9c27f6f7426281`
    const json = await getJson(url, { headers: { Referer: 'https://quote.eastmoney.com/' } })
    const data = json?.data
    if (!data) return { total: 0, rows: [] }
    const diff = Array.isArray(data.diff) ? data.diff : Object.values(data.diff ?? {})
    const rows = diff.map((row) => {
      const sym = symbolFromRow(row)
      return {
        code: String(row.f12 ?? ''),
        name: row.f14 ?? '',
        market: sym?.market ?? 'SH',
        symbol: sym?.symbol ?? String(row.f12 ?? ''),
        price: num(row.f2),
        pct: num(row.f3),
        volume: num(row.f5),
        amount: num(row.f6),
        amplitude: num(row.f7),
        turnover: num(row.f8),
        pe: num(row.f9),
        volumeRatio: num(row.f10),
        high: num(row.f15),
        low: num(row.f16),
        open: num(row.f17),
        prevClose: num(row.f18),
        marketCap: num(row.f20),
        floatCap: num(row.f21),
        pb: num(row.f23),
        pct60d: num(row.f24),
        pctYtd: num(row.f25),
        mainNetInflow: num(row.f62),
        industry: row.f100 && row.f100 !== '-' ? String(row.f100) : null,
      }
    })
    return { total: num(data.total) ?? rows.length, rows }
  })
}

/* ------------------------------------------------------------------ 大盘 */

export async function indices() {
  const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?secids=${INDEX_BOARD.join(
    ',',
  )}&fltt=2&invt=2&fields=f1,f2,f3,f4,f6,f12,f13,f14&ut=fa5fd1943c7b386f172d6893dbfba10b`
  return cache.wrap('indices', async () => {
    const json = await getJson(url, { headers: { Referer: 'https://quote.eastmoney.com/' } })
    const diff = json?.data?.diff
    if (!diff) return []
    const rows = Array.isArray(diff) ? diff : Object.values(diff)
    return rows.map((row) => ({
      code: String(row.f12 ?? ''),
      name: row.f14 ?? '',
      price: num(row.f2),
      pct: num(row.f3),
      change: num(row.f4),
      amount: num(row.f6),
      secid: secidOf(String(row.f12 ?? ''), row.f13),
    }))
  }, 8000)
}

export { parseJsonish }
