import path from 'node:path'
import {lstat, realpath, mkdir} from 'node:fs/promises'
export class AgentError extends Error {
  constructor(public code: string, public status = 400) { super(code) }
}
export function objectId(value: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)) throw new AgentError('invalid_object_id')
  return value
}
// Check every existing ancestor, including ancestors above the configured root.
// Windows junctions are reported as symbolic links by Node lstat.
export async function plainDirectory(directory: string): Promise<void> {
  const resolved = path.resolve(directory), base = path.parse(resolved).root
  let current = base
  for (const part of path.relative(base, resolved).split(path.sep).filter(Boolean)) {
    current = path.join(current, part)
    const st = await lstat(current)
    if (st.isSymbolicLink() || !st.isDirectory()) throw new AgentError('unsafe_directory', 503)
    const actual = await realpath(current)
    if (path.relative(current, actual) !== '') throw new AgentError('redirected_directory', 503)
  }
}
export async function shard(root: string, id: string, create = false): Promise<string> {
  objectId(id); await plainDirectory(root)
  let current = root
  for (const part of [id.slice(0, 2), id.slice(2, 4)]) {
    current = path.join(current, part)
    if (create) await mkdir(current).catch(error => { if (error.code !== 'EEXIST') throw error })
    await plainDirectory(current)
  }
  return current
}
