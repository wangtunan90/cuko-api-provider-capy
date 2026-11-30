/**
 * 冒烟测试：启动 exe，确认服务真的起来了。
 *
 * 为什么必须有：打包链路出过两次问题（引入 open 包导致 exe 启动即崩、
 * 日志改动后进程直接退出），都是"能打包成功但跑不起来"。
 * 这一步跑不通就不该发版。
 *
 * 用法：node scripts/smoke-test.mjs [exe路径]
 */
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const exe = path.resolve(process.argv[2] ?? 'dist/cuko-provider-capy.exe')
if (!fs.existsSync(exe)) { console.error('没有找到 ' + exe); process.exit(1) }

const PORT = 39123
const work = path.join(os.tmpdir(), 'cuko-smoke-' + Date.now())
fs.mkdirSync(work, { recursive: true })
const localExe = path.join(work, path.basename(exe))
fs.copyFileSync(exe, localExe)

console.log('启动 exe（端口 ' + PORT + '）…')
const child = spawn(localExe, [], {
  cwd: work,
  env: { ...process.env, CUKO_HTTP_PORT: String(PORT), CAPY_NO_OPEN: '1' },
  stdio: 'ignore',
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitFor(url, ms = 30_000) {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('exe 提前退出，code=' + child.exitCode)
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) })
      if (res.ok) return res
    } catch {}
    await sleep(1000)
  }
  throw new Error('等待超时: ' + url)
}

let ok = true
try {
  // 1) 模型列表
  const models = await waitFor('http://127.0.0.1:' + PORT + '/v1/models')
  const body = await models.json()
  console.log('  /v1/models → ' + models.status + '，模型数 ' + (body.data?.length ?? 0))
  if (!Array.isArray(body.data) || body.data.length === 0) throw new Error('模型列表为空')

  // 2) 管理页
  const page = await (await fetch('http://127.0.0.1:' + PORT + '/')).text()
  console.log('  / → ' + page.length + ' 字节')
  if (!page.includes('cuko-provider-capy')) throw new Error('管理页内容异常')

  // 3) 状态接口
  const info = await (await fetch('http://127.0.0.1:' + PORT + '/api/info')).json()
  console.log('  /api/info → ' + JSON.stringify(info).slice(0, 100))
  if (typeof info.endpoint !== 'string') throw new Error('/api/info 缺少 endpoint')

  console.log('冒烟测试通过')
} catch (e) {
  ok = false
  console.error('冒烟测试失败：' + e.message)
  const logDir = path.join(work, 'cuko-api-provider-capy-data', 'logs')
  if (fs.existsSync(logDir)) {
    const f = fs.readdirSync(logDir).sort().pop()
    console.error('--- 日志尾部 ---')
    console.error(fs.readFileSync(path.join(logDir, f), 'utf8').trim().split('\n').slice(-10).join('\n'))
  }
} finally {
  // 服务端现在是「监护进程 + 服务进程」两层，必须整棵树杀掉，否则端口不释放
  if (process.platform === 'win32') {
    try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }) } catch {}
  } else {
    try { child.kill('SIGKILL') } catch {}
  }
  await sleep(500)
  fs.rmSync(work, { recursive: true, force: true })
}

process.exit(ok ? 0 : 1)
