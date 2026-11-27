/** 验证端口自动 +1 并记忆：3100 被占 → 3101 并记住；3101 也被占 → 3102 并记住。 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const work = path.join(os.tmpdir(), 'cuko-port-' + Date.now())
const dataDir = path.join(work, 'cuko-api-provider-capy-data')
fs.mkdirSync(dataDir, { recursive: true })
const cfgPath = path.join(dataDir, 'config.json')
fs.writeFileSync(cfgPath, JSON.stringify({ port: 3100 }, null, 2))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 占住端口的假服务：任何请求都回 404，不干扰 /api/info 探活。 */
function occupy(port) {
  return new Promise((resolve, reject) => {
    const s = http.createServer((req, res) => { res.writeHead(404); res.end() })
    s.once('error', reject)
    s.listen(port, '127.0.0.1', () => resolve(s))
  })
}

function readPortFromLog() {
  const dir = path.join(dataDir, 'logs')
  if (!fs.existsSync(dir)) return null
  const f = fs.readdirSync(dir).sort().pop()
  const txt = fs.readFileSync(path.join(dir, f), 'utf8')
  const m = txt.match(/运行在 http:\/\/127\.0\.0\.1:(\d+)/g)
  if (!m) return null
  return Number(m[m.length - 1].match(/:(d+)$/)[1])
}

async function startApp(label) {
  const child = spawn(process.execPath, [path.join(ROOT, 'index.js')], {
    env: { ...process.env, CUKO_DATA_DIR: dataDir, CAPY_NO_OPEN: '1', APPDATA: path.join(work, 'fakeappdata') },
    stdio: 'ignore',
  })
  for (let i = 0; i < 40; i += 1) {
    await sleep(500)
    const port = readPortFromLog()
    if (port !== null) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
      console.log(label + ' → 监听 ' + port + '，config.port=' + cfg.port)
      return { child, port, cfgPort: cfg.port }
    }
  }
  child.kill('SIGKILL')
  throw new Error(label + ' 启动超时')
}

const blockers = []
try {
  blockers.push(await occupy(3100)); console.log('已占用 3100')
  const a = await startApp('第 1 次（3100 被占）'); a.child.kill('SIGKILL'); await sleep(800)

  const b = await startApp('第 2 次（应直接用 3101）'); b.child.kill('SIGKILL'); await sleep(800)

  blockers.push(await occupy(3101)); console.log('再占用 3101')
  const c = await startApp('第 3 次（3101 也被占）'); c.child.kill('SIGKILL'); await sleep(800)

  const d = await startApp('第 4 次（应直接用 3102）'); d.child.kill('SIGKILL')
} finally {
  for (const s of blockers) s.close()
  await sleep(300)
  fs.rmSync(work, { recursive: true, force: true })
}
