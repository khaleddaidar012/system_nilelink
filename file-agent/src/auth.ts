import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto'
import type {IncomingHttpHeaders} from 'node:http'
import {AgentError} from './paths.js'
export const emptyHash = createHash('sha256').update('').digest('hex')
export function signature(key: string, method: string, target: string, timestamp: string, nonce: string, hash: string): string {
  return createHmac('sha256', Buffer.from(key, 'hex')).update([method, target, timestamp, nonce, hash].join('\n')).digest('hex')
}
export function signedHeaders(key: string, method: string, target: string, hash = emptyHash) {
  const timestamp = String(Date.now()), nonce = randomBytes(16).toString('hex')
  return {'x-agent-time': timestamp, 'x-agent-nonce': nonce, 'x-agent-sha256': hash,
    'x-agent-signature': signature(key, method, target, timestamp, nonce, hash)}
}
export class Authenticator {
  private nonces = new Map<string, number>()
  constructor(private key: string, private capacity = 10000) {}
  verify(method: string, target: string, headers: IncomingHttpHeaders, now = Date.now()): string {
    const time = headers['x-agent-time'], nonce = headers['x-agent-nonce'], hash = headers['x-agent-sha256'], sig = headers['x-agent-signature']
    if (typeof time !== 'string' || !/^\d{13}$/.test(time) || Math.abs(now - Number(time)) > 60000 ||
      typeof nonce !== 'string' || !/^[a-f0-9]{32}$/.test(nonce) || typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) ||
      typeof sig !== 'string' || !/^[a-f0-9]{64}$/.test(sig)) throw new AgentError('unauthorized', 401)
    const expected = signature(this.key, method, target, time, nonce, hash)
    if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(sig, 'hex'))) throw new AgentError('unauthorized', 401)
    for (const [value, expiry] of this.nonces) if (expiry < now) this.nonces.delete(value)
    if (this.nonces.has(nonce)) throw new AgentError('unauthorized', 401)
    // Never evict unexpired nonces to make room: that would allow replay.
    if (this.nonces.size >= this.capacity) throw new AgentError('auth_capacity', 503)
    this.nonces.set(nonce, now + 120000)
    return hash
  }
}
