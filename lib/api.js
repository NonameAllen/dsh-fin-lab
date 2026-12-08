/** 面板使用的 HTTP 接口，挂在 /fin-lab/api 前缀下。 */
import { listBrokers } from './broker.js'
import * as market from './market.js'
import { newsFor } from './news.js'
import { analyze, marketRegime, screenCandidates, PRESETS } from './quant.js'
import * as portfolio from './portfolio.js'
import { dataDir } from './store.js'
import * as watchlist from './watchlist.js'

function send(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text.trim()) return {}
  return JSON.parse(text)
}

function mapQuote(q) {
  return {
    symbol: q.symbol,
    code: q.code,
    name: q.name,
    market: q.market,
    price: q.price,
    pct: q.pct,
    change: q.change,
    amount: q.amount,
    turnover: q.turnover,
    pe: q.pe,
    pb: q.pb,
    marketCap: q.marketCap,
    mainNetInflow: q.mainNetInflow,
    source: q.source,
    suspended: q.suspended,
  }
}

/**
 * 创建 HTTP handler。
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>}
 */
export function createApiHandler() {
  return async function handler(req, res, peer) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const route = url.pathname.replace(/^\/fin-lab\/api/, '') || '/'
    const params = url.searchParams
    const sensitive = ['/portfolio', '/order', '/portfolio/reset', '/watchlist']
    if (sensitive.includes(route) && peer?.principal && peer.principal.kind !== 'owner') {
      return send(res, 403, { error: '该接口仅限本机所有者使用' })
    }
    try {
      if (req.method === 'GET' && (route === '/' || route === '/status')) {
        return send(res, 200, {
          ok: true,
          dataDir: dataDir(),
          health: market.healthSnapshot(),
          brokers: listBrokers(),
          presets: Object.entries(PRESETS).map(([id, v]) => ({ id, ...v })),
          now: new Date().toISOString(),
        })
      }
      if (req.method === 'GET' && route === '/indices') {
        return send(res, 200, { data: await marketRegime() })
      }
      if (req.method === 'GET' && route === '/quotes') {
        const codes = (params.get('codes') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
        if (codes.length === 0) return send(res, 400, { error: '缺少 codes 参数' })
        const rows = await market.quotes(codes)
        return send(res, 200, { data: rows.map(mapQuote) })
      }
      if (req.method === 'GET' && route === '/history') {
        const code = params.get('code')
        if (!code) return send(res, 400, { error: '缺少 code 参数' })
        const days = Number(params.get('days') ?? 120)
        const rows = await market.klines(code, { days })
        return send(res, 200, { data: rows })
      }
      if (req.method === 'GET' && route === '/screen') {
        const data = await screenCandidates({
          preset: params.get('preset') ?? 'momentum',
          universe: params.get('universe') ?? undefined,
          top: Number(params.get('top') ?? 30),
          pageSize: Number(params.get('pageSize') ?? 200),
        })
        return send(res, 200, { data })
      }
      if (req.method === 'GET' && route === '/analyze') {
        const code = params.get('code')
        if (!code) return send(res, 400, { error: '缺少 code 参数' })
        const result = await analyze(code)
        return send(res, 200, {
          data: {
            quote: mapQuote(result.quote),
            snapshot: result.snapshot,
            score: result.score,
            signal: result.signal,
            benchmark: result.benchmark,
            news: result.news,
            klines: result.klines,
          },
        })
      }
      if (req.method === 'GET' && route === '/news') {
        const code = params.get('code')
        if (!code) return send(res, 400, { error: '缺少 code 参数' })
        const [quote] = await market.quotes([code])
        return send(res, 200, { data: await newsFor(code, { name: quote?.name, limit: 10 }) })
      }
      if (req.method === 'GET' && route === '/search') {
        const keyword = params.get('q') ?? ''
        if (!keyword) return send(res, 200, { data: [] })
        return send(res, 200, { data: await market.search(keyword, 12) })
      }
      if (req.method === 'GET' && route === '/portfolio') {
        return send(res, 200, { data: await portfolio.snapshot() })
      }
      if (req.method === 'POST' && route === '/order') {
        const body = await readBody(req)
        const record = await portfolio.placeOrder(body)
        return send(res, 200, { data: record })
      }
      if (req.method === 'POST' && route === '/portfolio/reset') {
        const body = await readBody(req)
        const state = await portfolio.reset(Number(body.cash) || 100000)
        return send(res, 200, { data: { cash: state.cash, initialCash: state.initialCash } })
      }
      if (req.method === 'GET' && route === '/watchlist') {
        return send(res, 200, { data: (await watchlist.listWithQuotes()).map(mapQuote) })
      }
      if (req.method === 'POST' && route === '/watchlist') {
        const body = await readBody(req)
        const action = body.action === 'remove' ? 'remove' : 'add'
        const codes = body.codes ?? body.code
        const result = action === 'remove' ? await watchlist.remove(codes) : await watchlist.add(codes)
        return send(res, 200, { data: result })
      }
      return send(res, 404, { error: `未知接口 ${route}` })
    } catch (error) {
      return send(res, 500, { error: error?.message ?? '未知错误' })
    }
  }
}
