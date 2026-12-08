/** 周度扫描：把「候选池 → 逐只算形态与分数」这一步抽出来，工具和定时脚本共用。 */
import { analyze, marketRegime, screenCandidates } from './quant.js'

const PRESETS = ['momentum', 'active']

export async function scanWeekly({ pool = 12, presets = PRESETS, withNews = false } = {}) {
  const regime = await marketRegime()
  const perPreset = Math.max(2, Math.ceil(pool / presets.length))
  const seen = new Set()
  const candidates = []

  for (const preset of presets) {
    try {
      const result = await screenCandidates({ preset, top: perPreset, pageSize: 300 })
      for (const row of result.rows) {
        if (seen.has(row.code)) continue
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
  return {
    regime,
    results,
    byScore,
    actionable: byScore.filter((x) => x.detail.signal.actionable),
  }
}
