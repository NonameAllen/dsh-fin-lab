/** 本地 JSON 存储：自选、模拟盘、交易流水。 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const DEFAULT_DIR = path.join(os.homedir(), '.dsh-fin-lab')

/** 数据目录：优先放在当前 DSH profile 下，便于随 profile 备份 */
export function dataDir() {
  const profile = process.env.DSH_PROFILE_DIR
  if (profile) return path.join(profile, 'state', 'fin-lab')
  return DEFAULT_DIR
}

function file(name) {
  return path.join(dataDir(), `${name}.json`)
}

export async function readJson(name, fallback) {
  try {
    const raw = await fs.readFile(file(name), 'utf8')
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
  await fs.mkdir(dir, { recursive: true })
  const target = file(name)
  const tmp = `${target}.${process.pid}.tmp`
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
  await fs.rename(tmp, target)
  return target
}

export async function updateJson(name, fallback, mutate) {
  const current = await readJson(name, fallback)
  const next = (await mutate(current)) ?? current
  await writeJson(name, next)
  return next
}

export async function ensureDir() {
  await fs.mkdir(dataDir(), { recursive: true })
  return dataDir()
}
