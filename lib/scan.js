/** 周度扫描：把「候选池 → 逐只算形态与分数」这一步抽出来，工具和定时脚本共用。 */
import { analyze, marketRegime, screenCandidates } from './quant.js'
import { liteFactors } from './scoring.js'
import { annualVol } from './indicators.js'

const PRESETS = ['momentum', 'active', 'value']

/** 20 日年化波动（用于 R-012 尖峰过滤） */
function vol20Of(klines) {
  const rows = (klines || []).filter((k) => Number.isFinite(k.close))
  if (rows.length < 21) return null
  const rets = []
  for (let i = rows.length - 20; i < rows.length; i += 1) rets.push(rows[i].close / rows[i - 1].close - 1)
  return annualVol(rets, 250)
}

/** 截面 z 标准化（缺失值按 0 处理，少于 2 个有效值返回全 0） */
function zScores(values) {
  const valid = values.filter((v) => v !== null && v !== undefined && Number.isFinite(v))
  if (valid.length < 2) return values.map(() => 0)
  const m = valid.reduce((a, b) => a + b, 0) / valid.length
  const sd = Math.sqrt(valid.reduce((a, b) => a + (b - m) ** 2, 0) / valid.length) || 1
  return values.map((v) => (v === null || v === undefined || !Number.isFinite(v) ? 0 : (v - m) / sd))
}

export async function scanWeekly({ pool = 12, presets = PRESETS, withNews = false } = {}) {
  const regime = await marketRegime()
  const perPreset = Math.max(3, Math.ceil((pool * 2) / presets.length))
  const seen = new Set()
  const candidates = []

  for (const preset of presets) {
    try {
      const result = await screenCandidates({ preset, top: perPreset, pageSize: 300 })
      for (const row of result.rows) {
        if (seen.has(row.code)) continue
        // 当天已经涨停/接近涨停的票不参与 1 周信号：次日缺口风险不可控
        if (row.pct !== null && Math.abs(row.pct) >= 9) continue
        if (!row.price) continue
        seen.add(row.code)
        candidates.push(row)
      }
    } catch {
      /* 单个预设失败不影响整体 */
    }
  }

  const results = []
  for (const row of candidates.slice(0, pool)) {
    try {
      const detail = await analyze(row.code, { regime, news: withNews })
      results.push({ row, detail })
    } catch {
      /* 跳过取数失败的标的 */
    }
  }

  const byScore = [...results].sort((a, b) => b.detail.signal.score - a.detail.signal.score)

  // v2-lite 排序（R-016）：只做 breakout；R-012 尖峰过滤；三因子截面 z 排序
  // 同时记录每个被扫到标的的结论（合格 / 不合格原因），供盘前报告使用
  const items = results.map(({ row, detail }) => {
    const s = detail.signal.structure
    const setup = detail.signal.setup
    const f = liteFactors(s)
    const vol20 = vol20Of(detail.klines)
    let reason = null
    if (setup !== 'breakout') {
      reason = `形态未成立（${setup === 'none' ? '无标准形态' : setup}）`
    } else if (detail.quote.pct !== null && detail.quote.pct !== undefined && detail.quote.pct >= 3) {
      // R-014（2026-12-31 扩展）：新开仓也不追当日涨幅 ≥3% 的票
      reason = `当日涨幅 ${detail.quote.pct.toFixed(1)}% ≥ 3%（R-014 不追高）`
    } else if (f?.distMa20 !== null && f?.distMa20 !== undefined && f.distMa20 > 0.15) {
      reason = `偏离 MA20 ${(f.distMa20 * 100).toFixed(1)}% > 15%（R-012）`
    } else if (vol20 !== null && vol20 > 0.6) {
      reason = `20日年化波动 ${(vol20 * 100).toFixed(0)}% > 60%（R-012）`
    }
    return { code: row.code, name: row.name, setup, f, vol20, reason }
  })

  const passing = items.filter((x) => !x.reason)
  const zHigh = zScores(passing.map((x) => x.f.distHigh20))
  const zRsi = zScores(passing.map((x) => x.f.rsi14))
  const zAtr = zScores(passing.map((x) => x.f.atrPct))
  const lite = passing
    .map((x, i) => ({
      code: x.code,
      name: x.name,
      composite: Math.round((zHigh[i] + zRsi[i] - zAtr[i]) * 100) / 100,
      factors: x.f,
      vol20: x.vol20,
    }))
    .sort((a, b) => b.composite - a.composite)

  const rejected = items
    .filter((x) => x.reason)
    .map((x) => ({ code: x.code, name: x.name, setup: x.setup, reason: x.reason }))

  return {
    regime,
    results,
    byScore,
    lite,
    rejected,
    scanned: results.length,
    candidates: candidates.length,
    actionable: byScore.filter((x) => x.detail.signal.actionable),
  }
}
