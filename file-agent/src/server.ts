import http from 'node:http'
import {randomUUID} from 'node:crypto'
import type {Socket} from 'node:net'
import {performance} from 'node:perf_hooks'
import {configurationId, type Config} from './config.js'
import {Authenticator, emptyHash} from './auth.js'
import {AgentError} from './paths.js'
import {ObjectStore} from './store.js'
import type {LogEvent} from './logger.js'
import {SessionStore} from './sessions.js'
import {handleV2} from './v2.js'
import type {Scanner} from './scan.js'

export const VERSION = '0.2.0'
export async function startAgent(config: Config, log: (event: LogEvent) => void, port = config.port, scanner?:Scanner) {
  const store = new ObjectStore(config); await store.initialize()
  const sessions=new SessionStore(config,scanner);await sessions.initialize()
  const auth = new Authenticator(config.key), sockets = new Set<Socket>(), tasks = new Set<Promise<void>>()
  let stopping = false, shutdownPromise: Promise<void> | undefined
  const started = Date.now()
  const server = http.createServer({maxHeaderSize: 8192}, (req, res) => {
    const task = handle(); tasks.add(task); void task.finally(() => tasks.delete(task)).catch(() => {})
    async function handle() {
      const requestId = randomUUID(), begin = performance.now()
      const json = (status: number, body: unknown) => {
        res.writeHead(status, {'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'connection': 'close'})
        res.end(JSON.stringify(body))
      }
      try {
        if (stopping) throw new AgentError('stopping', 503)
        const method = req.method ?? '', target = req.url ?? ''
        const hash = auth.verify(method, target, req.headers)
        const match = /^\/v1\/quarantine\/([a-f0-9-]+)$/.exec(target)
        if(target.startsWith('/v2/')) {
          if(method==='PUT'&&store.activeUploads+sessions.activeUploads>=config.maxActiveUploads)throw new AgentError('upload_capacity',503)
          await handleV2(sessions,req,res,hash);return
        }
        if (method !== 'PUT' && (hash !== emptyHash || Number(req.headers['content-length'] ?? 0) !== 0 || req.headers['transfer-encoding'])) throw new AgentError('unexpected_body')
        if (target === '/v1/health' && method === 'GET') {
          const health = await store.health()
          json(health.status === 'Online' ? 200 : 503, {...health,activeUploads:store.activeUploads+sessions.activeUploads,activeFinalizations:sessions.activeFinalizations, configurationId: configurationId(config), version: VERSION, uptimeSeconds: Math.floor((Date.now() - started) / 1000), stopping})
        } else if (match && method === 'PUT') {
          if(store.activeUploads+sessions.activeUploads>=config.maxActiveUploads)throw new AgentError('upload_capacity',503)
          const length = req.headers['content-length']
          if (typeof length !== 'string' || !/^\d+$/.test(length) || req.headers['transfer-encoding']) throw new AgentError('content_length_required', 411)
          const bytes = Number(length)
          if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > config.maxUploadBytes) throw new AgentError('upload_too_large', 413)
          json(201, await store.receive(match[1], req, hash, bytes))
        } else if (match && method === 'GET') json(200, await store.inspect(match[1]))
        else if (target === '/v1/admin/shutdown' && method === 'POST') {
          if(Object.keys(req.headers).some(key=>key.startsWith('cf-')||key==='forwarded'||key.startsWith('x-forwarded-')))throw new AgentError('local_control_only',403)
          json(202, {status: 'stopping'})
          setImmediate(() => { void shutdown().catch(() => { process.exitCode = 1 }) })
        } else throw new AgentError('not_found', 404)
      } catch (error) {
        const status = error instanceof AgentError ? error.status : 503
        if (!res.headersSent && !res.destroyed) json(status, {error: error instanceof AgentError ? error.code : 'storage_unavailable', requestId})
        else res.destroy()
      } finally {
        log({event: 'request', requestId, status: res.statusCode, durationMs: Math.round(performance.now() - begin)})
      }
    }
  })
  server.requestTimeout = 120000; server.headersTimeout = 10000; server.keepAliveTimeout = 1000
  server.setTimeout(30000, socket => socket.destroy())
  server.maxConnections = 64; server.maxRequestsPerSocket = 1
  server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)) })
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => { server.removeListener('error', reject); resolve() }) })
  log({event: 'started'})
  function shutdown() {
    if (shutdownPromise) return shutdownPromise
    stopping = true; log({event: 'stopping'})
    sessions.stopAccepting()
    shutdownPromise = (async () => {
      const timer = setTimeout(() => { for (const socket of sockets) socket.destroy();void sessions.shutdown(true) }, config.shutdownMs)
      try {
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
        await Promise.allSettled([...tasks]);await sessions.shutdown(); log({event: 'stopped'})
      } finally { clearTimeout(timer) }
    })()
    return shutdownPromise
  }
  return {server, store, sessions, shutdown}
}
