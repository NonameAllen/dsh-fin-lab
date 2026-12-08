/**
 * Client 半边：侧边栏「金融实验室」面板。
 * 数据来自 Host 的 /fin-lab/api（Desktop 下经 IPC 桥接）。
 */
window.__ModuleLoader__.load({
  id: '@local/fin-lab',
  factory(require) {
    const React = require('react')
    const { useState, useEffect, useCallback } = React
    const h = React.createElement

    const API = '/fin-lab/api'
    const PRESETS = [
      ['momentum', '动量强势'],
      ['value', '低估值'],
      ['active', '交投活跃'],
      ['flow', '主力流入'],
      ['growth', '60日强势'],
      ['etf', 'ETF'],
      ['hk', '港股'],
    ]
    const SOURCE_LABEL = { eastmoney: '东方财富', 'eastmoney-fund': '东方财富', tencent: '腾讯', sina: '新浪' }

    async function api(path, init) {
      const res = await fetch(API + path, init)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
      return body.data
    }

    const STYLE = `
.fl-root{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px}
.fl-head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 20px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);flex-wrap:wrap}
.fl-brand{display:flex;align-items:center;gap:9px;font-weight:600;font-size:15px;letter-spacing:.2px}
.fl-mood{font-size:12px;font-weight:500;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}
.fl-idx{display:flex;gap:16px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary)}
.fl-idx b{font-weight:600;color:var(--dsw-alias-label-primary);margin-left:5px}
.fl-tabs{display:flex;gap:4px;padding:8px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);align-items:center;flex-wrap:wrap}
.fl-tab{padding:5px 12px;border-radius:7px;font-size:12.5px;cursor:pointer;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit}
.fl-tab:hover{background:var(--dsw-alias-bg-layer-2)}
.fl-tab[data-on="1"]{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-weight:600}
.fl-spacer{flex:1}
.fl-btn{font-family:inherit;font-size:12px;padding:5px 11px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer}
.fl-btn:hover{border-color:var(--dsw-alias-brand-primary)}
.fl-btn:disabled{opacity:.5;cursor:not-allowed}
.fl-btn.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.fl-btn.tiny{padding:2px 8px;font-size:11.5px}
.fl-body{flex:1;min-height:0;overflow:auto;padding:14px 20px 28px}
.fl-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:12px 14px}
.fl-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}
.fl-stat{font-size:12px;color:var(--dsw-alias-label-secondary);margin-bottom:4px}
.fl-stat-v{font-size:18px;font-weight:600;font-variant-numeric:tabular-nums}
.fl-tbl{width:100%;border-collapse:collapse;font-size:12.5px}
.fl-tbl th{text-align:left;font-weight:500;color:var(--dsw-alias-label-secondary);font-size:12px;padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);white-space:nowrap;position:sticky;top:0;background:var(--dsw-alias-bg-base);z-index:1}
.fl-tbl td{padding:7px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);font-variant-numeric:tabular-nums;white-space:nowrap}
.fl-tbl tr[data-click="1"]{cursor:pointer}
.fl-tbl tr[data-click="1"]:hover td{background:var(--dsw-alias-bg-layer-2)}
.fl-tbl tr[data-click="1"]:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.fl-num{text-align:right}
.fl-up{color:var(--dsw-alias-state-error-primary)}
.fl-down{color:var(--dsw-alias-state-success-primary)}
.fl-flat{color:var(--dsw-alias-label-secondary)}
.fl-name{font-weight:500}
.fl-sub{color:var(--dsw-alias-label-secondary);font-size:12px}
.fl-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
.fl-input{font-family:inherit;font-size:12.5px;padding:6px 10px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);min-width:150px;outline:none}
.fl-input:focus{border-color:var(--dsw-alias-brand-primary)}
.fl-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
.fl-chip{font-family:inherit;font-size:12px;padding:4px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.fl-chip[data-on="1"]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);font-weight:600}
.fl-err{margin:0 0 12px;padding:8px 12px;border-radius:8px;border:1px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:12px}
.fl-empty{padding:36px 12px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.9}
.fl-sug{display:flex;flex-direction:column;gap:4px;margin:-4px 0 12px;padding:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.fl-sug button{display:flex;justify-content:space-between;gap:10px;width:100%;text-align:left;font-family:inherit;font-size:12.5px;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}
.fl-sug button:hover{background:var(--dsw-alias-bg-layer-2)}
.fl-confirm{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:10px 12px;border:1px solid var(--dsw-alias-brand-primary);border-radius:9px;margin-bottom:12px;font-size:12.5px}
.fl-mask{position:absolute;inset:0;background:var(--dsw-alias-bg-overlay);opacity:.55;z-index:4}
.fl-drawer{position:absolute;top:0;right:0;bottom:0;width:min(430px,92%);background:var(--dsw-alias-bg-layer-1);border-left:1px solid var(--dsw-alias-border-l2);display:flex;flex-direction:column;z-index:5}
.fl-drawer-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.fl-drawer-b{flex:1;overflow:auto;padding:14px 16px 24px}
.fl-kv{display:flex;justify-content:space-between;gap:12px;padding:5px 0;font-size:12.5px;border-bottom:1px dashed var(--dsw-alias-border-l1)}
.fl-kv span{color:var(--dsw-alias-label-secondary)}
.fl-score{display:flex;align-items:baseline;gap:8px;margin:6px 0 10px}
.fl-score b{font-size:30px;font-weight:700;font-variant-numeric:tabular-nums}
.fl-bar{margin:7px 0}
.fl-bar-t{display:flex;justify-content:space-between;font-size:12px;color:var(--dsw-alias-label-secondary);margin-bottom:3px}
.fl-bar-o{height:5px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.fl-bar-i{height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary)}
.fl-ul{margin:6px 0 0;padding-left:16px;font-size:12.5px;line-height:1.75}
.fl-wrap{position:relative;flex:1;min-height:0;display:flex;flex-direction:column}
.fl-note{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.7;margin-top:14px}
`

    const isNum = (v) => v !== null && v !== undefined && Number.isFinite(Number(v))
    const money = (v) => {
      if (!isNum(v)) return '-'
      const n = Number(v)
      const a = Math.abs(n)
      if (a >= 1e12) return `${(n / 1e12).toFixed(2)}万亿`
      if (a >= 1e8) return `${(n / 1e8).toFixed(2)}亿`
      if (a >= 1e4) return `${(n / 1e4).toFixed(2)}万`
      return n.toFixed(2)
    }
    const amount = (v) =>
      isNum(v) ? Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'
    const tone = (v) => (isNum(v) && Number(v) !== 0 ? (Number(v) > 0 ? 'fl-up' : 'fl-down') : 'fl-flat')
    const sign = (v) => (isNum(v) ? `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(2)}%` : '-')
    const price = (v) => (isNum(v) ? Number(v).toFixed(2) : '-')
    const clock = (iso) => {
      if (!iso) return '-'
      const d = new Date(iso)
      return Number.isNaN(d.getTime()) ? '-' : d.toLocaleTimeString('zh-CN', { hour12: false })
    }
    const LOOKS_LIKE_CODE = /^(?:[A-Za-z]{2}\.?\d{5,6}|\d{5,6}(?:\.(?:SH|SZ|HK|OF|BJ))?)$/

    function BrandIcon(props) {
      const size = props.size || 20
      const color = props.active ? 'var(--dsw-alias-brand-primary)' : 'currentColor'
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 3, y: 11, width: 4, height: 8, rx: 1, fill: color, opacity: 0.55 }),
        h('rect', { x: 10, y: 5, width: 4, height: 14, rx: 1, fill: color }),
        h('rect', { x: 17, y: 8, width: 4, height: 9, rx: 1, fill: color, opacity: 0.75 }),
      )
    }

    function Spark({ bars }) {
      const closes = (bars || []).map((b) => b.close).filter((v) => Number.isFinite(v))
      if (closes.length < 2) return null
      const min = Math.min(...closes)
      const max = Math.max(...closes)
      const span = max - min || 1
      const pts = closes
        .map((v, i) => `${(i / (closes.length - 1)) * 100},${30 - ((v - min) / span) * 28}`)
        .join(' ')
      const rising = closes[closes.length - 1] >= closes[0]
      return h(
        'svg',
        {
          viewBox: '0 0 100 32',
          preserveAspectRatio: 'none',
          style: { width: '100%', height: 46, display: 'block' },
          role: 'img',
          'aria-label': `近 ${closes.length} 日走势`,
        },
        h('polyline', {
          points: pts,
          fill: 'none',
          stroke: rising ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-state-success-primary)',
          strokeWidth: 1.6,
          vectorEffect: 'non-scaling-stroke',
        }),
      )
    }

    function StatusLine({ status, error, onRetry, empty }) {
      if (status === 'loading' || status === 'idle') {
        return h('div', { className: 'fl-empty', role: 'status' }, '加载中…')
      }
      if (status === 'error') {
        return h(
          'div',
          { className: 'fl-empty', role: 'alert' },
          `加载失败：${error || '未知错误'}`,
          h('br'),
          h('button', { className: 'fl-btn', onClick: onRetry, style: { marginTop: 10 } }, '重试'),
        )
      }
      return empty ?? null
    }

    function DetailDrawer({ data, loading, error, onClose, onWatch, onSell, onBuild }) {
      useEffect(() => {
        const onKey = (e) => {
          if (e.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])

      const q = data?.quote
      const s = data?.snapshot || {}
      const score = data?.score || {}
      const sig = data?.signal || {}

      return h(
        React.Fragment,
        null,
        h('div', { className: 'fl-mask', onClick: onClose, 'aria-hidden': true }),
        h(
          'div',
          {
            className: 'fl-drawer',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': q ? `${q.name} 详情` : '标的详情',
          },
          h(
            'div',
            { className: 'fl-drawer-h' },
            h(
              'div',
              null,
              h('div', { style: { fontWeight: 600, fontSize: 14 } }, q ? q.name : '加载中…'),
              h(
                'div',
                { className: 'fl-sub' },
                q ? `${q.symbol} · ${q.market === 'OF' ? '场外基金' : q.market} · ${SOURCE_LABEL[q.source] || q.source}` : '',
              ),
            ),
            h('button', { className: 'fl-btn', onClick: onClose, 'aria-label': '关闭详情' }, '关闭'),
          ),
          h(
            'div',
            { className: 'fl-drawer-b' },
            loading ? h('div', { className: 'fl-empty', role: 'status' }, '正在拉取行情与 250 日 K 线…') : null,
            error
              ? h(
                  'div',
                  { role: 'alert' },
                  h('div', { className: 'fl-err' }, error),
                  h('button', { className: 'fl-btn', onClick: onClose }, '返回列表'),
                )
              : null,
            !loading && !error && q
              ? h(
                  React.Fragment,
                  null,
                  h(
                    'div',
                    { style: { display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 8 } },
                    h('div', { style: { fontSize: 26, fontWeight: 700 } }, price(q.price)),
                    h('div', { className: tone(q.pct), style: { fontSize: 13 } }, `${q.change ?? '-'} / ${sign(q.pct)}`),
                  ),
                  h(Spark, { bars: data.klines }),
                  h(
                    'div',
                    { style: { marginTop: 10 } },
                    h('div', { className: 'fl-kv' }, h('span', null, '成交额'), h('div', null, money(q.amount))),
                    h('div', { className: 'fl-kv' }, h('span', null, '换手率'), h('div', null, isNum(q.turnover) ? `${q.turnover}%` : '-')),
                    h('div', { className: 'fl-kv' }, h('span', null, '市盈率 / 市净率'), h('div', null, `${isNum(q.pe) ? q.pe : '-'} / ${isNum(q.pb) ? q.pb : '-'}`)),
                    h('div', { className: 'fl-kv' }, h('span', null, '总市值'), h('div', null, money(q.marketCap))),
                    h('div', { className: 'fl-kv' }, h('span', null, '主力净流入'), h('div', { className: tone(q.mainNetInflow) }, money(q.mainNetInflow))),
                    h(
                      'div',
                      { className: 'fl-kv' },
                      h('span', null, 'MA5 / MA20 / MA60'),
                      h('div', null, `${price(s.ma5)} / ${price(s.ma20)} / ${price(s.ma60)}`),
                    ),
                    h(
                      'div',
                      { className: 'fl-kv' },
                      h('span', null, 'RSI14 / 年化波动'),
                      h('div', null, `${isNum(s.rsi14) ? s.rsi14.toFixed(1) : '-'} / ${isNum(s.vol20) ? `${(s.vol20 * 100).toFixed(1)}%` : '-'}`),
                    ),
                    h(
                      'div',
                      { className: 'fl-kv' },
                      h('span', null, '距 60 日高点'),
                      h('div', null, isNum(s.drawdown60) ? `${(s.drawdown60 * 100).toFixed(2)}%` : '-'),
                    ),
                  ),
                  isNum(score.total)
                    ? h(
                        'div',
                        { style: { marginTop: 16 } },
                        h(
                          'div',
                          { className: 'fl-sub' },
                          `1 周信号 · ${
                            sig.setup === 'breakout' ? '突破跟随' : sig.setup === 'reversal' ? '超跌反弹' : '未触发形态'
                          }${sig.tags && sig.tags.length ? ` · ${sig.tags.join('/')}` : ''}`,
                        ),
                        h(
                          'div',
                          { className: 'fl-score' },
                          h('b', null, score.total),
                          h('span', { className: 'fl-sub' }, `/ 100 质量 · 择时 ${sig.timing ?? '-'}${sig.actionable ? ' · 可执行' : ''}`),
                        ),
                        ...Object.entries(score.parts || {}).map(([k, v]) =>
                          h(
                            'div',
                            { className: 'fl-bar', key: k },
                            h('div', { className: 'fl-bar-t' }, h('span', null, k), h('span', null, v)),
                            h('div', { className: 'fl-bar-o' }, h('div', { className: 'fl-bar-i', style: { width: `${Math.max(2, v)}%` } })),
                          ),
                        ),
                        h('ul', { className: 'fl-ul' }, ...(score.reasons || []).map((r, i) => h('li', { key: i }, r))),
                        sig.expected && !sig.expected.insufficient
                          ? h(
                              'div',
                              { className: 'fl-note', style: { marginTop: 8 } },
                              `历史同类信号 ${sig.expected.samples} 次：5 日胜率 ${(sig.expected.winRate * 100).toFixed(0)}%，中位数 ${(sig.expected.median * 100).toFixed(2)}%，最差 ${(sig.expected.worst * 100).toFixed(2)}%`,
                            )
                          : null,
                        sig.flags && sig.flags.length
                          ? h('div', { className: 'fl-note', style: { color: 'var(--dsw-alias-state-warn-primary)' } }, `风险：${sig.flags.join('；')}`)
                          : null,
                        data.news && data.news.length
                          ? h(
                              'div',
                              { style: { marginTop: 12 } },
                              h('div', { className: 'fl-sub', style: { marginBottom: 4 } }, '最近资讯'),
                              h(
                                'ul',
                                { className: 'fl-ul' },
                                ...data.news.slice(0, 5).map((n, i) =>
                                  h('li', { key: i }, `[${n.date || '-'}] ${n.kind === 'announcement' ? '【公告】' : ''}${n.title}`),
                                ),
                              ),
                            )
                          : null,
                      )
                    : h(
                        'div',
                        { style: { marginTop: 16 } },
                        h('div', { className: 'fl-sub' }, '技术面评分'),
                        h('div', { className: 'fl-note' }, (score.reasons && score.reasons[0]) || '历史数据不足，无法评分。'),
                      ),
                  data.benchmark
                    ? h(
                        'div',
                        { style: { marginTop: 12 } },
                        h(
                          'div',
                          { className: 'fl-kv' },
                          h('span', null, '20 日超额收益'),
                          h('div', { className: tone(data.benchmark.relative20) }, isNum(data.benchmark.relative20) ? `${(data.benchmark.relative20 * 100).toFixed(2)}%` : '-'),
                        ),
                        h(
                          'div',
                          { className: 'fl-kv' },
                          h('span', null, '与上证相关性'),
                          h('div', null, isNum(data.benchmark.correlation) ? data.benchmark.correlation.toFixed(2) : '-'),
                        ),
                      )
                    : null,
                  h(
                    'div',
                    { className: 'fl-row', style: { marginTop: 16 } },
                    h('button', { className: 'fl-btn', onClick: () => onWatch(q.code) }, '加入自选'),
                    h('button', { className: 'fl-btn primary', onClick: () => onBuild(q.code) }, '去建仓'),
                    h('button', { className: 'fl-btn', onClick: () => onSell(q.code) }, '卖出'),
                  ),
                  h('div', { className: 'fl-note' }, '数据来自公开接口，可能存在延迟或缺失；评分是规则化指标，不构成投资建议。'),
                )
              : null,
          ),
        ),
      )
    }

    function Page() {
      const [tab, setTab] = useState('market')
      const [regime, setRegime] = useState(null)
      const [watch, setWatch] = useState([])
      const [screen, setScreen] = useState(null)
      const [preset, setPreset] = useState('momentum')
      const [port, setPort] = useState(null)
      const [detail, setDetail] = useState(null)
      const [detailLoading, setDetailLoading] = useState(false)
      const [detailError, setDetailError] = useState('')
      const [query, setQuery] = useState('')
      const [addCode, setAddCode] = useState('')
      const [buyCode, setBuyCode] = useState('')
      const [buyShares, setBuyShares] = useState('1000')
      const [pending, setPending] = useState(null)
      const [sug, setSug] = useState(null)
      const [toast, setToast] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [status, setStatus] = useState({
        regime: 'idle',
        watch: 'idle',
        screen: 'idle',
        port: 'idle',
      })
      const [tabErrors, setTabErrors] = useState({})

      const markTab = useCallback((key, value, message) => {
        setStatus((prev) => ({ ...prev, [key]: value }))
        setTabErrors((prev) => ({ ...prev, [key]: message || '' }))
      }, [])

      const flash = useCallback((text) => {
        setToast(text)
        setTimeout(() => setToast((cur) => (cur === text ? '' : cur)), 2600)
      }, [])

      const loadRegime = useCallback(async () => {
        markTab('regime', 'loading')
        try {
          setRegime(await api('/indices'))
          markTab('regime', 'ok')
        } catch (e) {
          markTab('regime', 'error', e.message)
        }
      }, [markTab])

      const loadWatch = useCallback(async () => {
        markTab('watch', 'loading')
        try {
          setWatch(await api('/watchlist'))
          markTab('watch', 'ok')
        } catch (e) {
          markTab('watch', 'error', e.message)
        }
      }, [markTab])

      const loadPort = useCallback(async () => {
        markTab('port', 'loading')
        try {
          setPort(await api('/portfolio'))
          markTab('port', 'ok')
        } catch (e) {
          markTab('port', 'error', e.message)
        }
      }, [markTab])

      const loadScreen = useCallback(
        async (p) => {
          markTab('screen', 'loading')
          try {
            setScreen(await api(`/screen?preset=${p}&top=30`))
            markTab('screen', 'ok')
          } catch (e) {
            markTab('screen', 'error', e.message)
          }
        },
        [markTab],
      )

      useEffect(() => {
        loadRegime()
        loadWatch()
        loadPort()
      }, [loadRegime, loadWatch, loadPort])

      useEffect(() => {
        if (tab === 'screen' && status.screen === 'idle') loadScreen(preset)
      }, [tab, status.screen, preset, loadScreen])

      const openDetail = useCallback(
        async (code) => {
          setDetail(null)
          setDetailError('')
          setDetailLoading(true)
          setSug(null)
          try {
            setDetail(await api(`/analyze?code=${encodeURIComponent(code)}`))
          } catch (e) {
            setDetailError(e.message)
          } finally {
            setDetailLoading(false)
          }
        },
        [],
      )

      const resolve = useCallback(
        async (text, target) => {
          const value = String(text || '').trim()
          if (!value) return
          if (LOOKS_LIKE_CODE.test(value)) {
            setSug(null)
            if (target === 'watch') {
              try {
                await api('/watchlist', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ action: 'add', codes: [value] }),
                })
                setAddCode('')
                flash('已加入自选')
                await loadWatch()
              } catch (e) {
                setError(e.message)
              }
            } else {
              openDetail(value)
            }
            return
          }
          try {
            const list = await api(`/search?q=${encodeURIComponent(value)}`)
            if (list.length === 0) {
              setError(`没有找到「${value}」，可以直接输入 6 位代码。`)
              setSug(null)
            } else {
              setSug({ target, list })
            }
          } catch (e) {
            setError(e.message)
          }
        },
        [flash, loadWatch, openDetail],
      )

      const addWatch = async (codes) => {
        try {
          await api('/watchlist', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'add', codes: Array.isArray(codes) ? codes : [codes] }),
          })
          setAddCode('')
          setSug(null)
          flash('已加入自选')
          await loadWatch()
        } catch (e) {
          setError(e.message)
        }
      }

      const removeWatch = async (code) => {
        try {
          await api('/watchlist', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'remove', codes: [code] }),
          })
          flash('已移出自选')
          await loadWatch()
        } catch (e) {
          setError(e.message)
        }
      }

      const submitOrder = async (side) => {
        if (!pending) return
        setBusy(true)
        try {
          await api('/order', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ side, code: pending.code, shares: Number(pending.shares) }),
          })
          setPending(null)
          flash(side === 'buy' ? '模拟买入已成' : '模拟卖出已成')
          await loadPort()
        } catch (e) {
          setError(e.message)
        } finally {
          setBusy(false)
        }
      }

      const beginOrder = (side, code, shares) => {
        setError('')
        setPending({ side, code, shares: String(shares || '100'), name: lookupName(code) })
      }

      const lookupName = (code) => {
        const short = String(code).replace(/\.(SH|SZ|HK|OF)$/i, '')
        const fromWatch = watch.find((w) => (w.code || w.symbol) === code || w.code === short)
        if (fromWatch) return fromWatch.name
        const fromPort = (port?.positions || []).find((p) => p.code === code)
        if (fromPort) return fromPort.name
        if (detail?.quote) return detail.quote.name
        return ''
      }

      const refreshAll = async () => {
        setError('')
        await Promise.all([loadRegime(), loadWatch(), loadPort()])
        if (tab === 'screen') await loadScreen(preset)
      }

      const tabs = [
        ['market', '大盘'],
        ['watch', '自选'],
        ['screen', '选股'],
        ['portfolio', '模拟持仓'],
      ]

      const watchEmpty = h(
        'div',
        { className: 'fl-empty' },
        '自选为空。',
        h('br'),
        '在上方输入代码或股票名称添加，或从「选股」页点开详情后加入。',
      )

      return h(
        'div',
        { className: 'fl-root' },
        h('style', null, STYLE),
        h(
          'div',
          { className: 'fl-head' },
          h('div', { className: 'fl-brand' }, h(BrandIcon, { size: 18, active: true }), '金融实验室'),
          h(
            'div',
            { className: 'fl-idx' },
            ...(regime?.indices || []).map((i) =>
              h('div', { key: i.code + i.name }, i.name, h('b', { className: tone(i.pct) }, isNum(i.pct) ? `${i.pct}%` : '-')),
            ),
          ),
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 8 } },
            port?.updatedAt ? h('span', { className: 'fl-sub' }, `更新 ${clock(port.updatedAt)}`) : null,
            h('button', { className: 'fl-btn', onClick: refreshAll, disabled: busy }, busy ? '处理中…' : '刷新'),
          ),
        ),
        h(
          'div',
          { className: 'fl-tabs', role: 'tablist', 'aria-label': '金融实验室页签' },
          ...tabs.map(([id, label]) =>
            h(
              'button',
              {
                key: id,
                className: 'fl-tab',
                role: 'tab',
                'aria-selected': tab === id,
                'data-on': tab === id ? '1' : '0',
                onClick: () => setTab(id),
              },
              label,
            ),
          ),
          h('div', { className: 'fl-spacer' }),
          h('span', { className: 'fl-sub' }, regime?.mood ? `大盘 ${regime.mood}` : ''),
        ),
        h(
          'div',
          { className: 'fl-wrap' },
          h(
            'div',
            { className: 'fl-body' },
            toast ? h('div', { className: 'fl-err', style: { borderColor: 'var(--dsw-alias-brand-primary)', color: 'var(--dsw-alias-brand-primary)' }, role: 'status' }, toast) : null,
            error ? h('div', { className: 'fl-err', role: 'alert' }, error) : null,

            tab === 'market'
              ? h(
                  'div',
                  null,
                  h(
                    'div',
                    { className: 'fl-row' },
                    h('input', {
                      className: 'fl-input',
                      placeholder: '代码或名称：600519 / 茅台 / 510300 / 00700',
                      value: query,
                      onChange: (e) => setQuery(e.target.value),
                      onKeyDown: (e) => {
                        if (e.key === 'Enter') resolve(query, 'market')
                      },
                    }),
                    h('button', { className: 'fl-btn primary', onClick: () => resolve(query, 'market') }, '分析'),
                  ),
                  sug && sug.target === 'market'
                    ? h(
                        'div',
                        { className: 'fl-sug', role: 'listbox', 'aria-label': '搜索建议' },
                        ...sug.list.map((item) =>
                          h(
                            'button',
                            {
                              key: item.secid || item.code,
                              role: 'option',
                              onClick: () => {
                                setQuery(item.code)
                                openDetail(item.code)
                              },
                            },
                            h('span', null, item.name),
                            h('span', { className: 'fl-sub' }, `${item.code} · ${item.type || ''}`),
                          ),
                        ),
                      )
                    : null,
                  status.regime === 'error'
                    ? h(StatusLine, { status: 'error', error: tabErrors.regime, onRetry: loadRegime })
                    : h(
                        'div',
                        { className: 'fl-cards' },
                        ...(regime?.indices || []).map((i) =>
                          h(
                            'div',
                            { className: 'fl-card', key: i.code + i.name },
                            h('div', { className: 'fl-stat' }, i.name),
                            h('div', { className: 'fl-stat-v' }, i.price ?? '-'),
                            h('div', { className: tone(i.pct), style: { fontSize: 12, marginTop: 2 } }, sign(i.pct)),
                          ),
                        ),
                      ),
                  h(
                    'div',
                    { className: 'fl-card' },
                    h('div', { className: 'fl-stat' }, '怎么用'),
                    h(
                      'div',
                      { className: 'fl-note', style: { marginTop: 6 } },
                      '「选股」挑一个预设，点表格行看评分与关键价位；「模拟持仓」建仓并观察盈亏。也可以直接在对话里让我查行情、选股或回测。',
                    ),
                  ),
                )
              : null,

            tab === 'watch'
              ? h(
                  'div',
                  null,
                  h(
                    'div',
                    { className: 'fl-row' },
                    h('input', {
                      className: 'fl-input',
                      placeholder: '添加自选：600519 / 茅台 / 00700',
                      value: addCode,
                      onChange: (e) => setAddCode(e.target.value),
                      onKeyDown: (e) => {
                        if (e.key === 'Enter') resolve(addCode, 'watch')
                      },
                    }),
                    h('button', { className: 'fl-btn', onClick: () => resolve(addCode, 'watch') }, '添加'),
                  ),
                  sug && sug.target === 'watch'
                    ? h(
                        'div',
                        { className: 'fl-sug', role: 'listbox', 'aria-label': '搜索建议' },
                        ...sug.list.map((item) =>
                          h(
                            'button',
                            { key: item.secid || item.code, role: 'option', onClick: () => addWatch(item.code) },
                            h('span', null, item.name),
                            h('span', { className: 'fl-sub' }, `${item.code} · ${item.type || ''}`),
                          ),
                        ),
                      )
                    : null,
                  status.watch === 'error'
                    ? h(StatusLine, { status: 'error', error: tabErrors.watch, onRetry: loadWatch })
                    : status.watch !== 'ok'
                      ? h(StatusLine, { status: 'loading' })
                      : watch.length === 0
                        ? watchEmpty
                        : h(
                            'table',
                            { className: 'fl-tbl' },
                            h(
                              'thead',
                              null,
                              h(
                                'tr',
                                null,
                                h('th', null, '代码'),
                                h('th', null, '名称'),
                                h('th', { className: 'fl-num' }, '现价'),
                                h('th', { className: 'fl-num' }, '涨跌'),
                                h('th', { className: 'fl-num' }, '成交额'),
                                h('th', null, '操作'),
                              ),
                            ),
                            h(
                              'tbody',
                              null,
                              ...watch.map((r) =>
                                h(
                                  'tr',
                                  {
                                    key: r.symbol || r.code,
                                    'data-click': '1',
                                    tabIndex: 0,
                                    onKeyDown: (e) => {
                                      if (e.key === 'Enter') openDetail(r.code)
                                    },
                                    onClick: () => openDetail(r.code),
                                  },
                                  h('td', null, r.code || r.symbol),
                                  h('td', { className: 'fl-name' }, r.name || '-'),
                                  h('td', { className: 'fl-num' }, price(r.price)),
                                  h('td', { className: `fl-num ${tone(r.pct)}` }, sign(r.pct)),
                                  h('td', { className: 'fl-num' }, money(r.amount)),
                                  h(
                                    'td',
                                    null,
                                    h(
                                      'button',
                                      {
                                        className: 'fl-btn tiny',
                                        onClick: (e) => {
                                          e.stopPropagation()
                                          removeWatch(r.code)
                                        },
                                      },
                                      '移除',
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                )
              : null,

            tab === 'screen'
              ? h(
                  'div',
                  null,
                  h(
                    'div',
                    { className: 'fl-chips' },
                    ...PRESETS.map(([id, label]) =>
                      h(
                        'button',
                        { key: id, className: 'fl-chip', 'data-on': preset === id ? '1' : '0', onClick: () => { setPreset(id); loadScreen(id) } },
                        label,
                      ),
                    ),
                  ),
                  status.screen === 'error'
                    ? h(StatusLine, { status: 'error', error: tabErrors.screen, onRetry: () => loadScreen(preset) })
                    : status.screen !== 'ok' || !screen
                      ? h(StatusLine, { status: 'loading' })
                      : screen.rows.length === 0
                        ? h('div', { className: 'fl-empty' }, '这个预设当前没有符合条件的标的，换个预设或放宽条件再试。')
                        : h(
                            'div',
                            null,
                            h(
                              'div',
                              { className: 'fl-sub', style: { marginBottom: 8 } },
                              `${screen.label} · 数据源：${SOURCE_LABEL[screen.source] || screen.source} · 前 ${screen.rows.length} 只`,
                            ),
                            h(
                              'table',
                              { className: 'fl-tbl' },
                              h(
                                'thead',
                                null,
                                h(
                                  'tr',
                                  null,
                                  h('th', null, '代码'),
                                  h('th', null, '名称'),
                                  h('th', { className: 'fl-num' }, '现价'),
                                  h('th', { className: 'fl-num' }, '涨跌'),
                                  h('th', { className: 'fl-num' }, '成交额'),
                                  h('th', { className: 'fl-num' }, '换手'),
                                  h('th', { className: 'fl-num' }, 'PE'),
                                  h('th', { className: 'fl-num' }, '快评（同页）'),
                                ),
                              ),
                              h(
                                'tbody',
                                null,
                                ...screen.rows.map((r) =>
                                  h(
                                    'tr',
                                    {
                                      key: r.code,
                                      'data-click': '1',
                                      tabIndex: 0,
                                      onKeyDown: (e) => {
                                        if (e.key === 'Enter') openDetail(r.code)
                                      },
                                      onClick: () => openDetail(r.code),
                                    },
                                    h('td', null, r.code),
                                    h('td', { className: 'fl-name' }, r.name),
                                    h('td', { className: 'fl-num' }, price(r.price)),
                                    h('td', { className: `fl-num ${tone(r.pct)}` }, sign(r.pct)),
                                    h('td', { className: 'fl-num' }, money(r.amount)),
                                    h('td', { className: 'fl-num' }, isNum(r.turnover) ? `${r.turnover}%` : '-'),
                                    h('td', { className: 'fl-num' }, isNum(r.pe) ? r.pe : '-'),
                                    h('td', { className: 'fl-num' }, r.quickScore),
                                  ),
                                ),
                              ),
                            ),
                          ),
                )
              : null,

            tab === 'portfolio'
              ? h(
                  'div',
                  null,
                  status.port === 'error'
                    ? h(StatusLine, { status: 'error', error: tabErrors.port, onRetry: loadPort })
                    : status.port !== 'ok' || !port
                      ? h(StatusLine, { status: 'loading' })
                      : h(
                          'div',
                          null,
                          h(
                            'div',
                            { className: 'fl-cards' },
                            ...[
                              ['总资产', amount(port.totalAsset), null],
                              ['可用资金', amount(port.cash), null],
                              ['持仓市值', amount(port.marketValue), null],
                              ['累计盈亏', amount(port.totalPnl), port.totalPnl, port.totalPnlPct],
                              ['今日盈亏', amount(port.dayPnl), port.dayPnl, null],
                            ].map(([label, value, t, p]) =>
                              h(
                                'div',
                                { className: 'fl-card', key: label },
                                h('div', { className: 'fl-stat' }, label),
                                h('div', { className: `fl-stat-v ${t === null ? '' : tone(t)}` }, value),
                                isNum(p) ? h('div', { className: `fl-sub ${tone(p)}` }, sign(p * 100)) : null,
                              ),
                            ),
                          ),
                          h(
                            'div',
                            { className: 'fl-row' },
                            h('input', {
                              className: 'fl-input',
                              placeholder: '代码',
                              value: buyCode,
                              onChange: (e) => setBuyCode(e.target.value),
                            }),
                            h('input', {
                              className: 'fl-input',
                              style: { minWidth: 90, width: 100 },
                              placeholder: '股数',
                              value: buyShares,
                              onChange: (e) => setBuyShares(e.target.value),
                            }),
                            h('button', { className: 'fl-btn', disabled: !buyCode.trim(), onClick: () => beginOrder('buy', buyCode.trim(), buyShares) }, '买入'),
                            h('button', { className: 'fl-btn', disabled: !buyCode.trim(), onClick: () => beginOrder('sell', buyCode.trim(), buyShares) }, '卖出'),
                            h('div', { className: 'fl-spacer' }),
                            h('span', { className: 'fl-sub' }, '按最新价撮合，含佣金/印花税'),
                          ),
                          pending
                            ? h(
                                'div',
                                { className: 'fl-confirm', role: 'group', 'aria-label': '下单确认' },
                                h(
                                  'div',
                                  null,
                                  h('b', null, pending.side === 'buy' ? '确认买入' : '确认卖出'),
                                  ` ${pending.name || ''} ${pending.code} · ${pending.shares} 股`,
                                  h('div', { className: 'fl-sub' }, '按提交时的最新价成交，费用自动计算'),
                                ),
                                h('div', { className: 'fl-spacer' }),
                                h('button', { className: 'fl-btn primary', disabled: busy, onClick: () => submitOrder(pending.side) }, busy ? '提交中…' : '确认'),
                                h('button', { className: 'fl-btn', disabled: busy, onClick: () => setPending(null) }, '取消'),
                              )
                            : null,
                          h(
                            'table',
                            { className: 'fl-tbl' },
                            h(
                              'thead',
                              null,
                              h(
                                'tr',
                                null,
                                h('th', null, '代码'),
                                h('th', null, '名称'),
                                h('th', { className: 'fl-num' }, '股数'),
                                h('th', { className: 'fl-num' }, '成本'),
                                h('th', { className: 'fl-num' }, '现价'),
                                h('th', { className: 'fl-num' }, '市值'),
                                h('th', { className: 'fl-num' }, '盈亏'),
                                h('th', { className: 'fl-num' }, '盈亏率'),
                                h('th', null, '操作'),
                              ),
                            ),
                            h(
                              'tbody',
                              null,
                              ...(port.positions.length === 0
                                ? [
                                    h(
                                      'tr',
                                      { key: 'empty' },
                                      h('td', { colSpan: 9, className: 'fl-sub', style: { padding: '18px 8px', textAlign: 'center' } }, '空仓：先在上方填代码与股数买入。'),
                                    ),
                                  ]
                                : port.positions.map((p) =>
                                    h(
                                      'tr',
                                      {
                                        key: p.code,
                                        'data-click': '1',
                                        tabIndex: 0,
                                        onKeyDown: (e) => {
                                          if (e.key === 'Enter') openDetail(p.code)
                                        },
                                        onClick: () => openDetail(p.code),
                                      },
                                      h('td', null, p.code),
                                      h('td', { className: 'fl-name' }, p.name),
                                      h('td', { className: 'fl-num' }, p.shares),
                                      h('td', { className: 'fl-num' }, price(p.avgCost)),
                                      h('td', { className: 'fl-num' }, price(p.price)),
                                      h('td', { className: 'fl-num' }, money(p.marketValue)),
                                      h('td', { className: `fl-num ${tone(p.pnl)}` }, amount(p.pnl)),
                                      h('td', { className: `fl-num ${tone(p.pnlPct)}` }, isNum(p.pnlPct) ? `${(p.pnlPct * 100).toFixed(2)}%` : '-'),
                                      h(
                                        'td',
                                        null,
                                        h(
                                          'button',
                                          {
                                            className: 'fl-btn tiny',
                                            onClick: (e) => {
                                              e.stopPropagation()
                                              setBuyCode(p.code)
                                              beginOrder('sell', p.code, p.shares)
                                            },
                                          },
                                          '卖出',
                                        ),
                                      ),
                                    ),
                                  )),
                            ),
                          ),
                          port.orders.length
                            ? h(
                                'div',
                                { style: { marginTop: 18 } },
                                h('div', { className: 'fl-sub', style: { marginBottom: 6 } }, '最近委托'),
                                h(
                                  'table',
                                  { className: 'fl-tbl' },
                                  h(
                                    'thead',
                                    null,
                                    h('tr', null, ...['时间', '方向', '代码', '股数', '价格', '费用'].map((t) => h('th', { key: t, className: t === '时间' || t === '方向' || t === '代码' ? '' : 'fl-num' }, t))),
                                  ),
                                  h(
                                    'tbody',
                                    null,
                                    ...port.orders.slice(0, 10).map((o) =>
                                      h(
                                        'tr',
                                        { key: o.id },
                                        h('td', null, String(o.createdAt).slice(5, 16).replace('T', ' ')),
                                        h('td', null, o.side === 'buy' ? '买入' : '卖出'),
                                        h('td', null, o.code),
                                        h('td', { className: 'fl-num' }, o.shares),
                                        h('td', { className: 'fl-num' }, price(o.price)),
                                        h('td', { className: 'fl-num' }, amount(o.fee)),
                                      ),
                                    ),
                                  ),
                                ),
                              )
                            : null,
                        ),
                )
              : null,

            h(
              'div',
              { className: 'fl-note' },
              '数据来自公开接口（东方财富/腾讯/新浪），不保证实时与完整；模拟盘不涉及真实资金，真实下单需自行配置券商通道。',
            ),
          ),
          detail || detailLoading || detailError
            ? h(DetailDrawer, {
                data: detail,
                loading: detailLoading,
                error: detailError,
                onClose: () => {
                  setDetail(null)
                  setDetailError('')
                  setDetailLoading(false)
                },
                onWatch: (code) => addWatch(code),
                onBuild: (code) => {
                  setBuyCode(code)
                  setTab('portfolio')
                  setDetail(null)
                  flash(`已填入 ${code}，确认股数后点「买入」`)
                },
                onSell: (code) => {
                  setBuyCode(code)
                  setTab('portfolio')
                  setDetail(null)
                  const held = (port?.positions || []).find((p) => p.code === code)
                  beginOrder('sell', code, held ? held.shares : 100)
                },
              })
            : null,
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'fin-lab', order: 55, label: '金融实验室' }, BrandIcon),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'fin-lab' }, Page))
      },
    }
  },
})
