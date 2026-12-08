/**
 * 标的代码归一化。
 *
 * 支持写法：
 *   600519 / 600519.SH / SH600519 / sh.600519
 *   000001 / 000001.SZ
 *   00700 / 00700.HK / HK00700
 *   510300 (ETF) / 161725 (LOF)
 *   F000001 / OF:000001 (场外基金)
 */

const MARKET_ALIAS = {
  SH: 'SH', SS: 'SH', SSE: 'SH',
  SZ: 'SZ', SZE: 'SZ',
  BJ: 'BJ', BSE: 'BJ',
  HK: 'HK', HKG: 'HK',
  OF: 'OF', OTC: 'OF', FD: 'OF', F: 'OF', FUND: 'OF',
}

/** 东财 secid 的市场号 */
const SECID_MARKET = { SH: '1', SZ: '0', BJ: '0', HK: '116' }

export const MARKET_LABEL = {
  SH: '沪市', SZ: '深市', BJ: '北交所', HK: '港股', OF: '场外基金',
}

function inferAShareMarket(code) {
  const head = code[0]
  if (head === '6' || head === '9' || head === '5') return 'SH'
  if (head === '0' || head === '2' || head === '3' || head === '1') return 'SZ'
  if (head === '4' || head === '8') return 'BJ'
  return 'SH'
}

function inferKind(market, code) {
  if (market === 'OF') return 'fund'
  if (market === 'HK') return 'stock'
  if (/^(5|1[5-6])/.test(code) && code.length === 6) return 'etf'
  return 'stock'
}

/**
 * @param {string} input
 * @returns {{input:string,code:string,market:string,kind:string,secid:string,symbol:string}}
 */
export function normalize(input) {
  if (input && typeof input === 'object' && input.code) input = input.code
  let raw = String(input ?? '').trim().toUpperCase().replace(/\s+/g, '')
  if (!raw) throw new Error('标的代码不能为空')

  let market = null
  let code = null
  let m

  if ((m = raw.match(/^(SH|SS|SZ|BJ|HK|OF|OTC|FD|F|FUND)[.:_-]([0-9A-Z]+)$/))) {
    market = MARKET_ALIAS[m[1]]
    code = m[2]
  } else if ((m = raw.match(/^([0-9A-Z]+)[.:_-](SH|SS|SZ|BJ|HK|OF|OTC|FD|F|FUND)$/))) {
    code = m[1]
    market = MARKET_ALIAS[m[2]]
  } else if ((m = raw.match(/^(SH|SS|SZ|BJ|HK|OF|OTC|FD|F|FUND)([0-9]{5,6})$/))) {
    market = MARKET_ALIAS[m[1]]
    code = m[2]
  } else if (/^[0-9A-Z]+$/.test(raw)) {
    code = raw
  } else {
    throw new Error(`无法识别的标的代码：${input}`)
  }

  code = code.replace(/^0+(?=\d{6}$)/, '') // 去掉误加的 0 前缀（保留港股的 5 位）
  if (!/^\d{5,6}$/.test(code)) throw new Error(`代码格式不正确：${input}`)

  if (!market) {
    if (code.length === 5) market = 'HK'
    else if (/^(0[0-9]{5})$/.test(code) && /^0[0-9]/.test(code)) {
      // 6 位的 0 开头：可能是深市股票，也可能是场外基金，默认按股票处理，由数据层兜底
      market = inferAShareMarket(code)
    } else market = inferAShareMarket(code)
  }

  if (market === 'HK') code = code.padStart(5, '0')

  const kind = inferKind(market, code)
  const secid = market === 'OF' ? '' : `${SECID_MARKET[market]}.${code}`

  return {
    input: String(input),
    code,
    market,
    kind,
    secid,
    symbol: market === 'OF' ? `${code}.OF` : `${code}.${market}`,
  }
}

/** 东财/腾讯行情里的市场号 + 代码 → secid */
export function secidOf(code, marketNumber) {
  const m = Number(marketNumber)
  if (m === 1) return `1.${code}`
  if (m === 0) return `0.${code}`
  if (m === 116 || m === 128) return `116.${code}`
  if (m === 100) return `100.${code}`
  return `1.${code}`
}

/** 腾讯行情前缀：sh / sz / hk / bj */
export function tencentId(sym) {
  const s = typeof sym === 'string' ? normalize(sym) : sym
  if (s.market === 'HK') return `hk${s.code}`
  if (s.market === 'BJ') return `bj${s.code}`
  return `${s.market.toLowerCase()}${s.code}`
}

export function describe(sym) {
  return `${sym.code} ${MARKET_LABEL[sym.market] ?? sym.market}`
}
