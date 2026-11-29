import {createHash, randomUUID} from 'node:crypto'
import {constants} from 'node:fs'
import {lstat, open, mkdir, rename, unlink, rmdir, statfs, readFile} from 'node:fs/promises'
import path from 'node:path'
import type {Config} from './config.js'
import {AgentError, objectId, plainDirectory, shard} from './paths.js'

export type Receipt = {id: string; bytes: number; sha256: string; state: 'quarantined'}
export class ObjectStore {
  private uploading = new Set<string>()
  constructor(readonly config: Config) {}
  get activeUploads() { return this.uploading.size }
  async initialize() {
    for (const root of [this.config.storageRoot, this.config.quarantineRoot, this.config.logRoot]) await plainDirectory(root)
  }
  async disk(root: string) {
    await plainDirectory(root)
    const disk = await statfs(root, {bigint: true})
    return {totalBytes: String(disk.blocks * disk.bsize), usedBytes: String((disk.blocks - disk.bfree) * disk.bsize),
      freeBytes: String(disk.bavail * disk.bsize)}
  }
  async health() {
    const volumes: Record<string, unknown> = {}; let offline = false, degraded = false
    for (const [label, root] of [['storage', this.config.storageRoot], ['quarantine', this.config.quarantineRoot]]) {
      let probe: string | undefined
      try {
        const disk = await this.disk(root)
        probe = path.join(root, `.health-${randomUUID()}`)
        const handle = await open(probe, 'wx+', 0o600)
        try {
          await handle.writeFile('nilelink-health'); await handle.sync()
          const bytes = Buffer.alloc(15); await handle.read(bytes, 0, 15, 0)
          if (bytes.toString() !== 'nilelink-health') throw new Error('Probe mismatch')
        } finally { await handle.close() }
        await unlink(probe); probe = undefined
        const lowSpace = BigInt(disk.freeBytes) < BigInt(this.config.minFreeBytes)
        degraded ||= lowSpace; volumes[label] = {...disk, readable: true, writable: true, lowSpace}
      } catch {
        offline = true; volumes[label] = {readable: false, writable: false, error: 'storage_probe_failed'}
      } finally { if (probe) await unlink(probe).catch(() => {}) }
    }
    return {status: offline ? 'Offline' : degraded ? 'Degraded' : 'Online', volumes, activeUploads: this.activeUploads}
  }
  async receive(id: string, body: AsyncIterable<Uint8Array>, expectedHash: string, expectedBytes: number): Promise<Receipt> {
    objectId(id)
    if (expectedBytes < 1 || expectedBytes > this.config.maxUploadBytes) throw new AgentError('upload_too_large', 413)
    if (this.uploading.size >= this.config.maxActiveUploads) throw new AgentError('upload_capacity', 503)
    if (this.uploading.has(id)) throw new AgentError('upload_busy', 409)
    this.uploading.add(id)
    let temporary: string | undefined
    try {
      const disk = await this.disk(this.config.quarantineRoot)
      if (BigInt(disk.freeBytes) < BigInt(this.config.minFreeBytes) + BigInt(expectedBytes)) throw new AgentError('insufficient_storage', 507)
      const parent = await shard(this.config.quarantineRoot, id, true), destination = path.join(parent, id)
      try { await lstat(destination); throw new AgentError('object_exists', 409) }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
      const candidate = path.join(parent, `.upload-${randomUUID()}`)
      await mkdir(candidate, {mode: 0o700}); temporary = candidate; await plainDirectory(temporary)
      const blob = await open(path.join(temporary, 'content.blob'), 'wx', 0o600)
      let bytes = 0; const hash = createHash('sha256')
      try {
        for await (const chunk of body) {
          bytes += chunk.byteLength
          if (bytes > expectedBytes || bytes > this.config.maxUploadBytes) throw new AgentError('upload_too_large', 413)
          hash.update(chunk)
          let offset = 0
          while (offset < chunk.byteLength) {
            const result = await blob.write(chunk, offset)
            if (!result.bytesWritten) throw new AgentError('write_failed', 503)
            offset += result.bytesWritten
          }
        }
        if (bytes !== expectedBytes || hash.digest('hex') !== expectedHash) throw new AgentError('integrity_mismatch', 422)
        await blob.sync()
      } finally { await blob.close() }
      const receipt: Receipt = {id, bytes, sha256: expectedHash, state: 'quarantined'}
      const metadata = await open(path.join(temporary, 'receipt.json'), 'wx', 0o600)
      try { await metadata.writeFile(JSON.stringify(receipt)); await metadata.sync() } finally { await metadata.close() }
      await plainDirectory(parent); await plainDirectory(temporary)
      // Rename a directory containing bytes AND receipt; never expose a partial object.
      // Existing object directories are nonempty, so rename cannot replace one.
      await rename(temporary, destination).catch(error => {
        if (['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code)) throw new AgentError('object_exists', 409)
        throw error
      })
      temporary = undefined; return receipt
    } finally {
      try { if (temporary) {
        await plainDirectory(temporary)
        for (const file of ['content.blob', 'receipt.json']) await unlink(path.join(temporary, file)).catch(error => { if (error.code !== 'ENOENT') throw error })
        await rmdir(temporary)
      } } finally { this.uploading.delete(id) }
    }
  }
  async inspect(id: string): Promise<Receipt> {
    objectId(id)
    try {
      const directory = path.join(await shard(this.config.quarantineRoot, id), id)
      await plainDirectory(directory)
      for (const name of ['content.blob', 'receipt.json']) {
        const st = await lstat(path.join(directory, name))
        if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1) throw new AgentError('unsafe_object', 503)
      }
      const metadataPath = path.join(directory, 'receipt.json')
      if ((await lstat(metadataPath)).size > 1024) throw new AgentError('invalid_receipt', 503)
      const receipt = JSON.parse(await readFile(metadataPath, 'utf8')) as Receipt
      if (receipt.id !== id || receipt.state !== 'quarantined' || !/^[a-f0-9]{64}$/.test(receipt.sha256) || !Number.isSafeInteger(receipt.bytes) || receipt.bytes < 1) throw new AgentError('invalid_receipt', 503)
      const handle = await open(path.join(directory, 'content.blob'), constants.O_RDONLY)
      try {
        const st = await handle.stat()
        if (!st.isFile() || st.nlink !== 1 || st.size !== receipt.bytes) throw new AgentError('invalid_object', 503)
      } finally { await handle.close() }
      return receipt
    } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new AgentError('not_found', 404); throw error }
  }
}
