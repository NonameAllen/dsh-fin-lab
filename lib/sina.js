/** 新浪行情数据源：批量报价与全市场列表（东财列表失败时使用）。 */
import { getJson, getText, num, round } from './net.js'
import { normalize, tencentId } from './symbols.js'

export async function quotes(inputs) {
  const symbols = inputs.map((i) => normalize(i)).filter((s) => s.market === 'SH' || s.market === 'SZ')
  if (symbols.length === 0) return []
  const ids = symbols.map((s) => tencentId(s)).join(',')
  const text = await getText(`https://hq.sinajs.cn/list=${ids}`, {
    encoding: 'gb18030',
    timeoutMs: 8000,
    headers: { Referer: 'https://finance.sina.com.cn/' },
  })
  const out = []
  for (const chunk of text.split(';')) {
    const m = chunk.match(/var hq_str_([a-z]{2}\d{6})="([^"]*)"/)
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
    const change = price !== null && prevClose !== null ? price - prevClose : null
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
      change: change === null ? null : round(change, 3),
      pct: price && prevClose ? round(((price - prevClose) / prevClose) * 100, 2) : null,
      amplitude: null,
      volume: num(f[8]) === null ? null : round(num(f[8]) / 100, 0),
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

const SINA_NODE = {
  a: 'hs_a',
  sh: 'sh_a',
  sz: 'sz_a',
  cyb: 'cyb',
  kcb: 'kcb',
  bj: 'bj_a',
  etf: 'etf_hq_fund',
  hk: 'hk',
}

const SINA_SORT = {
  f3: 'changepercent',
  f8: 'turnoverratio',
  f6: 'amount',
  f20: 'mktcap',
  f21: 'nmc',
  f9: 'per',
  f23: 'pb',
  f2: 'trade',
}

/**
 * 新浪全市场列表，字段口径对齐东财 clist。
 * @param {{universe?:string, sort?:string, order?:'desc'|'asc', page?:number, pageSize?:number}} query
 */
export async function screen(query = {}) {
  const { universe = 'a', sort = 'f3', order = 'desc', page = 1, pageSize = 100 } = query
  const node = SINA_NODE[universe] ?? universe
  const sortKey = SINA_SORT[sort] ?? 'changepercent'
  const asc = order === 'asc' ? 1 : 0
  const per = 100
  const pages = Math.min(5, Math.max(1, Math.ceil(pageSize / per)))
  const rows = []
  let lastError = null
  for (let i = 0; i < pages; i += 1) {
    const url = `https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=${
      page + i
    }&num=${per}&sort=${sortKey}&asc=${asc}&node=${node}&symbol=&_s_r_a=page`
    try {
      const raw = await getText(url, {
        timeoutMs: 10000,
        headers: { Referer: 'https://vip.stock.finance.sina.com.cn/mkt/' },
      })
      const parsed = JSON.parse(raw.startsWith('[') ? raw : raw.replace(/^[^[]*/, ''))
      if (!Array.isArray(parsed) || parsed.length === 0) break
      rows.push(...parsed)
      if (parsed.length < per) break
    } catch (error) {
      lastError = error
      break
    }
  }
  if (rows.length === 0) throw lastError ?? new Error('新浪列表无数据')
  return {
    total: rows.length,
    rows: rows.map((row) => ({
      code: String(row.code ?? ''),
      name: row.name ?? '',
      market: String(row.symbol ?? '').startsWith('sh') ? 'SH' : 'SZ',
      symbol: String(row.symbol ?? '').toUpperCase().replace(/^SH/, 'SH').replace(/^SZ/, 'SZ'),
      price: num(row.trade),
      pct: num(row.changepercent),
      volume: num(row.volume) === null ? null : round(num(row.volume) / 100, 0),
      amount: num(row.amount),
      amplitude: null,
      turnover: num(row.turnoverratio),
      pe: num(row.per),
      volumeRatio: null,
      high: num(row.high),
      low: num(row.low),
      open: num(row.open),
      prevClose: num(row.settlement),
      marketCap: num(row.mktcap) === null ? null : round(num(row.mktcap) * 10000, 0),
      floatCap: num(row.nmc) === null ? null : round(num(row.nmc) * 10000, 0),
      pb: num(row.pb),
      pct60d: null,
      pctYtd: null,
      mainNetInflow: null,
      industry: null,
    })),
    source: 'sina',
  }
}

/** 主要指数（新浪代码） */
export async function indices() {
  const ids = 'sh000001,sz399001,sz399006,sh000688,sz399905'
  const text = await getText(`https://hq.sinajs.cn/list=${ids}`, {
    encoding: 'gb18030',
    timeoutMs: 8000,
    headers: { Referer: 'https://finance.sina.com.cn/' },
  })
  const out = []
  for (const chunk of text.split(';')) {
    const m = chunk.match(/var hq_str_([a-z]{2}\d{6})="([^"]*)"/)
    if (!m) continue
    const f = m[2].split(',')
    if (!f[0]) continue
    const price = num(f[3])
    const prevClose = num(f[2])
    out.push({
      code: m[1].slice(2),
      name: f[0],
      price,
      change: price !== null && prevClose !== null ? round(price - prevClose, 2) : null,
      pct: price && prevClose ? round(((price - prevClose) / prevClose) * 100, 2) : null,
      amount: num(f[9]),
      secid: m[1].startsWith('sh') ? `1.${m[1].slice(2)}` : `0.${m[1].slice(2)}`,
    })
  }
  return out
}

export { getJson }
