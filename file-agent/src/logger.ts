import {appendFileSync, existsSync, lstatSync, renameSync, unlinkSync} from 'node:fs'
import path from 'node:path'
import type {Config} from './config.js'
// Fields are allowlisted by construction. Never serialize requests, headers or errors.
export type LogEvent = {event: 'started' | 'request' | 'stopping' | 'stopped' | 'fatal'; requestId?: string; status?: number; durationMs?: number}
export function createLogger(config: Config) {
  const file = path.join(config.logRoot, 'agent.jsonl')
  const safe = (target: string) => {
    let st
    try { st = lstatSync(target) }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error }
    if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1) throw new Error('Unsafe log file')
  }
  return (event: LogEvent) => {
    safe(file)
    if (existsSync(file) && lstatSync(file).size >= config.logMaxBytes) {
      const last = `${file}.${config.logKeep}`; safe(last)
      if (existsSync(last)) unlinkSync(last)
      for (let i = config.logKeep - 1; i >= 1; i--) {
        const source = `${file}.${i}`, target = `${file}.${i + 1}`; safe(source); safe(target)
        if (existsSync(source)) renameSync(source, target)
      }
      renameSync(file, `${file}.1`)
    }
    const entry = {at: new Date().toISOString(), event: event.event, requestId: event.requestId, status: event.status, durationMs: event.durationMs}
    appendFileSync(file, JSON.stringify(entry) + '\n', {mode: 0o600})
  }
}
