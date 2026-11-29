import {request} from 'node:http'
import {loadConfig, configurationId} from './config.js'
import {signedHeaders} from './auth.js'
const config = loadConfig(), stop = process.argv.includes('--stop')
const target = stop ? '/v1/admin/shutdown' : '/v1/health', method = stop ? 'POST' : 'GET'
const req = request({hostname: '127.0.0.1', port: config.port, path: target, method, timeout: 10000,
  headers: {...signedHeaders(config.key, method, target), 'content-length': '0'}}, res => {
  let data = ''; res.setEncoding('utf8'); res.on('data', chunk => { if (data.length > 16384) res.destroy(); else data += chunk })
  res.on('end', () => {
    if (!stop) console.log(data)
    let matches = stop
    if (!stop) { try { matches = JSON.parse(data).configurationId === configurationId(config) } catch {} }
    process.exitCode = res.statusCode === (stop ? 202 : 200) && matches ? 0 : 1
  })
})
req.on('timeout', () => req.destroy()); req.on('error', () => { console.error('Agent probe failed'); process.exitCode = 1 }); req.end()
