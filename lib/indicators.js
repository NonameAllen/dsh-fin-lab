/** 纯函数技术指标，无外部依赖，便于单元测试。全部返回与输入等长的数组（不足期为 null）。 */

export function sma(values, period) {
  const out = new Array(values.length).fill(null)
  let sum = 0
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i]
    if (i >= period) sum -= values[i - period]
    if (i >= period - 1) out[i] = sum / period
  }
  return out
}

export function ema(values, period) {
  const out = new Array(values.length).fill(null)
  if (values.length === 0) return out
  const k = 2 / (period + 1)
  let prev = values[0]
  for (let i = 0; i < values.length; i += 1) {
    prev = i === 0 ? values[0] : values[i] * k + prev * (1 - k)
    if (i >= period - 1) out[i] = prev
  }
  return out
}

export function rsi(values, period = 14) {
  const out = new Array(values.length).fill(null)
  if (values.length <= period) return out
  let gain = 0
  let loss = 0
  for (let i = 1; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1]
    const up = Math.max(diff, 0)
    const down = Math.max(-diff, 0)
    if (i <= period) {
      gain += up
      loss += down
      if (i === period) {
        gain /= period
        loss /= period
        out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss)
      }
    } else {
      gain = (gain * (period - 1) + up) / period
      loss = (loss * (period - 1) + down) / period
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss)
    }
  }
  return out
}

export function trueRange(highs, lows, closes) {
  const out = new Array(closes.length).fill(null)
  for (let i = 0; i < closes.length; i += 1) {
    if (i === 0) {
      out[i] = highs[i] - lows[i]
    } else {
      out[i] = Math.max(
        highs[i] - lows[i],
        Math.abs(highs[i] - closes[i - 1]),
        Math.abs(lows[i] - closes[i - 1]),
      )
    }
  }
  return out
}

export function atr(highs, lows, closes, period = 14) {
  const tr = trueRange(highs, lows, closes)
  const out = new Array(closes.length).fill(null)
  let prev = null
  for (let i = 0; i < tr.length; i += 1) {
    if (i < period - 1) continue
    if (i === period - 1) {
      let sum = 0
      for (let j = 0; j <= i; j += 1) sum += tr[j]
      prev = sum / period
    } else {
      prev = (prev * (period - 1) + tr[i]) / period
    }
    out[i] = prev
  }
  return out
}

export function stdev(values, period, sample = true) {
  const out = new Array(values.length).fill(null)
  for (let i = period - 1; i < values.length; i += 1) {
    let mean = 0
    for (let j = i - period + 1; j <= i; j += 1) mean += values[j]
    mean /= period
    let acc = 0
    for (let j = i - period + 1; j <= i; j += 1) acc += (values[j] - mean) ** 2
    out[i] = Math.sqrt(acc / (sample ? period - 1 : period))
  }
  return out
}

/** 日收益率序列，首项为 null */
export function returns(values) {
  return values.map((v, i) => {
    if (i === 0) return null
    const prev = values[i - 1]
    if (!prev) return null
    return v / prev - 1
  })
}

/** 净值最大回撤（返回负数，例如 -0.23 表示 -23%） */
export function maxDrawdown(equity) {
  let peak = -Infinity
  let worst = 0
  for (const value of equity) {
    if (value > peak) peak = value
    if (peak > 0) worst = Math.min(worst, value / peak - 1)
  }
  return worst
}

/** 年化波动率 */
export function annualVol(dailyReturns, periods = 252) {
  const clean = dailyReturns.filter((r) => r !== null && Number.isFinite(r))
  if (clean.length < 2) return null
  const mean = clean.reduce((a, b) => a + b, 0) / clean.length
  const variance = clean.reduce((a, b) => a + (b - mean) ** 2, 0) / (clean.length - 1)
  return Math.sqrt(variance) * Math.sqrt(periods)
}

/** 夏普比率（rf 为年化无风险利率） */
export function sharpe(dailyReturns, rf = 0.02, periods = 252) {
  const clean = dailyReturns.filter((r) => r !== null && Number.isFinite(r))
  if (clean.length < 2) return null
  const mean = clean.reduce((a, b) => a + b, 0) / clean.length
  const std = Math.sqrt(clean.reduce((a, b) => a + (b - mean) ** 2, 0) / (clean.length - 1))
  if (std === 0) return null
  return ((mean * periods - rf) / (std * Math.sqrt(periods)))
}

export function annualizedReturn(totalReturn, tradingDays, periods = 252) {
  if (tradingDays <= 0) return null
  if (totalReturn <= -1) return -1
  return (1 + totalReturn) ** (periods / tradingDays) - 1
}

export function correlation(a, b) {
  const pairs = []
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    if (Number.isFinite(a[i]) && Number.isFinite(b[i])) pairs.push([a[i], b[i]])
  }
  if (pairs.length < 3) return null
  const ma = pairs.reduce((s, p) => s + p[0], 0) / pairs.length
  const mb = pairs.reduce((s, p) => s + p[1], 0) / pairs.length
  let num = 0
  let da = 0
  let db = 0
  for (const [x, y] of pairs) {
    num += (x - ma) * (y - mb)
    da += (x - ma) ** 2
    db += (y - mb) ** 2
  }
  if (da === 0 || db === 0) return null
  return num / Math.sqrt(da * db)
}

/** 数值在序列中的分位（0~1，越大表示越靠前） */
export function percentileRank(values, value) {
  const clean = values.filter((v) => Number.isFinite(v))
  if (clean.length === 0 || !Number.isFinite(value)) return null
  const below = clean.filter((v) => v < value).length
  return below / clean.length
}

export function highest(values, period) {
  const out = new Array(values.length).fill(null)
  for (let i = period - 1; i < values.length; i += 1) {
    let max = -Infinity
    for (let j = i - period + 1; j <= i; j += 1) max = Math.max(max, values[j])
    out[i] = max
  }
  return out
}

export function lowest(values, period) {
  const out = new Array(values.length).fill(null)
  for (let i = period - 1; i < values.length; i += 1) {
    let min = Infinity
    for (let j = i - period + 1; j <= i; j += 1) min = Math.min(min, values[j])
    out[i] = min
  }
  return out
}

export function clamp(value, min = 0, max = 1) {
  if (!Number.isFinite(value)) return null
  return Math.min(max, Math.max(min, value))
}
