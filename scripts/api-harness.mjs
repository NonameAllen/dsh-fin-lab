// 独立跑一遍 HTTP handler：不依赖 DSH 的 webServer，验证路由与业务逻辑
import { Readable } from 'node:stream'
import { createApiHandler } from '../lib/api.js'

const handler = createApiHandler()

function req(url, method = 'GET', body = null) {
  const stream = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : [])
  stream.method = method
  stream.url = url
  stream.headers = { host: '127.0.0.1' }
  return stream
}
function res() {
  const chunks = []
  return {
    statusCode: 0,
    headers: {},
    writeHead(code, headers) { this.statusCode = code; this.headers = headers; return this },
    end(buf) { if (buf) chunks.push(buf.toString()); this.body = chunks.join('') },
  }
}
async function call(url, method = 'GET', body = null) {
  const r = res()
  await handler(req(url, method, body), r, { principal: { kind: 'owner' } })
  let parsed
  try { parsed = JSON.parse(r.body) } catch { parsed = r.body }
  return { status: r.statusCode, body: parsed }
}

const show = (label, v) => console.log(label, JSON.stringify(v).slice(0, 320))
show('status', await call('/fin-lab/api/status'))
show('quotes', await call('/fin-lab/api/quotes?codes=600519,510300'))
show('screen', await call('/fin-lab/api/screen?preset=value&top=3'))
show('analyze', await call('/fin-lab/api/analyze?code=600519'))
show('watch-add', await call('/fin-lab/api/watchlist', 'POST', { action: 'add', codes: ['600519', '510300'] }))
show('watch', await call('/fin-lab/api/watchlist'))
show('buy', await call('/fin-lab/api/order', 'POST', { side: 'buy', code: '510300', shares: 1000 }))
show('portfolio', await call('/fin-lab/api/portfolio'))
show('badroute', await call('/fin-lab/api/nope'))
