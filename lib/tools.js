/** Agent 工具集：行情、历史、筛选、深度分析、推荐、模拟盘、自选、回测。 */
import { listBrokers } from './broker.js'
import * as market from './market.js'
import { newsFor } from './news.js'
import * as portfolio from './portfolio.js'
import { scanWeekly } from './scan.js'
import {
  PRESETS,
  analyze,
  backtestMa,
  marketRegime,
  screenCandidates,
  technicalSnapshot,
} from './quant.js'
import { round } from './net.js'
import * as watchlist from './watchlist.js'

const DISCLAIMER = '数据来自公开接口，可能存在延迟或缺失；以上为量化指标解读，不构成投资建议。'

function money(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '-'
  const n = Number(value)
  const abs = Math.abs(n)
  if (abs >= 1e12) return `${(n / 1e12).toFixed(2)}万亿`
  if (abs >= 1e8) return `${(n / 1e8).toFixed(2)}亿`
  if (abs >= 1e4) return `${(n / 1e4).toFixed(2)}万`
  return n.toFixed(2)
}

function pct(value, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '-'
  return `${(Number(value) * 100).toFixed(digits)}%`
}

function arrow(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '·'
  if (Number(value) > 0) return '▲'
  if (Number(value) < 0) return '▼'
  return '·'
}

function quoteLine(q) {
  return `### ${q.name || q.code} ${q.symbol}
- 现价 **${q.price ?? '-'}** ${arrow(q.pct)} ${q.pct === null ? '-' : `${q.pct}%`}（${q.change ?? '-'}）
- 今开 ${q.open ?? '-'} / 最高 ${q.high ?? '-'} / 最低 ${q.low ?? '-'} / 昨收 ${q.prevClose ?? '-'}
- 成交额 ${money(q.amount)} / 换手 ${q.turnover === null ? '-' : `${q.turnover}%`} / PE ${q.pe ?? '-'} / PB ${q.pb ?? '-'}
- 总市值 ${money(q.marketCap)} / 流通市值 ${money(q.floatCap)}${q.mainNetInflow !== null ? ` / 主力净流入 ${money(q.mainNetInflow)}` : ''}
- 数据源 ${q.source}${q.suspended ? '（停牌或未开盘）' : ''}`
}

/* ---------------------------------------------------------------- 工具实现 */

async function toolQuote(args) {
  const codes = (args.codes ?? []).filter(Boolean)
  if (codes.length === 0) return '请提供至少一个标的代码，例如 ["600519", "510300", "00700", "F000001"]。'
  const rows = await market.quotes(codes.slice(0, 20))
  if (rows.length === 0) return `未获取到行情：${codes.join('、')}`
  const lines = [`## 实时行情（${new Date().toLocaleString('zh-CN')}）`, '']
  for (const q of rows) lines.push(quoteLine(q), '')
  lines.push(`> ${DISCLAIMER}`)
  return lines.join('\n')
}

async function toolHistory(args) {
  const code = String(args.code ?? '').trim()
  if (!code) return '请提供标的代码。'
  const days = Math.min(Math.max(Number(args.days) || 60, 10), 500)
  const period = args.period === 'week' ? 'week' : 'day'
  const bars = await market.klines(code, { days, period })
  if (bars.length === 0) return `未获取到 ${code} 的 K 线。`
  const snap = technicalSnapshot(bars)
  const tail = bars.slice(-10)
  const lines = [
    `## ${code} 近 ${bars.length} 根${period === 'week' ? '周' : '日'}K`,
    '',
    '| 日期 | 开盘 | 收盘 | 最高 | 最低 | 成交量 |',
    '| --- | --- | --- | --- | --- | --- |',
    ...tail.map(
      (k) =>
        `| ${k.date} | ${k.open ?? '-'} | ${k.close ?? '-'} | ${k.high ?? '-'} | ${k.low ?? '-'} | ${money(k.volume)} |`,
    ),
    '',
    '技术快照：',
    `- MA5 ${round(snap.ma5, 2) ?? '-'} / MA20 ${round(snap.ma20, 2) ?? '-'} / MA60 ${round(snap.ma60, 2) ?? '-'}`,
    `- RSI14 ${snap.rsi14 ? snap.rsi14.toFixed(1) : '-'} / 20日动量 ${snap.mom20 === null ? '-' : pct(snap.mom20)} / 60日动量 ${snap.mom60 === null ? '-' : pct(snap.mom60)}`,
    `- 年化波动率 ${snap.vol20 === null ? '-' : pct(snap.vol20)} / 距60日高点 ${snap.drawdown60 === null ? '-' : pct(snap.drawdown60)}`,
    `- 均线多头排列：${snap.aligned ? '是' : '否'} / 站上60日线：${snap.aboveYearLine ? '是' : '否'}`,
    '',
    `> ${DISCLAIMER}`,
  ]
  return lines.join('\n')
}

async function toolScreen(args) {
  const preset = PRESETS[args.preset] ? args.preset : 'momentum'
  const top = Math.min(Math.max(Number(args.top) || 15, 1), 50)
  const result = await screenCandidates({
    preset,
    universe: args.universe,
    top,
    pageSize: 300,
    minAmount: args.minAmount ?? 0,
    maxPe: args.maxPe ?? null,
    minTurnover: args.minTurnover ?? null,
  })
  const lines = [
    `## 筛选：${result.label}（${result.universe}）`,
    `数据源 ${result.source}，候选池 ${result.pool} 条，过滤后 ${result.total} 条，按「${result.label}」口径取前 ${result.rows.length}。`,
    '',
    '| 代码 | 名称 | 现价 | 涨跌 | 成交额 | 换手 | PE | 快评 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...result.rows.map(
      (r) =>
        `| ${r.code} | ${r.name} | ${r.price ?? '-'} | ${r.pct === null ? '-' : `${r.pct}%`} | ${money(r.amount)} | ${r.turnover === null ? '-' : `${r.turnover}%`} | ${r.pe ?? '-'} | ${r.quickScore} |`,
    ),
    '',
    '快速评分只用了横截面数据（涨跌、成交额、换手、估值），要进一步看趋势与风险，用 fin_analyze 逐个分析。',
    `> ${DISCLAIMER}`,
  ]
  return lines.join('\n')
}

function scoreLine(score) {
  if (score.total === null) return '历史数据不足，未评分。'
  const parts = Object.entries(score.parts)
    .map(([k, v]) => `${k} ${v}`)
    .join(' / ')
  return `技术面评分 **${score.total}/100**（${parts}）`
}

async function toolAnalyze(args) {
  const code = String(args.code ?? '').trim()
  if (!code) return '请提供标的代码。'
  const result = await analyze(code)
  const q = result.quote
  const s = result.snapshot
  const signal = result.signal
  const lines = [
    `## ${q.name} ${q.symbol} 分析`,
    '',
    quoteLine(q).replace(/^### .*\n/, ''),
    '',
    `**1 周信号 ${signal.score}/100** · 形态「${signal.setup === 'breakout' ? '突破跟随' : signal.setup === 'reversal' ? '超跌反弹' : '未触发'}」${signal.tags?.length ? ` · ${signal.tags.join(' / ')}` : ''}`,
    Object.entries(signal.parts)
      .map(([k, v]) => `${k} ${v}`)
      .join(' / '),
    '',
    '判断依据：',
    ...signal.setupWhy.map((r) => `- ${r}`),
  ]
  if (signal.expected && !signal.expected.insufficient) {
    const e = signal.expected
    lines.push(
      '',
      `历史同类信号 ${e.samples} 次：5 日胜率 ${(e.winRate * 100).toFixed(0)}%，中位数 ${(e.median * 100).toFixed(2)}%，最差 ${(e.worst * 100).toFixed(2)}%，最好 ${(e.best * 100).toFixed(2)}%`,
    )
  }
  if (signal.flags?.length) lines.push('', `风险标记：${signal.flags.join('；')}`)
  if (result.benchmark) {
    lines.push(
      '',
      '相对大盘：',
      `- 20 日超额收益 ${pct(result.benchmark.relative20)}（上证 20 日 ${pct(result.benchmark.indexMom20)}）`,
      `- 与上证相关性 ${result.benchmark.correlation === null ? '-' : result.benchmark.correlation.toFixed(2)}`,
    )
  }
  if (result.news?.length) {
    lines.push('', '最近资讯：', ...result.news.slice(0, 5).map((n) => `- [${n.date || '-'}] ${n.kind === 'announcement' ? '【公告】' : ''}${n.title}`))
  }
  if (!s.insufficient) {
    lines.push('', '关键价位：', `- 60 日高 ${s.high60 ?? '-'} / 60 日低 ${s.low60 ?? '-'} / 当日 ATR 占比 ${pct(s.atrPct)}`)
  }
  if (result.seriesError) lines.push('', `（历史数据获取失败：${result.seriesError}）`)
  lines.push('', `> ${DISCLAIMER}`)
  return lines.join('\n')
}

async function toolScan(args) {
  const pool = Math.min(Math.max(Number(args.pool) || 12, 4), 16)
  const { regime, results, byScore, actionable } = await scanWeekly({ pool })

  const table = (list) =>
    [
      '| 代码 | 名称 | 现价 | 涨跌 | 形态 | 质量 | 择时 | 标签 |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |',
      ...list.map(({ row, detail }) => {
        const sig = detail.signal
        const setup = sig.setup === 'breakout' ? '突破' : sig.setup === 'reversal' ? '反弹' : '未触发'
        return `| ${row.code} | ${row.name} | ${row.price ?? '-'} | ${row.pct ?? '-'}% | ${setup} | ${sig.score} | ${sig.timing} | ${(sig.tags || []).join('/') || '-'} |`
      }),
    ].join('\n')

  const lines = [
    '## 周度扫描（1 周视角）',
    `大盘：${regime.mood}，指数在 20 日线上方：${regime.indexAboveMa20 ? '是' : '否'}；扫描 ${results.length} 只。`,
    '',
  ]
  if (actionable.length) {
    lines.push(`### 可执行信号 ${actionable.length} 只`, '', table(actionable.slice(0, 6)), '')
    const e = actionable[0].detail.signal.expected
    if (e && !e.insufficient) {
      lines.push(
        `最优标的 ${actionable[0].row.name}：历史同类信号 ${e.samples} 次，5 日胜率 ${(e.winRate * 100).toFixed(0)}%，中位数 ${(e.median * 100).toFixed(2)}%。`,
        '',
      )
    }
  } else {
    lines.push('没有同时满足「形态成立 + 质量 ≥60 + 风险标记 ≤1」的标的，本周宜空仓或只持有 ETF。', '')
  }
  lines.push('### 观察池（形态未触发，按质量排序）', '', table(byScore.slice(0, 6)), '')
  lines.push(
    '形态口径：突破=贴近 20 日高点+放量+均线向上；反弹=5 日跌超 8%+RSI6 超卖+缩量。',
    `> ${DISCLAIMER}`,
  )
  return lines.join('\n')
}

async function toolNews(args) {
  const code = String(args.code ?? '').trim()
  if (!code) return '请提供标的代码。'
  const [quote] = await market.quotes([code])
  const items = await newsFor(code, { name: quote?.name, limit: 10 })
  if (items.length === 0) return `${code} 暂无资讯或公告（也可能被数据源限流）。`
  return [
    `## ${quote?.name ?? code} 资讯与公告`,
    '',
    ...items.map((n) => `- [${n.date || '-'}] ${n.kind === 'announcement' ? '【公告】' : '【新闻】'}${n.title}`),
    '',
    `> 标题来自公开接口，未做语义核实；${DISCLAIMER}`,
  ].join('\n')
}

const RISK_PRESET = {
  conservative: { preset: 'value', maxPe: 30, minAmount: 1e8, count: 3 },
  balanced: { preset: 'momentum', maxPe: 80, minAmount: 2e8, count: 5 },
  aggressive: { preset: 'growth', maxPe: null, minAmount: 5e7, count: 6 },
}

async function toolRecommend(args) {
  const risk = RISK_PRESET[args.risk] ? args.risk : 'balanced'
  const cfg = RISK_PRESET[risk]
  const count = Math.min(Math.max(Number(args.count) || cfg.count, 1), 8)

  const regime = await marketRegime()
  const screen = await screenCandidates({
    preset: cfg.preset,
    top: count * 3,
    pageSize: 300,
    minAmount: args.minAmount ?? cfg.minAmount,
    maxPe: cfg.maxPe,
  })

  const picks = []
  for (const row of screen.rows.slice(0, Math.min(count * 2, 8))) {
    try {
      const detail = await analyze(row.code)
      picks.push({ row, detail })
    } catch {
      /* 单只失败不影响整体 */
    }
  }
  picks.sort((a, b) => (b.detail.score.total ?? 0) - (a.detail.score.total ?? 0))
  const final = picks.slice(0, count)

  const lines = [
    `## ${risk === 'conservative' ? '稳健' : risk === 'aggressive' ? '进取' : '平衡'}型候选`,
    '',
    `大盘环境：${regime.mood}（${regime.indices.map((i) => `${i.name} ${i.pct ?? '-'}%`).join('，')}）`,
    '',
  ]
  if (final.length === 0) {
    lines.push('当前没有同时满足流动性与评分条件的标的，可能是数据源受限或市场整体走弱。')
  }
  final.forEach((pick, index) => {
    const q = pick.detail.quote
    const s = pick.detail.snapshot
    lines.push(
      `### ${index + 1}. ${q.name} ${q.symbol}`,
      `现价 ${q.price ?? '-'}（${q.pct ?? '-'}%），成交额 ${money(q.amount)}，PE ${q.pe ?? '-'}，技术评分 **${pick.detail.score.total ?? '-'}**`,
      `- ${pick.detail.score.reasons.join('；')}`,
      `- 均线：MA20 ${round(s.ma20, 2) ?? '-'} / MA60 ${round(s.ma60, 2) ?? '-'}，距 60 日高点 ${s.drawdown60 === null ? '-' : pct(s.drawdown60)}`,
      '',
    )
  })
  lines.push(
    '组合建议：',
    `- 单只不超过总仓位的 ${risk === 'conservative' ? '15%' : risk === 'aggressive' ? '30%' : '20%'}，先建半仓观察。`,
    '- 用 fin_portfolio 记录模拟持仓，验证节奏后再考虑实盘。',
    '',
    `> ${DISCLAIMER} 本推荐由规则化打分生成，不含基本面与新闻判断，请自行复核。`,
  )
  return lines.join('\n')
}

async function toolPortfolio(args) {
  const action = String(args.action ?? 'view')
  if (action === 'view') {
    const snap = await portfolio.snapshot()
    const lines = [
      '## 模拟盘持仓',
      '',
      `总资产 **${snap.totalAsset}**（现金 ${snap.cash} + 市值 ${snap.marketValue}）`,
      `累计盈亏 ${snap.totalPnl}（${pct(snap.totalPnlPct)}），今日盈亏 ${snap.dayPnl}`,
      '',
    ]
    if (snap.positions.length === 0) {
      lines.push('当前空仓。可以用 action=buy 建仓，例如 {"action":"buy","code":"510300","shares":1000}。')
    } else {
      lines.push(
        '| 代码 | 名称 | 股数 | 成本 | 现价 | 市值 | 盈亏 | 盈亏率 |',
        '| --- | --- | --- | --- | --- | --- | --- | --- |',
        ...snap.positions.map(
          (p) =>
            `| ${p.code} | ${p.name} | ${p.shares} | ${p.avgCost} | ${p.price ?? '-'} | ${money(p.marketValue)} | ${p.pnl ?? '-'} | ${p.pnlPct === null ? '-' : pct(p.pnlPct)} |`,
        ),
      )
    }
    if (snap.orders.length) {
      lines.push('', '最近委托：', orderTable(snap.orders.slice(0, 5)))
    }
    return lines.join('\n')
  }

  if (action === 'reset') {
    const cash = Number(args.cash) || 100000
    const state = await portfolio.reset(cash)
    return `模拟盘已重置，初始资金 ${state.cash} 元。`
  }
  if (action === 'deposit') {
    const amount = Number(args.cash ?? args.amount)
    if (!amount) return '请提供入金金额 cash。'
    const state = await portfolio.deposit(amount)
    return `已入金 ${amount} 元，当前可用 ${round(state.cash, 2)} 元。`
  }
  if (action === 'buy' || action === 'sell') {
    const code = String(args.code ?? '').trim()
    const shares = Number(args.shares)
    if (!code || !shares) return '请提供 code 与 shares。'
    const record = await portfolio.placeOrder({
      side: action,
      code,
      shares,
      price: args.price,
      note: args.note,
    })
    return [
      `## ${action === 'buy' ? '买入' : '卖出'}成交（模拟）`,
      `- ${record.name} ${record.code} ${record.shares} 股 @ ${record.price}`,
      `- 金额 ${record.amount}，费用 ${record.fee}`,
      `- 委托号 ${record.id}`,
    ].join('\n')
  }
  if (action === 'ticket') {
    const orders = await portfolio.listOrders(20)
    const open = orders.filter((o) => o.status === 'pending')
    const list = open.length ? open : orders.slice(0, 10)
    if (list.length === 0) return '还没有可导出的委托。'
    return ['## 委托清单（可照抄到券商 App）', '', portfolio.orderTicket(list), '', '下单前请自行核对价格与数量。'].join(
      '\n',
    )
  }
  return `不支持的 action：${action}`
}

function orderTable(orders) {
  const lines = [
    '| 时间 | 方向 | 代码 | 名称 | 股数 | 价格 | 费用 | 状态 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const o of orders) {
    lines.push(
      `| ${String(o.createdAt).slice(5, 16).replace('T', ' ')} | ${o.side === 'buy' ? '买入' : '卖出'} | ${o.code} | ${o.name ?? ''} | ${o.shares} | ${o.price} | ${o.fee} | ${o.status} |`,
    )
  }
  return lines.join('\n')
}

async function toolWatchlist(args) {
  const action = String(args.action ?? 'list')
  if (action === 'add') {
    const result = await watchlist.add(args.codes ?? [])
    return `已加入自选：${result.added.join('、') || '（都已存在）'}\n当前自选：${result.codes.join('、') || '空'}`
  }
  if (action === 'remove') {
    const result = await watchlist.remove(args.codes ?? [])
    return `已移除。当前自选：${result.codes.join('、') || '空'}`
  }
  const rows = await watchlist.listWithQuotes()
  if (rows.length === 0) return '自选为空，用 {"action":"add","codes":["600519"]} 添加。'
  return [
    '## 自选行情',
    '',
    '| 代码 | 名称 | 现价 | 涨跌 | 成交额 |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map(
      (r) =>
        `| ${r.code ?? r.symbol} | ${r.name ?? ''} | ${r.price ?? '-'} | ${r.pct === null || r.pct === undefined ? '-' : `${r.pct}%`} | ${money(r.amount)} |`,
    ),
  ].join('\n')
}

async function toolBacktest(args) {
  const code = String(args.code ?? '').trim()
  if (!code) return '请提供回测标的代码。'
  const days = Math.min(Math.max(Number(args.days) || 250, 60), 800)
  const fast = Math.min(Math.max(Number(args.fast) || 5, 2), 60)
  const slow = Math.min(Math.max(Number(args.slow) || 20, fast + 1), 250)
  const bars = await market.klines(code, { days })
  const result = backtestMa(bars, { fast, slow, feeRate: Number(args.feeRate) || 0.0015 })
  return [
    `## ${code} 双均线回测（MA${fast}/MA${slow}）`,
    `区间 ${result.start} ~ ${result.end}，共 ${result.bars} 根 K 线。`,
    '',
    '| 指标 | 数值 |',
    '| --- | --- |',
    `| 累计收益 | ${pct(result.totalReturn)} |`,
    `| 年化收益 | ${pct(result.annualized)} |`,
    `| 最大回撤 | ${pct(result.maxDrawdown)} |`,
    `| 夏普 | ${result.sharpe === null ? '-' : result.sharpe.toFixed(2)} |`,
    `| 交易次数 | ${result.trades} |`,
    `| 胜率 | ${result.winRate === null ? '-' : pct(result.winRate)} |`,
    '',
    `> 仅用于验证规则，未计入滑点、停牌与分红；${DISCLAIMER}`,
  ].join('\n')
}

/* ---------------------------------------------------------------- 注册 */

const output = {
  schema: { type: 'string' },
  render(_args, value) {
    return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }]
  },
}

const definitions = [
  {
    name: 'fin_quote',
    description:
      '查询 A 股、ETF、港股、场外基金的实时行情：现价、涨跌幅、成交额、换手率、PE/PB、市值、主力净流入。可一次查询多个标的。',
    parameters: {
      type: 'object',
      properties: {
        codes: {
          type: 'array',
          items: { type: 'string' },
          description: '标的代码，支持 600519、600519.SH、sh600519、00700.HK、510300、F000001（场外基金）。',
        },
      },
      required: ['codes'],
    },
    execute: (args) => toolQuote(args),
  },
  {
    name: 'fin_history',
    description: '查询标的的历史 K 线（日/周），返回最近 10 根明细与技术快照（均线、RSI、动量、波动率、回撤）。',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: '标的代码。' },
        days: { type: 'number', description: '取最近多少根，默认 60，范围 10~500。' },
        period: { type: 'string', enum: ['day', 'week'], description: 'K 线周期，默认 day。' },
      },
      required: ['code'],
    },
    execute: (args) => toolHistory(args),
  },
  {
    name: 'fin_screen',
    description:
      '按预设从全市场（A 股 5000+、ETF、港股）筛选候选：动量强势、低估值、交投活跃、主力流入、60 日强势、ETF、港股。按该口径排序返回，并附同页横截面快评。',
    parameters: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          enum: ['momentum', 'value', 'active', 'flow', 'growth', 'etf', 'hk'],
          description: '筛选预设，默认 momentum。',
        },
        universe: { type: 'string', description: '覆盖预设的市场范围：a / sh / sz / cyb / kcb / bj / etf / hk。' },
        top: { type: 'number', description: '返回条数，默认 15，最大 50。' },
        minAmount: { type: 'number', description: '最小成交额（元），例如 100000000 表示 1 亿。' },
        maxPe: { type: 'number', description: '市盈率上限；0 或负值会被过滤。' },
        minTurnover: { type: 'number', description: '最小换手率（百分数，如 3 表示 3%）。' },
      },
    },
    execute: (args) => toolScreen(args),
  },
  {
    name: 'fin_analyze',
    description:
      '对单个标的做深度分析：实时行情 + 250 日 K 线技术面 + 0~100 量化评分（动量/趋势/RSI/波动/回撤/量能）+ 相对上证强弱 + 关键价位。',
    parameters: {
      type: 'object',
      properties: { code: { type: 'string', description: '标的代码。' } },
      required: ['code'],
    },
    execute: (args) => toolAnalyze(args),
  },
  {
    name: 'fin_scan',
    description:
      '按 1 周视角扫描：从动量/活跃候选里逐只算「形态 + 质量分 + 择时分」，挑出形态成立且质量达标的可执行信号，并给出历史同类信号后的 5 日胜率。',
    parameters: {
      type: 'object',
      properties: {
        pool: { type: 'number', description: '扫描的候选数量，默认 12，最大 16。数量越大越慢（每只需拉 250 日 K 线）。' },
      },
    },
    execute: (args) => toolScan(args),
  },
  {
    name: 'fin_news',
    description: '查询单个标的的最近新闻与公告标题（东财资讯搜索 + 公告中心），用于判断消息面是否有催化或风险。',
    parameters: {
      type: 'object',
      properties: { code: { type: 'string', description: '标的代码。' } },
      required: ['code'],
    },
    execute: (args) => toolNews(args),
  },
  {
    name: 'fin_recommend',
    description:
      '结合大盘环境、横截面筛选与个股技术评分，给出可能感兴趣的候选股与仓位建议。按风险偏好选择筛选口径。',
    parameters: {
      type: 'object',
      properties: {
        risk: {
          type: 'string',
          enum: ['conservative', 'balanced', 'aggressive'],
          description: '风险偏好，默认 balanced；conservative 偏低估值大盘，aggressive 偏 60 日强势。',
        },
        count: { type: 'number', description: '候选数量，默认 5，最大 8。' },
        minAmount: { type: 'number', description: '最小成交额（元）。' },
      },
    },
    execute: (args) => toolRecommend(args),
  },
  {
    name: 'fin_portfolio',
    description:
      '模拟盘操作：查看持仓与盈亏、买入/卖出（按最新价撮合，含佣金印花税）、重置或入金、生成可照抄到券商 App 的委托清单。真实下单未启用。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['view', 'buy', 'sell', 'reset', 'deposit', 'ticket'],
          description: 'view 查看；buy/sell 需要 code 与 shares；reset 需要 cash；deposit 需要 cash；ticket 导出委托清单。',
        },
        code: { type: 'string', description: '标的代码，buy/sell 时必填。' },
        shares: { type: 'number', description: '股数，需为 100 的整数倍。' },
        price: { type: 'number', description: '限价；省略则按最新价成交。' },
        cash: { type: 'number', description: 'reset 的初始资金或 deposit 的入金金额。' },
        note: { type: 'string', description: '备注，记录到委托单。' },
      },
      required: ['action'],
    },
    execute: (args) => toolPortfolio(args),
  },
  {
    name: 'fin_watchlist',
    description: '自选池：查看带行情的自选、添加、移除。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'add', 'remove'], description: '默认 list。' },
        codes: { type: 'array', items: { type: 'string' }, description: 'add/remove 时的标的代码列表。' },
      },
    },
    execute: (args) => toolWatchlist(args),
  },
  {
    name: 'fin_backtest',
    description: '对单个标的做双均线策略回测，输出累计/年化收益、最大回撤、夏普、交易次数与胜率。',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: '标的代码。' },
        fast: { type: 'number', description: '快线周期，默认 5。' },
        slow: { type: 'number', description: '慢线周期，默认 20，必须大于 fast。' },
        days: { type: 'number', description: '回测 K 线根数，默认 250。' },
        feeRate: { type: 'number', description: '单边费率，默认 0.0015。' },
      },
      required: ['code'],
    },
    execute: (args) => toolBacktest(args),
  },
]

/** 注册全部工具 */
export function registerTools(tools) {
  return definitions.map((definition) =>
    tools.register({ ...definition, output }, { when: () => true }),
  )
}

export { listBrokers }
