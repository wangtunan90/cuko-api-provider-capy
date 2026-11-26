import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const jam = (await c.request('POST', `/orgs/${org.id}/jams/jam_01M8B5DVAH9754Y7BRPZ7QFJ99/side-threads`, { body: { requestId: ulid() } })).id
console.log('会话:', jam)

const counts = new Map()
const samples = []
const ws = new WebSocket('wss://realtime-production.cloud.capy.ai/realtime')
const t0 = Date.now()
await new Promise((resolve) => {
  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'auth', token: jwt }))
    setTimeout(() => ws.send(JSON.stringify({ type: 'subscribe', scopes: [`org:${org.id}`, `jam:${jam}`] })), 400)
    setTimeout(() => { console.log('发消息…'); c.sendMessage(jam, '用大约 150 字介绍你自己，分三点。').catch(e => console.log('send err', e.message.slice(0,100))) }, 1200)
  })
  ws.addEventListener('message', (e) => {
    let m; try { m = JSON.parse(String(e.data)) } catch { return }
    if (m.type === 'hint') { counts.set('hint:' + m.table, (counts.get('hint:' + m.table) ?? 0) + 1); return }
    if (m.type === 'delta') {
      const t = m.delta?.type ?? '?'
      counts.set('delta:' + t, (counts.get('delta:' + t) ?? 0) + 1)
      if (samples.length < 6 && t === 'llm-event') samples.push(JSON.stringify(m.delta).slice(0, 240))
      return
    }
    counts.set(m.type, (counts.get(m.type) ?? 0) + 1)
  })
  setTimeout(resolve, 30000)
})
console.log('\n=== 统计 ===')
for (const [k, v] of [...counts.entries()].sort()) console.log('  ' + k.padEnd(34), v)
if (samples.length) { console.log('\n=== llm-event 样本 ==='); for (const s of samples) console.log('  ' + s) }
try { ws.close() } catch {}
