/** 终极验证：自建设备保持在线 -> 能否建会话并跑通一轮。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'

const TOKEN = process.argv[2]
const DEVICE = process.argv[3]
if (!TOKEN) { console.log('usage: node probe-e2e.mjs <capyd> <deviceId>'); process.exit(1) }

// 1) 连隧道并保持
const ws = new WebSocket('wss://device-tunnel-production.cloud.capy.ai/tunnel', { headers: { Authorization: 'Bearer ' + TOKEN } })
let ready = false
await new Promise((resolve) => {
  ws.addEventListener('open', () => {})
  ws.addEventListener('message', (e) => {
    const d = String(e.data)
    if (d.includes('ping')) ws.send(JSON.stringify({ type: 'hello', contractVersion: 2, deviceId: DEVICE, hostname: 'dsh-probe', os: 'win32', workspaces: [], clientVersion: '0.10.0' }))
    if (d.includes('session-config')) { ready = true; resolve() }
  })
  ws.addEventListener('close', () => resolve())
  setTimeout(resolve, 10000)
})
console.log('隧道就绪:', ready)

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })

const dev = (await c.listDevices()).find(d => d.id === DEVICE)
console.log('服务端看到的设备 connected =', dev?.connected)

// 2) 建根会话（无模板）
const body = { jamId: 'jam_' + ulid(), requestId: ulid(), message: '只回复两个字：你好。', model: { modelId: 'particle/particle-1' }, mentions: [], files: [], device: { deviceId: DEVICE, workspace: { kind: 'worktree' } } }
const res = await fetch(API_ORIGIN + APP_BASE + `/orgs/${org.id}/jams`, { method: 'POST', headers: buildHeaders(await jwt), body: JSON.stringify(body) })
const text = await res.text()
console.log('建会话:', res.status, text.slice(0, 200))
try { ws.close() } catch {}
