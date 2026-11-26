import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'

const TOKEN = process.argv[2], DEVICE = process.argv[3]
const ws = new WebSocket('wss://device-tunnel-production.cloud.capy.ai/tunnel', { headers: { Authorization: 'Bearer ' + TOKEN } })
let got = []
await new Promise((resolve) => {
  ws.addEventListener('message', (e) => {
    const d = String(e.data)
    got.push(d.slice(0, 80))
    if (d.includes('ping')) ws.send(JSON.stringify({ type: 'hello', contractVersion: 2, deviceId: DEVICE, hostname: 'dsh-probe', os: 'win32', workspaces: [], worktreeBase: 'C:\\d\\capy-wt', clientVersion: '0.10.0', drive: false }))
    if (d.includes('session-config')) {
      // 收到配置后声明就绪
      ws.send(JSON.stringify({ type: 'ready' }))
      setTimeout(resolve, 2500)
    }
  })
  ws.addEventListener('error', () => resolve())
  setTimeout(resolve, 12000)
})
console.log('收帧:', got)

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const dev = (await c.listDevices()).find(d => d.id === DEVICE)
console.log('connected =', dev?.connected, '| lastConnectedAt =', dev?.lastConnectedAt)

const body = { jamId: 'jam_' + ulid(), requestId: ulid(), message: '只回复两个字：你好。', model: { modelId: 'particle/particle-1' }, mentions: [], files: [], device: { deviceId: DEVICE, workspace: { kind: 'worktree' } } }
const res = await fetch(API_ORIGIN + APP_BASE + `/orgs/${org.id}/jams`, { method: 'POST', headers: buildHeaders(await jwt), body: JSON.stringify(body) })
console.log('建会话:', res.status, (await res.text()).slice(0, 200))
try { ws.close() } catch {}
