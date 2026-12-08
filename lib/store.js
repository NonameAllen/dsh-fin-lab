/** 本地 JSON 存储：自选、模拟盘、交易流水。 */
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/**
 * 候选数据目录，按优先级：
 *   1. FINLAB_DATA_DIR（显式指定）
 *   2. <DSH_PROFILE_DIR>/state/fin-lab
 *   3. <DSH_HOME>/profiles/<DSH_PROFILE>/state/fin-lab
 *   4. ~/.dsh-fin-lab
 *
 * Host 进程和外部脚本看到的 DSH_* 环境变量可能不一致，若各自按 env 落盘会出现
 * 「面板空仓、脚本有持仓」的分裂。因此以「已存在且最新的 portfolio.json 所在目录」
 * 为准，保证同一个 DSH profile 里只有一个账户。
 */
function candidateDirs() {
  const list = []
  if (process.env.FINLAB_DATA_DIR) list.push(process.env.FINLAB_DATA_DIR)
  if (process.env.DSH_PROFILE_DIR) list.push(path.join(process.env.DSH_PROFILE_DIR, 'state', 'fin-lab'))
  if (process.env.DSH_HOME && process.env.DSH_PROFILE) {
    list.push(path.join(process.env.DSH_HOME, 'profiles', process.env.DSH_PROFILE, 'state', 'fin-lab'))
  }
  list.push(path.join(os.homedir(), '.dsh-fin-lab'))
  return [...new Set(list.filter(Boolean))]
}

function mtimeOf(file) {
  try {
    return fs.statSync(file).mtimeMs
  } catch {
    return 0
  }
}

let cachedDir = null

export function dataDir() {
  if (cachedDir) return cachedDir
  const dirs = candidateDirs()
  const ranked = dirs
    .map((dir) => ({ dir, m: mtimeOf(path.join(dir, 'portfolio.json')) }))
    .sort((a, b) => b.m - a.m)
  if (ranked[0] && ranked[0].m > 0) {
    cachedDir = ranked[0].dir
  } else {
    cachedDir = dirs.find((dir) => fs.existsSync(path.dirname(dir))) ?? dirs[dirs.length - 1]
  }
  return cachedDir
}

/** 写一份运行信息，便于确认 Host 实际用的是哪个目录 */
export function runtimeInfo() {
  return {
    dataDir: dataDir(),
    candidates: candidateDirs(),
    profile: process.env.DSH_PROFILE ?? null,
    profileDir: process.env.DSH_PROFILE_DIR ?? null,
    home: process.env.DSH_HOME ?? null,
    pid: process.pid,
  }
}

export async function writeRuntimeProbe() {
  try {
    const dir = dataDir()
    await fsp.mkdir(dir, { recursive: true })
    await fsp.writeFile(
      path.join(dir, 'runtime.json'),
      JSON.stringify({ ...runtimeInfo(), at: new Date().toISOString() }, null, 2),
      'utf8',
    )
  } catch {
    /* 诊断文件写不进去不影响主流程 */
  }
}

function file(name) {
  return path.join(dataDir(), `${name}.json`)
}

export async function readJson(name, fallback) {
  try {
    const raw = await fsp.readFile(file(name), 'utf8')
    const parsed = JSON.parse(raw)
    return parsed ?? fallback
  } catch (error) {
    if (error.code === 'ENOENT') return fallback
    if (error instanceof SyntaxError) return fallback
    throw error
  }
}

export async function writeJson(name, value) {
  const dir = dataDir()
  await fsp.mkdir(dir, { recursive: true })
  const target = file(name)
  const tmp = `${target}.${process.pid}.tmp`
  await fsp.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
  await fsp.rename(tmp, target)
  return target
}

export async function updateJson(name, fallback, mutate) {
  const current = await readJson(name, fallback)
  const next = (await mutate(current)) ?? current
  await writeJson(name, next)
  return next
}

export async function ensureDir() {
  await fsp.mkdir(dataDir(), { recursive: true })
  return dataDir()
}
