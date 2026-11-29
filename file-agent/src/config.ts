import path from 'node:path'
import {createHash} from 'node:crypto'
export type Config = {
  storageRoot: string; quarantineRoot: string; logRoot: string; key: string; port: number;
  maxUploadBytes: number; maxActiveUploads: number; minFreeBytes: number;
  shutdownMs: number; logMaxBytes: number; logKeep: number;
}
export function configurationId(config: Config): string {
  const {key: _secret, ...publicConfig} = config
  return createHash('sha256').update(JSON.stringify(publicConfig)).digest('hex')
}
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const directory = (name: string) => {
    const value = env[name];
    if (!value || !path.isAbsolute(value) || /^[\\/]{2}/.test(value) || value.includes('\0')) throw new Error(`Invalid ${name}`)
    const normalized = path.resolve(value)
    if (normalized === path.parse(normalized).root) throw new Error(`Dedicated directory required: ${name}`)
    return normalized
  }
  const integer = (name: string, fallback: number, min: number, max: number) => {
    const raw = env[name] ?? String(fallback)
    if (!/^\d+$/.test(raw)) throw new Error(`Invalid ${name}`)
    const value = Number(raw)
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`Invalid ${name}`)
    return value
  }
  const key = env.FILE_AGENT_HMAC_KEY ?? ''
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error('FILE_AGENT_HMAC_KEY must be 32 random bytes encoded as hex')
  const roots = ['FILE_AGENT_STORAGE_ROOT', 'FILE_AGENT_QUARANTINE_ROOT', 'FILE_AGENT_LOG_ROOT'].map(directory)
  for (let i = 0; i < roots.length; i++) for (let j = i + 1; j < roots.length; j++) {
    const a = roots[i].toLowerCase(), b = roots[j].toLowerCase()
    if (a === b || a.startsWith(b + path.sep) || b.startsWith(a + path.sep)) throw new Error('Agent directories must be disjoint')
  }
  return {
    storageRoot: roots[0], quarantineRoot: roots[1], logRoot: roots[2], key,
    port: integer('FILE_AGENT_PORT', 8793, 1, 65535),
    maxUploadBytes: integer('FILE_AGENT_MAX_UPLOAD_BYTES', 64 * 1024 ** 2, 1, 1024 ** 3),
    maxActiveUploads: integer('FILE_AGENT_MAX_ACTIVE_UPLOADS', 4, 1, 32),
    minFreeBytes: integer('FILE_AGENT_MIN_FREE_BYTES', 1024 ** 3, 0, Number.MAX_SAFE_INTEGER),
    shutdownMs: integer('FILE_AGENT_SHUTDOWN_MS', 30000, 100, 60000),
    logMaxBytes: integer('FILE_AGENT_LOG_MAX_BYTES', 5 * 1024 ** 2, 1024, 100 * 1024 ** 2),
    logKeep: integer('FILE_AGENT_LOG_KEEP', 5, 1, 20),
  }
}
