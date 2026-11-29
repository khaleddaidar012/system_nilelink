import {loadConfig} from './config.js'
import {createLogger} from './logger.js'
import {startAgent} from './server.js'
import {plainDirectory} from './paths.js'
const config = loadConfig()
await plainDirectory(config.logRoot)
const log = createLogger(config)
try {
  const agent = await startAgent(config, log)
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => {
    void agent.shutdown().catch(() => { log({event: 'fatal'}); process.exitCode = 1 })
  })
} catch { log({event: 'fatal'}); process.exitCode = 1 }
