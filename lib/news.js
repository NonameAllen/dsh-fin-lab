/** 资讯与公告：东财搜索（个股新闻） + 东财公告接口。 */
import { getJson, getText } from './net.js'
import { normalize } from './symbols.js'

const cache = new Map()
const TTL = 10 * 60 * 1000

function cached(key, producer) {
  const hit = cache.get(key)
  if (hit && hit.exp > Date.now()) return hit.value
  const value = producer()
  cache.set(key, { value, exp: Date.now() + TTL })
  return value
}

function stripJsonp(text) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('资讯响应格式异常')
  return JSON.parse(text.slice(start, end + 1))
}

/**
 * 个股新闻（东财站内搜索）。
 * @param {string} keyword 股票名称或代码
 * @param {number} limit
 */
export async function searchNews(keyword, limit = 8) {
  const param = {
    uid: '',
    keyword,
    type: ['cmsArticleWebOld'],
    client: 'web',
    clientType: 'web',
    clientVersion: 'curr',
    param: {
      cmsArticleWebOld: {
        searchScope: 'default',
        sort: 'time',
        pageIndex: 1,
        pageSize: limit,
        preTag: '',
        postTag: '',
      },
    },
  }
  const url = `https://search-api-web.eastmoney.com/search/jsonp?cb=cb&param=${encodeURIComponent(
    JSON.stringify(param),
  )}`
  const text = await getText(url, {
    timeoutMs: 12000,
    headers: { Referer: 'https://so.eastmoney.com/' },
  })
  const json = stripJsonp(text)
  const list = json?.result?.cmsArticleWebOld ?? []
  return list.map((item) => ({
    title: String(item.title ?? '').replace(/<[^>]+>/g, ''),
    digest: String(item.content ?? '').replace(/<[^>]+>/g, '').slice(0, 120),
    date: item.date ?? '',
    url: item.url ?? '',
    kind: 'news',
  }))
}

/** 个股公告（东财公告中心） */
export async function announcements(code, limit = 6) {
  const url = `https://np-anotice-stock.eastmoney.com/api/security/ann?sr=-1&page_size=${limit}&page_index=1&ann_type=A&client_source=web&stock_list=${encodeURIComponent(
    code,
  )}`
  const json = await getJson(url, {
    timeoutMs: 12000,
    headers: { Referer: 'https://data.eastmoney.com/' },
  })
  const list = json?.data?.list ?? []
  return list.map((item) => ({
    title: String(item.title ?? '').replace(/<[^>]+>/g, ''),
    digest: (item.columns ?? []).map((c) => c.column_name).join(' / '),
    date: String(item.display_time ?? '').slice(0, 10),
    url: item.art_code ? `https://data.eastmoney.com/notices/detail/${code}/${item.art_code}.html` : '',
    kind: 'announcement',
  }))
}

/**
 * 一个标的的资讯集合：新闻 + 公告，按时间倒序去重。
 * @param {string} input 代码
 * @param {{limit?:number, name?:string}} options
 */
export async function newsFor(input, options = {}) {
  const sym = normalize(input)
  const limit = options.limit ?? 8
  const key = `news:${sym.symbol}:${limit}`
  return cached(key, async () => {
    const keyword = options.name ? `${options.name}` : sym.code
    const [news, anns] = await Promise.allSettled([searchNews(keyword, limit), announcements(sym.code, 5)])
    const items = [
      ...(news.status === 'fulfilled' ? news.value : []),
      ...(anns.status === 'fulfilled' ? anns.value : []),
    ]
    const seen = new Set()
    const deduped = items
      .filter((item) => {
        if (!item.title || seen.has(item.title)) return false
        seen.add(item.title)
        return true
      })
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))

    // 关键词搜索会带出品牌近似（如「平安银行」搜到「平安」系列 ETF），
    // 因此相关性要求标题包含完整名称或股票代码，而不是只看前两个字。
    const name = String(options.name ?? '')
    const code = sym.code
    const marked = deduped.map((item) => ({
      ...item,
      relevant: Boolean(
        (name.length >= 3 && item.title.includes(name)) || (code && item.title.includes(code)),
      ),
    }))
    const specific = marked.filter((item) => item.relevant)
    const ordered = specific.length >= 2 ? specific : marked
    return ordered.slice(0, limit + 4)
  })
}

/** 供提示词使用的紧凑摘要 */
export function newsDigest(items, limit = 6) {
  return (items ?? [])
    .slice(0, limit)
    .map((n) => `- [${n.date || '-'}] ${n.kind === 'announcement' ? '【公告】' : ''}${n.title}`)
    .join('\n')
}
