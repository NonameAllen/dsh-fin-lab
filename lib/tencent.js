/** 腾讯行情数据源：批量报价、K 线（前复权）。作为东财失败时的主力备份。 */
import { getText, num, round } from './net.js'
import { normalize, tencentId } from './symbols.js'

function parseRecord(prefix, payload, sym) {
  const f = payload.split('~')
  if (f.length < 46) return null
  const isHK = prefix.startsWith('hk')
  const price = num(f[3])
  const prevClose = num(f[4])
  const amountWan = num(f[37])
  return {
    symbol: sym.symbol,
    code: sym.code,
    name: f[1] ?? '',
    market: sym.market,
    kind: sym.kind,
    price,
    prevClose,
    open: num(f[5]),
    high: num(f[33]),
    low: num(f[34]),
    change: num(f[31]),
    pct: num(f[32]),
    amplitude: num(f[43]),
    volume: num(f[36]) ?? num(f[6]),
    volumeUnit: isHK ? '股' : '手',
    amount: amountWan === null ? null : round(isHK ? amountWan : amountWan * 10000, 0),
    turnover: num(f[38]),
    pe: num(f[39]) || null,
    pb: num(f[46]) || null,
    volumeRatio: num(f[49]),
    marketCap: num(f[45]) === null ? null : round(num(f[45]) * 1e8, 0),
    floatCap: num(f[44]) === null ? null : round(num(f[44]) * 1e8, 0),
    mainNetInflow: null,
    pct60d: null,
    pctYtd: null,
    industry: null,
    source: 'tencent',
    suspended: !price,
  }
}

export async function quotes(inputs) {
  const symbols = inputs.map((i) => normalize(i))
  const ids = symbols.map((s) => tencentId(s)).join(',')
  const text = await getText(`https://qt.gtimg.cn/q=${ids}`, {
    encoding: 'gb18030',
    timeoutMs: 8000,
  })
  const byId = new Map()
  for (const chunk of text.split(';')) {
    const m = chunk.match(/v_([a-z]{2}\d{5,6})="([^"]*)"/)
    if (!m) continue
    const prefix = m[1]
    const code = String(prefix.match(/\d+/)?.[0] ?? '')
    const market = prefix.startsWith('hk') ? 'HK' : prefix.startsWith('bj') ? 'BJ' : prefix.slice(0, 2).toUpperCase()
    let sym
    try {
      sym = normalize(`${code}.${market}`)
    } catch {
      continue
    }
    const record = parseRecord(prefix, m[2], sym)
    if (record) byId.set(`${sym.code}.${sym.market}`, record)
  }
  return symbols.map((s) => byId.get(`${s.code}.${s.market}`)).filter(Boolean)
}

/**
 * 腾讯前复权 K 线。
 * @param {string} input
 * @param {{days?:number, period?:'day'|'week'|'month'}} options
 */
export async function klines(input, options = {}) {
  const sym = normalize(input)
  const { days = 120, period = 'day' } = options
  const id = tencentId(sym)
  const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${id},${period},,,${days},qfq`
  const json = JSON.parse(await getText(url, { timeoutMs: 9000 }))
  if (Number(json?.code) !== 0) throw new Error(json?.msg || '腾讯K线返回异常')
  const payload = json?.data?.[id]
  if (!payload) return []
  const rows = payload[`qfq${period}`] || payload[period] || []
  return rows.map((row) => ({
    date: String(row[0]),
    open: num(row[1]),
    close: num(row[2]),
    high: num(row[3]),
    low: num(row[4]),
    volume: num(row[5]),
    amount: null,
    amplitude: null,
    pct: null,
    change: null,
    turnover: null,
  }))
}
