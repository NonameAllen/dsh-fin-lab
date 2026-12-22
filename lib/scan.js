/** 周度扫描：把「候选池 → 逐只算形态与分数」这一步抽出来，工具和定时脚本共用。 */
import { analyze, marketRegime, screenCandidates } from './quant.js'
import { liteFactors } from './scoring.js'

const PRESETS = ['momentum', 'active', 'value']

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

  // v2-lite 排序（R-016 修订版）：仅 breakout，按 distHigh20 + rsi14 - atrPct 的截面 z 排序
  const breakout = results
    .filter(({ detail }) => detail.signal.setup === 'breakout' && detail.signal.structure)
    .map(({ row, detail }) => ({ row, detail, f: liteFactors(detail.signal.structure) }))
    // R-012 尖峰过滤：偏离 MA20 > 15% 的突破票不进入排序
    .filter((x) => (x.f.distMa20 ?? 0) <= 0.15)
  const zHigh = zScores(breakout.map((x) => x.f.distHigh20))
  const zRsi = zScores(breakout.map((x) => x.f.rsi14))
  const zAtr = zScores(breakout.map((x) => x.f.atrPct))
  const lite = breakout
    .map((x, i) => ({
      code: x.row.code,
      name: x.row.name,
      composite: Math.round((zHigh[i] + zRsi[i] - zAtr[i]) * 100) / 100,
      factors: x.f,
    }))
    .sort((a, b) => b.composite - a.composite)

  return {
    regime,
    results,
    byScore,
    lite,
    scanned: results.length,
    candidates: candidates.length,
    actionable: byScore.filter((x) => x.detail.signal.actionable),
  }
}
