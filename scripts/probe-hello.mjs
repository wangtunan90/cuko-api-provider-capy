/** 探针：注册设备 -> 连隧道 -> 发 hello -> 看服务端回什么。 */
import { getSessionToken } from '../src/capy/auth.js'
import { buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const H = { ...buildHeaders(jwt), 'Content-Type': 'application/json' }
const call = async (m, p, b) => {
  const r = await fetch(API_ORIGIN + APP_BASE + p, { method: m, headers: H, ...(b ? { body: JSON.stringify(b) } : {}) })
  const t = await r.text()
  try { return { status: r.status, body: JSON.parse(t) } } catch { return { status: r.status, body: t } }
}

const orgId = (await call('GET', '/organizations')).body[0].id
const start = await call('POST', '/devices/code', { hostname: 'dsh-hello-probe', os: 'win32', arch: 'x86_64' })
const { userCode, deviceCode } = start.body
await call('POST', `/orgs/${orgId}/devices/code/approve`, { userCode, name: 'dsh-hello-probe' })
const poll = await call('POST', '/devices/code/poll', { deviceCode })
const enrolled = poll.body.enrolled ?? poll.body
console.log('enrolled keys:', Object.keys(enrolled).join(', '))
const device = enrolled.device ?? enrolled
const token = enrolled.token ?? device.token ?? enrolled.deviceToken
const deviceId = device.id
console.log('deviceId:', deviceId, '| token 前缀:', String(token).slice(0, 6), '| len:', String(token).length)
if (!token) { console.log('!! 没拿到 token，enrolled 全文:'); console.log(JSON.stringify(enrolled).slice(0, 800)); process.exit(1) }

const ws = new WebSocket('wss://device-tunnel-production.cloud.capy.ai/tunnel', { headers: { Authorization: 'Bearer ' + token } })
const seen = []
await new Promise((resolve) => {
  ws.addEventListener('open', () => {
    console.log('[open] 发送 hello…')
    ws.send(JSON.stringify({
      type: 'hello', contractVersion: 2, deviceId,
      hostname: 'dsh-hello-probe', os: 'win32',
      workspaces: [], worktreeBase: 'C:\\d\\capy-wt', clientVersion: '0.10.0',
    }))
  })
  ws.addEventListener('message', (e) => {
    const d = typeof e.data === 'string' ? e.data : '<binary ' + (e.data.byteLength ?? e.data.length) + '>'
    seen.push(d)
    console.log('[msg]', d.slice(0, 320))
  })
  ws.addEventListener('close', (e) => { console.log('[close]', e.code, JSON.stringify(e.reason)); resolve() })
  ws.addEventListener('error', (e) => console.log('[error]', e.message ?? e.type))
  setTimeout(resolve, 15000)
})
console.log('\n收到帧数:', seen.length)
console.log(JSON.stringify({ deviceId, token }))
try { ws.close() } catch {}
