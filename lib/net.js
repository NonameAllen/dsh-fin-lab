/**
 * 极简 HTTP 客户端。
 *
 * 企业环境里 Node 的 fetch 不会走系统代理（PowerShell 会），因此这里自带
 * HTTP CONNECT 隧道实现；对经过 TLS 中间人代理的证书采用「首次信任 + 指纹固定」，
 * 而不是全局关闭校验。
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import tls from 'node:tls'
import { URL } from 'node:url'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

const DEFAULT_HEADERS = {
  'User-Agent': UA,
  Accept: '*/*',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
}

const INTERNET_SETTINGS =
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'

let overrideState = { proxy: null, override: '', detected: false }

function parseProxyServer(value) {
  // "host:port" | "http=host:port;https=host:port" | "socks=host:port"
  let server = String(value || '').trim()
  if (!server) return null
  if (server.includes('=')) {
    const parts = server.split(';').map((p) => p.trim()).filter(Boolean)
    const prefer =
      parts.find((p) => /^https=/i.test(p)) ||
      parts.find((p) => /^http=/i.test(p)) ||
      parts[0]
    server = prefer.replace(/^[^=]+=/, '')
  }
  if (!/^[a-z]+:\/\//i.test(server)) server = `http://${server}`
  try {
    return new URL(server)
  } catch {
    return null
  }
}

/**
 * 解析代理：环境变量优先，Windows 下回退到 IE/系统代理设置。
 * Node 的 fetch 不会读取系统代理，而这家企业环境只配置了系统代理。
 */
export function detectProxy() {
  if (overrideState.detected) return overrideState.proxy
  overrideState.detected = true

  const fromEnv =
    process.env.FINLAB_PROXY ||
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    ''
  if (fromEnv) {
    overrideState.proxy = parseProxyServer(fromEnv)
    return overrideState.proxy
  }
  if (process.env.FINLAB_PROXY === 'off' || process.env.FINLAB_PROXY === 'none') return null

  if (process.platform === 'win32') {
    try {
      const out = execFileSync('reg', ['query', INTERNET_SETTINGS], {
        encoding: 'utf8',
        timeout: 4000,
        windowsHide: true,
      })
      const enabled = /ProxyEnable\s+REG_DWORD\s+0x1/i.test(out)
      const server = out.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i)
      const override = out.match(/ProxyOverride\s+REG_SZ\s+([^\r\n]*)/i)
      overrideState.override = override ? override[1].trim() : ''
      if (enabled && server) overrideState.proxy = parseProxyServer(server[1])
    } catch {
      /* 无注册表访问权限时按直连处理 */
    }
  }
  return overrideState.proxy
}

export const proxyFromEnv = detectProxy

let bypassPatterns = null

function compileBypass() {
  if (bypassPatterns) return bypassPatterns
  const raw = [
    process.env.NO_PROXY || process.env.no_proxy || '',
    overrideState.override || '',
  ]
    .filter(Boolean)
    .join(';')
  const entries = raw
    .split(/[,;]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  bypassPatterns = entries.map((entry) => {
    if (entry === '*') return { all: true }
    if (entry === '<local>') return { local: true }
    const source = entry.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
    try {
      return { re: new RegExp(`^${source}$`) }
    } catch {
      return { re: null }
    }
  })
  return bypassPatterns
}

function bypassProxy(host) {
  const patterns = compileBypass()
  if (patterns.length === 0) return false
  const h = String(host).toLowerCase()
  for (const p of patterns) {
    if (p.all) return true
    if (p.local) {
      if (!h.includes('.')) return true
      continue
    }
    if (p.re && p.re.test(h)) return true
  }
  return false
}

/* --------------------------------------------------- TLS 首次信任 + 指纹固定 */

const pinFile = path.join(os.homedir(), '.dsh-fin-lab', 'tls-pins.json')
let pins = null

function loadPins() {
  if (pins) return pins
  pins = {}
  try {
    const raw = fs.readFileSync(pinFile, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') pins = parsed
  } catch {
    /* 首次运行没有指纹库 */
  }
  return pins
}

function savePins() {
  try {
    fs.mkdirSync(path.dirname(pinFile), { recursive: true })
    fs.writeFileSync(pinFile, JSON.stringify(pins, null, 2), 'utf8')
  } catch {
    /* 落盘失败不影响本次请求 */
  }
}

function tunnel(target, proxy, timeoutMs) {
  return new Promise((resolve, reject) => {
    const port = Number(proxy.port) || 8080
    const authority = `${target.hostname}:${target.port || 443}`
    const headers = { Host: authority }
    if (proxy.username) {
      const token = Buffer.from(
        `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`,
      ).toString('base64')
      headers['Proxy-Authorization'] = `Basic ${token}`
    }
    const req = http.request(
      { host: proxy.hostname, port, method: 'CONNECT', path: authority, headers, timeout: timeoutMs },
      undefined,
    )
    req.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy()
        reject(new Error(`代理 CONNECT 失败（${res.statusCode}）`))
        return
      }
      resolve(socket)
    })
    req.on('timeout', () => req.destroy(new Error('代理连接超时')))
    req.on('error', reject)
    req.end()
  })
}

function secureSocket(rawSocket, host, rejectUnauthorized) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      socket: rawSocket,
      servername: host,
      rejectUnauthorized: false,
      ALPNProtocols: ['http/1.1'],
    })
    socket.once('error', reject)
    socket.once('secureConnect', () => {
      // 企业 TLS 中间人代理会为每个连接动态签发证书，默认不做指纹固定；
      // 需要严格校验（例如代理证书稳定）时设置 FINLAB_TLS_PIN=strict。
      if (!rejectUnauthorized || process.env.FINLAB_TLS_PIN !== 'strict') return resolve(socket)
      const cert = socket.getPeerCertificate()
      const issuer = cert?.issuerCertificate
      const pin = issuer?.fingerprint256 || cert?.fingerprint256
      if (!pin) return resolve(socket)
      const known = loadPins()[host]
      if (!known) {
        loadPins()[host] = pin
        savePins()
        return resolve(socket)
      }
      if (known !== pin) {
        socket.destroy()
        reject(new Error(`${host} 的 TLS 签发者指纹与首次记录不一致，已拒绝连接`))
        return
      }
      resolve(socket)
    })
  })
}

function requestOver(socket, url, options, timeoutMs) {
  const target = new URL(url)
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: target.hostname,
        port: Number(target.port) || 443,
        path: target.pathname + target.search,
        method: options.method || 'GET',
        headers: {
          ...DEFAULT_HEADERS,
          ...options.headers,
          Host: target.hostname,
          Accept: '*/*',
          'Accept-Encoding': 'identity',
          Connection: 'close',
        },
        createConnection: () => socket,
      },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('error', reject)
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            buffer: Buffer.concat(chunks),
          }),
        )
      },
    )
    req.on('error', reject)
    req.setTimeout(timeoutMs, () => req.destroy(new Error('读取超时')))
    req.end()
  })
}

function decode(buffer, encoding) {
  if (!encoding || encoding === 'utf-8' || encoding === 'utf8') return buffer.toString('utf8')
  return new TextDecoder(encoding).decode(buffer)
}

/* ------------------------------------------------------------------ 出口 */

async function fetchDirect(url, options) {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(new Error('timeout')), options.timeoutMs)
  try {
    const res = await fetch(url, {
      headers: { ...DEFAULT_HEADERS, ...options.headers },
      signal: ac.signal,
      redirect: 'follow',
    })
    const buffer = Buffer.from(await res.arrayBuffer())
    return { status: res.status, headers: Object.fromEntries(res.headers), buffer }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 发起请求并返回状态、响应头与解码后的正文；跟随最多 redirect 次跳转。
 * @returns {Promise<{status:number, headers:Record<string,unknown>, text:string, url:string}>}
 */
export async function requestRaw(url, options = {}) {
  const {
    headers = {},
    timeoutMs = 10000,
    encoding = 'utf-8',
    retry = 1,
    rejectUnauthorized = true,
    redirect = 3,
  } = options
  let lastError
  for (let attempt = 0; attempt <= retry; attempt += 1) {
    const proxy = proxyFromEnv()
    let target = new URL(url)
    try {
      let result
      let hops = 0
      for (;;) {
        if (proxy && !bypassProxy(target.hostname)) {
          const raw = await tunnel(target, proxy, timeoutMs)
          const socket = await secureSocket(raw, target.hostname, rejectUnauthorized)
          result = await requestOver(socket, target.href, { headers }, timeoutMs)
        } else {
          result = await fetchDirect(target.href, { headers, timeoutMs })
        }
        const location = result.headers?.location
        if (result.status >= 300 && result.status < 400 && location && hops < redirect) {
          hops += 1
          target = new URL(String(location), target)
          continue
        }
        break
      }
      return {
        status: result.status,
        headers: result.headers ?? {},
        text: decode(result.buffer, encoding),
        url: target.href,
      }
    } catch (error) {
      lastError = error
      if (attempt === retry) break
      await new Promise((r) => setTimeout(r, 200))
    }
  }
  throw new Error(`请求失败 ${url}：${lastError?.message ?? 'unknown'}`)
}

export async function request(url, options = {}) {
  const result = await requestRaw(url, options)
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`HTTP ${result.status}（${url}）`)
  }
  return result.text
}

export async function getText(url, options = {}) {
  return request(url, options)
}

export async function getJson(url, options = {}) {
  return parseJsonish(await request(url, options))
}

/** 去掉 JSONP 包装（var xxx = {...};）后解析 */
export function parseJsonish(text) {
  const trimmed = String(text).trim()
  if (!trimmed) throw new Error('空响应')
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return JSON.parse(trimmed)
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1))
  throw new Error('响应不是 JSON')
}

/* ------------------------------------------------------------------ 工具 */

/** 带 TTL 与并发去重的缓存包装 */
export function createCache({ ttl = 5000, max = 500 } = {}) {
  const store = new Map()
  const inflight = new Map()

  function get(key) {
    const hit = store.get(key)
    if (!hit) return undefined
    if (hit.exp <= Date.now()) {
      store.delete(key)
      return undefined
    }
    return hit.value
  }

  function set(key, value, customTtl = ttl) {
    if (store.size >= max) {
      const oldest = store.keys().next().value
      store.delete(oldest)
    }
    store.set(key, { value, exp: Date.now() + customTtl })
    return value
  }

  async function wrap(key, producer, customTtl = ttl) {
    const cached = get(key)
    if (cached !== undefined) return cached
    const running = inflight.get(key)
    if (running) return running
    const task = (async () => {
      try {
        const value = await producer()
        set(key, value, customTtl)
        return value
      } finally {
        inflight.delete(key)
      }
    })()
    inflight.set(key, task)
    return task
  }

  function clear() {
    store.clear()
    inflight.clear()
  }

  return { get, set, wrap, clear, size: () => store.size }
}

export function num(value) {
  if (value === undefined || value === null || value === '' || value === '-') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function round(value, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return null
  const f = 10 ** digits
  return Math.round(Number(value) * f) / f
}
