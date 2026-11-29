import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, mkdir, rm, readdir, symlink, writeFile, readFile, rename, link} from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {createHash, randomBytes, randomUUID} from 'node:crypto'
import http from 'node:http'
import {loadConfig, type Config} from '../src/config.js'
import {Authenticator, signedHeaders} from '../src/auth.js'
import {ObjectStore} from '../src/store.js'
import {objectId, plainDirectory, shard} from '../src/paths.js'
import {startAgent} from '../src/server.js'
import {createLogger} from '../src/logger.js'

async function fixture(run: (config: Config) => Promise<void>) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'nilelink-file-agent-test-'))
  try {
    const roots = ['storage', 'quarantine', 'logs'].map(name => path.join(root, name))
    for (const directory of roots) await mkdir(directory)
    await run(loadConfig({FILE_AGENT_STORAGE_ROOT: roots[0], FILE_AGENT_QUARANTINE_ROOT: roots[1], FILE_AGENT_LOG_ROOT: roots[2],
      FILE_AGENT_HMAC_KEY: randomBytes(32).toString('hex'), FILE_AGENT_MIN_FREE_BYTES: '0', FILE_AGENT_SHUTDOWN_MS: '150'}))
  } finally { await rm(root, {recursive: true, force: true}) }
}
const hash = (value: Buffer) => createHash('sha256').update(value).digest('hex')
async function* body(value: Buffer) { yield value }

test('configuration requires explicit disjoint local paths and a strong key', async () => fixture(async config => {
  assert.throws(() => loadConfig({}), /FILE_AGENT_/)
  const env = {FILE_AGENT_STORAGE_ROOT: config.storageRoot, FILE_AGENT_QUARANTINE_ROOT: config.quarantineRoot, FILE_AGENT_LOG_ROOT: config.logRoot, FILE_AGENT_HMAC_KEY: config.key}
  assert.throws(() => loadConfig({...env, FILE_AGENT_HMAC_KEY: 'password'}), /32 random bytes/)
  assert.throws(() => loadConfig({...env, FILE_AGENT_QUARANTINE_ROOT: path.join(config.storageRoot, 'child')}), /disjoint/)
  assert.throws(() => loadConfig({...env, FILE_AGENT_PORT: '0'}), /PORT/)
  assert.throws(() => loadConfig({...env, FILE_AGENT_STORAGE_ROOT: '\\\\host\\share'}), /STORAGE_ROOT/)
}))

test('opaque IDs reject traversal, drive prefixes, encoded paths, ADS and reserved names', () => {
  for (const value of ['../secret', '..\\secret', 'C:\\Windows', '%2e%2e', 'CON', `${randomUUID()}:data`, randomUUID().toUpperCase(), 'a/b']) {
    assert.throws(() => objectId(value))
  }
  assert.equal(objectId('12345678-1234-4234-8234-123456789abc'), '12345678-1234-4234-8234-123456789abc')
})

test('junction/symlink ancestors and sharded redirect are rejected', async () => fixture(async config => {
  const alias = path.join(path.dirname(config.storageRoot), 'alias')
  await symlink(config.storageRoot, alias, process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(plainDirectory(alias), /unsafe_directory/)
  const id = randomUUID(), redirect = path.join(config.quarantineRoot, id.slice(0, 2))
  await symlink(config.storageRoot, redirect, process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(shard(config.quarantineRoot, id, true), /unsafe_directory/)
}))

test('HMAC binds method, target, body digest and timestamp; rejects replay and tampering', () => {
  const key = randomBytes(32).toString('hex'), auth = new Authenticator(key)
  const headers = signedHeaders(key, 'GET', '/v1/health')
  assert.throws(() => auth.verify('POST', '/v1/health', headers), /unauthorized/)
  assert.throws(() => auth.verify('GET', '/v1/other', headers), /unauthorized/)
  auth.verify('GET', '/v1/health', headers)
  assert.throws(() => auth.verify('GET', '/v1/health', headers), /unauthorized/)
  assert.throws(() => new Authenticator(key).verify('GET', '/v1/health', headers, Date.now() + 61000), /unauthorized/)
  assert.throws(() => auth.verify('GET', '/v1/health', {...headers, 'x-agent-sha256': 'a'.repeat(64)}), /unauthorized/)
})

test('nonce saturation fails closed without forgetting prior signatures', () => {
  const key = randomBytes(32).toString('hex'), auth = new Authenticator(key, 1)
  const first = signedHeaders(key, 'GET', '/v1/health'); auth.verify('GET', '/v1/health', first)
  assert.throws(() => auth.verify('GET', '/v1/health', signedHeaders(key, 'GET', '/v1/health')), /auth_capacity/)
  assert.throws(() => auth.verify('GET', '/v1/health', first), /unauthorized/)
})

test('sealed object contains verified bytes and receipt, remains quarantined, cannot overwrite', async () => fixture(async config => {
  const store = new ObjectStore(config), id = randomUUID(), bytes = Buffer.from('actual uploaded bytes')
  const receipt = await store.receive(id, body(bytes), hash(bytes), bytes.length)
  assert.equal(receipt.state, 'quarantined'); assert.deepEqual(await store.inspect(id), receipt)
  const directory = path.join(await shard(config.quarantineRoot, id), id)
  assert.deepEqual(await readFile(path.join(directory, 'content.blob')), bytes)
  await assert.rejects(store.receive(id, body(bytes), hash(bytes), bytes.length), /object_exists/)
  assert.equal(store.activeUploads, 0)
  assert.deepEqual(await readdir(config.storageRoot), [])
}))

test('integrity failures, truncation, overflow and aborted streams leave no sealed file or session leak', async () => fixture(async config => {
  const store = new ObjectStore(config), bytes = Buffer.from('12345')
  for (const [expectedHash, length] of [['0'.repeat(64), 5], [hash(bytes), 6], [hash(bytes), 4]] as const) {
    const id = randomUUID()
    await assert.rejects(store.receive(id, body(bytes), expectedHash, length))
    await assert.rejects(store.inspect(id), /not_found/)
    const directory = await shard(config.quarantineRoot, id)
    assert.deepEqual(await readdir(directory), [])
  }
  async function* interrupted() { yield Buffer.from('12'); throw new Error('transport interrupted') }
  const id = randomUUID()
  await assert.rejects(store.receive(id, interrupted(), hash(bytes), 5), /interrupted/)
  assert.deepEqual(await readdir(await shard(config.quarantineRoot, id)), [])
  assert.equal(store.activeUploads, 0)
}))

test('upload concurrency and configured size/free-space bounds are enforced', async () => fixture(async config => {
  const store = new ObjectStore({...config, maxActiveUploads: 1, maxUploadBytes: 5})
  let release!: () => void, entered!: () => void
  const gate = new Promise<void>(resolve => { release = resolve }), ready = new Promise<void>(resolve => { entered = resolve })
  async function* slow() { entered(); await gate; yield Buffer.from('12345') }
  const first = store.receive(randomUUID(), slow(), hash(Buffer.from('12345')), 5)
  await ready
  try { await assert.rejects(store.receive(randomUUID(), body(Buffer.from('x')), hash(Buffer.from('x')), 1), /upload_capacity/) }
  finally { release(); await first }
  await assert.rejects(store.receive(randomUUID(), body(Buffer.from('123456')), '0'.repeat(64), 6), /upload_too_large/)
  await assert.rejects(new ObjectStore({...config, minFreeBytes: Number.MAX_SAFE_INTEGER}).receive(randomUUID(), body(Buffer.from('x')), hash(Buffer.from('x')), 1), /insufficient_storage/)
}))

test('health probes real read/write and disk bytes; reports Degraded and Offline honestly', async () => fixture(async config => {
  const store = new ObjectStore(config); await store.initialize()
  const online = await store.health()
  assert.equal(online.status, 'Online'); assert.equal(online.activeUploads, 0)
  const disk = await store.disk(config.storageRoot)
  assert.ok(BigInt(disk.totalBytes) > 0n); assert.ok(BigInt(disk.freeBytes) <= BigInt(disk.totalBytes))
  assert.equal((await new ObjectStore({...config, minFreeBytes: Number.MAX_SAFE_INTEGER}).health()).status, 'Degraded')
  const renamed = config.storageRoot + '-old'; await rename(config.storageRoot, renamed); await writeFile(config.storageRoot, 'not a directory')
  try { assert.equal((await store.health()).status, 'Offline') }
  finally { await rm(config.storageRoot); await rename(renamed, config.storageRoot) }
  assert.deepEqual(await readdir(config.storageRoot), [])
}))

function call(port: number, method: string, target: string, headers = {}, bytes?: Buffer): Promise<{status: number; body: any}> {
  return new Promise((resolve, reject) => {
    const req = http.request({hostname: '127.0.0.1', port, path: target, method, headers}, res => {
      let data = ''; res.on('data', chunk => { data += chunk }); res.on('end', () => resolve({status: res.statusCode!, body: JSON.parse(data)}))
    }); req.on('error', reject); req.end(bytes)
  })
}

test('HTTP binds loopback, signs health/uploads, never exposes bytes or unsigned shutdown', async () => fixture(async config => {
  const agent = await startAgent(config, () => {}, 0), address = agent.server.address() as {port: number; address: string}
  try {
    assert.equal(address.address, '127.0.0.1')
    assert.equal((await call(address.port, 'GET', '/v1/health')).status, 401)
    assert.equal((await call(address.port, 'POST', '/v1/admin/shutdown')).status, 401)
    const health = await call(address.port, 'GET', '/v1/health', signedHeaders(config.key, 'GET', '/v1/health'))
    assert.equal(health.status, 200); assert.equal(health.body.status, 'Online'); assert.equal(health.body.version, '0.1.0')
    const id = randomUUID(), target = `/v1/quarantine/${id}`, bytes = Buffer.from('HTTP bytes')
    const sent = await call(address.port, 'PUT', target, {...signedHeaders(config.key, 'PUT', target, hash(bytes)), 'content-length': String(bytes.length)}, bytes)
    assert.equal(sent.status, 201)
    const result = await call(address.port, 'GET', target, signedHeaders(config.key, 'GET', target))
    assert.equal(result.body.state, 'quarantined'); assert.equal(result.body.sha256, hash(bytes)); assert.equal(result.body.content, undefined)
    assert.equal((await call(address.port, 'GET', '/v1/quarantine/..%2Fsecret', signedHeaders(config.key, 'GET', '/v1/quarantine/..%2Fsecret'))).status, 404)
  } finally { await agent.shutdown() }
}))

test('graceful stop drains a valid in-flight upload and rejects new connections', async () => fixture(async config => {
  const agent = await startAgent({...config, shutdownMs: 1000}, () => {}, 0), port = (agent.server.address() as {port: number}).port
  const id = randomUUID(), target = `/v1/quarantine/${id}`, bytes = Buffer.from('12345')
  let completed!: (status: number) => void
  const response = new Promise<number>(resolve => { completed = resolve })
  const req = http.request({hostname: '127.0.0.1', port, method: 'PUT', path: target, headers: {...signedHeaders(config.key, 'PUT', target, hash(bytes)), 'content-length': '5'}}, res => { res.resume(); res.on('end', () => completed(res.statusCode!)) })
  req.on('error', () => completed(0)); req.write(bytes.subarray(0, 2))
  while (!agent.store.activeUploads) await new Promise(resolve => setTimeout(resolve, 5))
  const stopped = agent.shutdown(); req.end(bytes.subarray(2))
  assert.equal(await response, 201); await stopped
  assert.equal((await agent.store.inspect(id)).bytes, 5)
  await assert.rejects(call(port, 'GET', '/v1/health'))
  await agent.shutdown()
}))

test('shutdown deadline closes stalled upload and cleans partial state', async () => fixture(async config => {
  const agent = await startAgent(config, () => {}, 0), port = (agent.server.address() as {port: number}).port
  const id = randomUUID(), target = `/v1/quarantine/${id}`, bytes = Buffer.from('12345')
  const req = http.request({hostname: '127.0.0.1', port, method: 'PUT', path: target, headers: {...signedHeaders(config.key, 'PUT', target, hash(bytes)), 'content-length': '5'}})
  req.on('error', () => {}); req.write('12')
  while (!agent.store.activeUploads) await new Promise(resolve => setTimeout(resolve, 5))
  await agent.shutdown(); req.destroy()
  assert.equal(agent.store.activeUploads, 0)
  await assert.rejects(agent.store.inspect(id), /not_found/)
}))

test('structured logs rotate and allowlist fields, excluding secrets and raw errors', async () => fixture(async config => {
  const logger = createLogger({...config, logMaxBytes: 150, logKeep: 2})
  for (let i = 0; i < 20; i++) logger({event: 'request', requestId: randomUUID(), status: 200, durationMs: 1, secret: config.key} as any)
  const files = await readdir(config.logRoot)
  assert.ok(files.length <= 3); assert.ok(files.includes('agent.jsonl.2'))
  for (const file of files) {
    const text = await readFile(path.join(config.logRoot, file), 'utf8')
    assert.ok(!text.includes(config.key)); assert.ok(!text.includes('secret'))
    for (const row of text.trim().split('\n')) assert.equal(JSON.parse(row).event, 'request')
  }
}))

test('hard-linked object bytes and log files fail closed', async () => fixture(async config => {
  const store = new ObjectStore(config), id = randomUUID(), bytes = Buffer.from('sealed bytes')
  await store.receive(id, body(bytes), hash(bytes), bytes.length)
  const blob = path.join(await shard(config.quarantineRoot, id), id, 'content.blob')
  await link(blob, path.join(config.storageRoot, 'other-link'))
  await assert.rejects(store.inspect(id), /unsafe_object/)
  await writeFile(path.join(config.storageRoot, 'log-target'), 'retain')
  await link(path.join(config.storageRoot, 'log-target'), path.join(config.logRoot, 'agent.jsonl'))
  assert.throws(() => createLogger(config)({event: 'started'}), /Unsafe log file/)
  assert.equal(await readFile(path.join(config.storageRoot, 'log-target'), 'utf8'), 'retain')
}))
