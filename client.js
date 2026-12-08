/**
 * Client 半边：侧边栏「金融实验室」面板。
 * 数据来自 Host 的 /fin-lab/api。
 */
window.__ModuleLoader__.load({
  id: '@local/fin-lab',
  factory(require) {
    const React = require('react')
    const { useState, useEffect, useCallback } = React
    const h = React.createElement

    const API = '/fin-lab/api'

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
.fl-btn.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}
.fl-body{flex:1;min-height:0;overflow:auto;padding:14px 20px 28px}
.fl-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:12px 14px}
.fl-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}
.fl-stat{font-size:11px;color:var(--dsw-alias-label-secondary);margin-bottom:4px}
.fl-stat-v{font-size:18px;font-weight:600;font-variant-numeric:tabular-nums}
.fl-tbl{width:100%;border-collapse:collapse;font-size:12.5px}
.fl-tbl th{text-align:left;font-weight:500;color:var(--dsw-alias-label-secondary);font-size:11.5px;padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);white-space:nowrap}
.fl-tbl td{padding:7px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);font-variant-numeric:tabular-nums;white-space:nowrap}
.fl-tbl tr[data-click="1"]{cursor:pointer}
.fl-tbl tr[data-click="1"]:hover td{background:var(--dsw-alias-bg-layer-2)}
.fl-num{text-align:right}
.fl-up{color:var(--dsw-alias-state-error-primary)}
.fl-down{color:var(--dsw-alias-state-success-primary)}
.fl-flat{color:var(--dsw-alias-label-secondary)}
.fl-name{font-weight:500}
.fl-sub{color:var(--dsw-alias-label-secondary);font-size:11px}
.fl-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
.fl-input{font-family:inherit;font-size:12.5px;padding:6px 10px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);min-width:150px;outline:none}
.fl-input:focus{border-color:var(--dsw-alias-brand-primary)}
.fl-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
.fl-chip{font-family:inherit;font-size:12px;padding:4px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.fl-chip[data-on="1"]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);font-weight:600}
.fl-err{margin:0 0 12px;padding:8px 12px;border-radius:8px;border:1px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:12px;background:transparent}
.fl-empty{padding:36px 12px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.9}
.fl-drawer{position:absolute;top:0;right:0;bottom:0;width:min(430px,92%);background:var(--dsw-alias-bg-layer-1);border-left:1px solid var(--dsw-alias-border-l2);box-shadow:-12px 0 32px rgba(0,0,0,.16);display:flex;flex-direction:column;z-index:5}
.fl-drawer-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.fl-drawer-b{flex:1;overflow:auto;padding:14px 16px 24px}
.fl-kv{display:flex;justify-content:space-between;padding:5px 0;font-size:12.5px;border-bottom:1px dashed var(--dsw-alias-border-l1)}
.fl-kv span{color:var(--dsw-alias-label-secondary)}
.fl-score{display:flex;align-items:baseline;gap:8px;margin:6px 0 10px}
.fl-score b{font-size:30px;font-weight:700;font-variant-numeric:tabular-nums}
.fl-bar{margin:7px 0}
.fl-bar-t{display:flex;justify-content:space-between;font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-bottom:3px}
.fl-bar-o{height:5px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.fl-bar-i{height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary)}
.fl-ul{margin:6px 0 0;padding-left:16px;font-size:12.5px;line-height:1.75;color:var(--dsw-alias-label-primary)}
.fl-wrap{position:relative;flex:1;min-height:0;display:flex;flex-direction:column}
.fl-note{font-size:11.5px;color:var(--dsw-alias-label-secondary);line-height:1.7;margin-top:14px}
`

    const money = (v) => {
      if (v === null || v === undefined || Number.isNaN(Number(v))) return '-'
      const n = Number(v)
      const a = Math.abs(n)
      if (a >= 1e12) return `${(n / 1e12).toFixed(2)}万亿`
      if (a >= 1e8) return `${(n / 1e8).toFixed(2)}亿`
      if (a >= 1e4) return `${(n / 1e4).toFixed(2)}万`
      return n.toFixed(2)
    }
    const tone = (v) => (v === null || v === undefined ? 'fl-flat' : Number(v) > 0 ? 'fl-up' : Number(v) < 0 ? 'fl-down' : 'fl-flat')
    const sign = (v) => (v === null || v === undefined ? '-' : `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(2)}%`)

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
        { viewBox: '0 0 100 32', preserveAspectRatio: 'none', style: { width: '100%', height: 46, display: 'block' } },
        h('polyline', {
          points: pts,
          fill: 'none',
          stroke: rising ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-state-success-primary)',
          strokeWidth: 1.6,
          vectorEffect: 'non-scaling-stroke',
        }),
      )
    }

    function DetailDrawer({ data, onClose, onWatch, onBuy }) {
      if (!data) return null
      const q = data.quote
      const s = data.snapshot || {}
      const score = data.score || {}
      return h(
        'div',
        { className: 'fl-drawer', role: 'dialog', 'aria-label': `${q.name} 详情` },
        h(
          'div',
          { className: 'fl-drawer-h' },
          h(
            'div',
            null,
            h('div', { style: { fontWeight: 600, fontSize: 14 } }, q.name),
            h('div', { className: 'fl-sub' }, `${q.symbol} · ${q.market === 'OF' ? '场外基金' : q.market}`),
          ),
          h('button', { className: 'fl-btn', onClick: onClose, 'aria-label': '关闭' }, '关闭'),
        ),
        h(
          'div',
          { className: 'fl-drawer-b' },
          h(
            'div',
            { style: { display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 8 } },
            h('div', { style: { fontSize: 26, fontWeight: 700 } }, q.price ?? '-'),
            h('div', { className: tone(q.pct), style: { fontSize: 13 } }, `${q.change ?? '-'} / ${sign(q.pct)}`),
          ),
          h(Spark, { bars: data.klines }),
          h(
            'div',
            { style: { marginTop: 10 } },
            h('div', { className: 'fl-kv' }, h('span', null, '成交额'), h('div', null, money(q.amount))),
            h('div', { className: 'fl-kv' }, h('span', null, '换手率'), h('div', null, q.turnover === null ? '-' : `${q.turnover}%`)),
            h('div', { className: 'fl-kv' }, h('span', null, '市盈率 / 市净率'), h('div', null, `${q.pe ?? '-'} / ${q.pb ?? '-'}`)),
            h('div', { className: 'fl-kv' }, h('span', null, '总市值'), h('div', null, money(q.marketCap))),
            h('div', { className: 'fl-kv' }, h('span', null, '主力净流入'), h('div', { className: tone(q.mainNetInflow) }, money(q.mainNetInflow))),
            h('div', { className: 'fl-kv' }, h('span', null, 'MA5 / MA20 / MA60'), h('div', null, `${Math.round(s.ma5 || 0)} / ${Math.round(s.ma20 || 0)} / ${Math.round(s.ma60 || 0)}`)),
            h('div', { className: 'fl-kv' }, h('span', null, 'RSI14 / 年化波动'), h('div', null, `${s.rsi14 ? s.rsi14.toFixed(1) : '-'} / ${s.vol20 ? (s.vol20 * 100).toFixed(1) + '%' : '-'}`)),
            h('div', { className: 'fl-kv' }, h('span', null, '距 60 日高点'), h('div', null, s.drawdown60 === null || s.drawdown60 === undefined ? '-' : `${(s.drawdown60 * 100).toFixed(2)}%`)),
          ),
          score.total === null || score.total === undefined
            ? null
            : h(
                'div',
                { style: { marginTop: 16 } },
                h('div', { className: 'fl-sub' }, '技术面评分'),
                h('div', { className: 'fl-score' }, h('b', null, score.total), h('span', { className: 'fl-sub' }, '/ 100')),
                ...Object.entries(score.parts || {}).map(([k, v]) =>
                  h(
                    'div',
                    { className: 'fl-bar', key: k },
                    h('div', { className: 'fl-bar-t' }, h('span', null, k), h('span', null, v)),
                    h('div', { className: 'fl-bar-o' }, h('div', { className: 'fl-bar-i', style: { width: `${Math.max(2, v)}%` } })),
                  ),
                ),
                h('ul', { className: 'fl-ul' }, ...(score.reasons || []).map((r, i) => h('li', { key: i }, r))),
              ),
          data.benchmark
            ? h(
                'div',
                { style: { marginTop: 12 } },
                h('div', { className: 'fl-kv' }, h('span', null, '20 日超额收益'), h('div', { className: tone(data.benchmark.relative20) }, data.benchmark.relative20 === null ? '-' : `${(data.benchmark.relative20 * 100).toFixed(2)}%`)),
                h('div', { className: 'fl-kv' }, h('span', null, '与上证相关性'), h('div', null, data.benchmark.correlation === null ? '-' : data.benchmark.correlation.toFixed(2))),
              )
            : null,
          h(
            'div',
            { className: 'fl-row', style: { marginTop: 16 } },
            h('button', { className: 'fl-btn', onClick: () => onWatch(q.code) }, '加入自选'),
            h('button', { className: 'fl-btn primary', onClick: () => onBuy(q.code) }, '模拟买入'),
          ),
          h('div', { className: 'fl-note' }, '数据来自公开接口，可能存在延迟或缺失；评分是规则化指标，不构成投资建议。'),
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
      const [query, setQuery] = useState('')
      const [addCode, setAddCode] = useState('')
      const [buyCode, setBuyCode] = useState('')
      const [buyShares, setBuyShares] = useState('1000')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)

      const guard = useCallback(async (fn) => {
        setBusy(true)
        setError('')
        try {
          await fn()
        } catch (e) {
          setError(e.message || '请求失败')
        } finally {
          setBusy(false)
        }
      }, [])

      const loadRegime = useCallback(() => guard(async () => setRegime(await api('/indices'))), [guard])
      const loadWatch = useCallback(() => guard(async () => setWatch(await api('/watchlist'))), [guard])
      const loadPort = useCallback(() => guard(async () => setPort(await api('/portfolio'))), [guard])
      const loadScreen = useCallback(
        (p) => guard(async () => setScreen(await api(`/screen?preset=${p}&top=30`))),
        [guard],
      )

      useEffect(() => {
        loadRegime()
        loadWatch()
        loadPort()
      }, [loadRegime, loadWatch, loadPort])

      useEffect(() => {
        if (tab === 'screen' && !screen) loadScreen(preset)
      }, [tab, screen, preset, loadScreen])

      const openDetail = (code) => guard(async () => setDetail(await api(`/analyze?code=${encodeURIComponent(code)}`)))

      const submitSearch = () => {
        const code = query.trim()
        if (code) openDetail(code)
      }

      const addWatch = (codes) => guard(async () => {
        await api('/watchlist', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'add', codes: Array.isArray(codes) ? codes : [codes] }),
        })
        await api('/watchlist').then(setWatch)
        setAddCode('')
      })

      const removeWatch = (code) => guard(async () => {
        await api('/watchlist', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'remove', codes: [code] }),
        })
        await api('/watchlist').then(setWatch)
      })

      const submitOrder = (side) => guard(async () => {
        await api('/order', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ side, code: buyCode, shares: Number(buyShares) }),
        })
        await api('/portfolio').then(setPort)
        await api('/watchlist').then(setWatch).catch(() => {})
      })

      const pickPreset = (p) => {
        setPreset(p)
        loadScreen(p)
      }

      const refreshAll = () => guard(async () => {
        await Promise.all([
          api('/indices').then(setRegime),
          api('/watchlist').then(setWatch),
          api('/portfolio').then(setPort),
        ])
        if (tab === 'screen') await loadScreen(preset)
      })

      const presetList = [
        ['momentum', '动量强势'],
        ['value', '低估值'],
        ['active', '交投活跃'],
        ['flow', '主力流入'],
        ['growth', '60日强势'],
        ['etf', 'ETF'],
        ['hk', '港股'],
      ]

      const tabs = [
        ['market', '大盘'],
        ['watch', '自选'],
        ['screen', '选股'],
        ['portfolio', '模拟持仓'],
      ]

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
              h('div', { key: i.code + i.name }, i.name, h('b', { className: tone(i.pct) }, i.pct === null ? '-' : `${i.pct}%`)),
            ),
          ),
          h('button', { className: 'fl-btn', onClick: refreshAll, disabled: busy }, busy ? '刷新中…' : '刷新'),
        ),
        h(
          'div',
          { className: 'fl-tabs' },
          ...tabs.map(([id, label]) =>
            h('button', { key: id, className: 'fl-tab', 'data-on': tab === id ? '1' : '0', onClick: () => setTab(id) }, label),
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
            error ? h('div', { className: 'fl-err' }, error) : null,

            tab === 'market'
              ? h(
                  'div',
                  null,
                  h(
                    'div',
                    { className: 'fl-row' },
                    h('input', {
                      className: 'fl-input',
                      placeholder: '输入代码：600519 / 510300 / 00700 / F000001',
                      value: query,
                      onChange: (e) => setQuery(e.target.value),
                      onKeyDown: (e) => {
                        if (e.key === 'Enter') submitSearch()
                      },
                    }),
                    h('button', { className: 'fl-btn primary', onClick: submitSearch }, '分析'),
                  ),
                  h(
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
                  screen && screen.rows && screen.rows.length
                    ? null
                    : h(
                        'div',
                        { className: 'fl-card' },
                        h('div', { className: 'fl-stat' }, '快速开始'),
                        h(
                          'div',
                          { className: 'fl-note', style: { marginTop: 6 } },
                          '从「选股」页挑一个预设，点表格里任意一行查看评分与关键价位；在「模拟持仓」里用最新价建仓，验证节奏后再考虑实盘。',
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
                      placeholder: '添加自选：600519 或 00700',
                      value: addCode,
                      onChange: (e) => setAddCode(e.target.value),
                      onKeyDown: (e) => {
                        if (e.key === 'Enter' && addCode.trim()) addWatch(addCode.trim())
                      },
                    }),
                    h('button', { className: 'fl-btn', onClick: () => addCode.trim() && addWatch(addCode.trim()) }, '添加'),
                  ),
                  watch.length === 0
                    ? h('div', { className: 'fl-empty' }, '自选为空。', h('br'), '添加几个标的，或从「选股」页点开详情后加入。')
                    : h(
                        'table',
                        { className: 'fl-tbl' },
                        h('thead', null, h('tr', null, ...['代码', '名称', '现价', '涨跌', '成交额', '操作'].map((t) => h('th', { key: t }, t)))),
                        h(
                          'tbody',
                          null,
                          ...watch.map((r) =>
                            h(
                              'tr',
                              { key: r.symbol || r.code, 'data-click': '1', onClick: () => openDetail(r.code) },
                              h('td', null, r.code || r.symbol),
                              h('td', { className: 'fl-name' }, r.name || '-'),
                              h('td', { className: 'fl-num' }, r.price ?? '-'),
                              h('td', { className: `fl-num ${tone(r.pct)}` }, sign(r.pct)),
                              h('td', { className: 'fl-num' }, money(r.amount)),
                              h(
                                'td',
                                null,
                                h(
                                  'button',
                                  {
                                    className: 'fl-btn',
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
                    ...presetList.map(([id, label]) =>
                      h('button', { key: id, className: 'fl-chip', 'data-on': preset === id ? '1' : '0', onClick: () => pickPreset(id) }, label),
                    ),
                  ),
                  !screen
                    ? h('div', { className: 'fl-empty' }, '加载中…')
                    : h(
                        'div',
                        null,
                        h('div', { className: 'fl-sub', style: { marginBottom: 8 } }, `${screen.label} · 来源 ${screen.source} · 取前 ${screen.rows.length} 只`),
                        h(
                          'table',
                          { className: 'fl-tbl' },
                          h('thead', null, h('tr', null, ...['代码', '名称', '现价', '涨跌', '成交额', '换手', 'PE', '快评'].map((t) => h('th', { key: t }, t)))),
                          h(
                            'tbody',
                            null,
                            ...screen.rows.map((r) =>
                              h(
                                'tr',
                                { key: r.code, 'data-click': '1', onClick: () => openDetail(r.code) },
                                h('td', null, r.code),
                                h('td', { className: 'fl-name' }, r.name),
                                h('td', { className: 'fl-num' }, r.price ?? '-'),
                                h('td', { className: `fl-num ${tone(r.pct)}` }, sign(r.pct)),
                                h('td', { className: 'fl-num' }, money(r.amount)),
                                h('td', { className: 'fl-num' }, r.turnover === null ? '-' : `${r.turnover}%`),
                                h('td', { className: 'fl-num' }, r.pe ?? '-'),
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
                  !port
                    ? h('div', { className: 'fl-empty' }, '加载中…')
                    : h(
                        'div',
                        null,
                        h(
                          'div',
                          { className: 'fl-cards' },
                          ...[
                            ['总资产', port.totalAsset, null],
                            ['可用资金', port.cash, null],
                            ['持仓市值', port.marketValue, null],
                            ['累计盈亏', port.totalPnl, port.totalPnl],
                            ['今日盈亏', port.dayPnl, port.dayPnl],
                          ].map(([label, value, t]) =>
                            h(
                              'div',
                              { className: 'fl-card', key: label },
                              h('div', { className: 'fl-stat' }, label),
                              h('div', { className: `fl-stat-v ${t === null ? '' : tone(t)}` }, money(value)),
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
                          h('button', { className: 'fl-btn primary', disabled: busy, onClick: () => submitOrder('buy') }, '买入'),
                          h('button', { className: 'fl-btn', disabled: busy, onClick: () => submitOrder('sell') }, '卖出'),
                          h('div', { className: 'fl-spacer' }),
                          h('span', { className: 'fl-sub' }, '按最新价撮合，含佣金/印花税'),
                        ),
                        h(
                          'table',
                          { className: 'fl-tbl' },
                          h('thead', null, h('tr', null, ...['代码', '名称', '股数', '成本', '现价', '市值', '盈亏', '盈亏率'].map((t) => h('th', { key: t }, t)))),
                          h(
                            'tbody',
                            null,
                            ...(port.positions.length === 0
                              ? [h('tr', { key: 'empty' }, h('td', { colSpan: 8, className: 'fl-sub', style: { padding: '18px 8px', textAlign: 'center' } }, '空仓'))]
                              : port.positions.map((p) =>
                                  h(
                                    'tr',
                                    { key: p.code, 'data-click': '1', onClick: () => openDetail(p.code) },
                                    h('td', null, p.code),
                                    h('td', { className: 'fl-name' }, p.name),
                                    h('td', { className: 'fl-num' }, p.shares),
                                    h('td', { className: 'fl-num' }, p.avgCost),
                                    h('td', { className: 'fl-num' }, p.price ?? '-'),
                                    h('td', { className: 'fl-num' }, money(p.marketValue)),
                                    h('td', { className: `fl-num ${tone(p.pnl)}` }, p.pnl ?? '-'),
                                    h('td', { className: `fl-num ${tone(p.pnlPct)}` }, p.pnlPct === null ? '-' : `${(p.pnlPct * 100).toFixed(2)}%`),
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
                                h('thead', null, h('tr', null, ...['时间', '方向', '代码', '股数', '价格', '费用'].map((t) => h('th', { key: t }, t)))),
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
                                      h('td', { className: 'fl-num' }, o.price),
                                      h('td', { className: 'fl-num' }, o.fee),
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
              '数据来自公开接口（东财/腾讯/新浪），不保证实时与完整；模拟盘不涉及真实资金，真实下单需自行配置券商通道。',
            ),
          ),
          detail
            ? h(DetailDrawer, {
                data: detail,
                onClose: () => setDetail(null),
                onWatch: (code) => addWatch(code),
                onBuy: (code) => {
                  setBuyCode(code)
                  setTab('portfolio')
                  setDetail(null)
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
