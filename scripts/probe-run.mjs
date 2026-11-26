/** 自建设备保活 + 发消息 + 观察服务端推给设备的帧 + 看是否出字。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, extractReply } from '../src/capy/client.js'

const TOKEN = process.argv[2], DEVICE = process.argv[3], JAM = process.argv[4]

const ws = new WebSocket('wss://device-tunnel-production.cloud.capy.ai/tunnel', { headers: { Authorization: 'Bearer ' + TOKEN } })
const frames = []
ws.addEventListener('message', (e) => {
  const d = typeof e.data === 'string' ? e.data : null
  if (d === null) { frames.push('<binary>'); return }
  frames.push(d.slice(0, 200))
  if (d.includes('ping')) ws.send(JSON.stringify({ type: 'hello', contractVersion: 2, deviceId: DEVICE, hostname: 'dsh-probe', os: 'win32', workspaces: [], worktreeBase: 'C:\\d\\capy-wt', clientVersion: '0.10.0', drive: false }))
  if (d.includes('session-config')) ws.send(JSON.stringify({ type: 'ready' }))
})
await new Promise(r => setTimeout(r, 3000))
console.log('隧道帧:', frames)

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })

await c.sendMessage(JAM, '只回复两个字：你好。')
console.log('已发消息，等待…')

const t0 = Date.now()
while (Date.now() - t0 < 90000) {
  const page = await c.readEvents(JAM, { limit: 100 })
  const r = extractReply(page.items ?? [])
  const kinds = (page.items ?? []).map(e => e.kind).join(',')
  if (r.errors.length) { console.log('错误:', r.errors.join('|').slice(0, 300)); break }
  if (r.done) { console.log('完成 | 正文:', JSON.stringify(r.text), '| 事件:', kinds); break }
  if (Date.now() - t0 > 20000 && frames.length < 10) console.log('  …仍等待, 事件:', kinds, '隧道帧数:', frames.length)
  await new Promise(x => setTimeout(x, 3000))
}
console.log('\n最终隧道帧:')
for (const f of frames.slice(0, 12)) console.log('  ', f)
try { ws.close() } catch {}
