import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const jam = (await c.request('POST', `/orgs/${org.id}/jams/jam_01M8B5DVAH9754Y7BRPZ7QFJ99/side-threads`, { body: { requestId: ulid() } })).id

const types = new Map()
const samples = new Map()
const t0 = Date.now()
const ws = new WebSocket('wss://realtime-production.cloud.capy.ai/realtime')
await new Promise((resolve) => {
  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'auth', token: jwt }))
    setTimeout(() => ws.send(JSON.stringify({ type: 'subscribe', scopes: [`jam:${jam}`] })), 400)
    setTimeout(() => c.sendMessage(jam, '用大约 60 字介绍你自己。'), 1200)
  })
  ws.addEventListener('message', (e) => {
    let m; try { m = JSON.parse(String(e.data)) } catch { return }
    if (m.type !== 'delta' || m.delta?.type !== 'llm-event') return
    const ev = m.delta.event ?? {}
    const t = ev.type ?? '?'
    types.set(t, (types.get(t) ?? 0) + 1)
    if (!samples.has(t) && t !== 'reasoning-delta') samples.set(t, JSON.stringify(ev).slice(0, 260))
    if (t === 'reasoning-delta' && !samples.has('_r')) samples.set('_r', JSON.stringify(ev).slice(0, 160))
  })
  setTimeout(resolve, 30000)
})
console.log('=== llm-event 子类型 ===')
for (const [k, v] of [...types.entries()].sort()) console.log('  ' + k.padEnd(22), v)
console.log('\n=== 非 reasoning 样本 ===')
for (const [k, v] of samples) if (!k.startsWith('_')) console.log('  [' + k + '] ' + v)
try { ws.close() } catch {}
