import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const jam = (await c.request('POST', `/orgs/${org.id}/jams/jam_01M8B5DVAH9754Y7BRPZ7QFJ99/side-threads`, { body: { requestId: ulid() } })).id
console.log('会话:', jam)

const types = new Map()
const t0 = Date.now()
const ws = new WebSocket('wss://realtime-production.cloud.capy.ai/realtime')
await new Promise((resolve) => {
  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'auth', token: jwt }))
    setTimeout(() => ws.send(JSON.stringify({ type: 'subscribe', scopes: ['jam:' + jam] })), 400)
    setTimeout(() => c.sendMessage(jam, '这次请**不要**调用 message_user 工具，改用普通助手文本直接把答案写出来：用 200 字介绍你自己。'), 1200)
  })
  ws.addEventListener('message', (e) => {
    let m; try { m = JSON.parse(String(e.data)) } catch { return }
    if (m.type !== 'delta' || m.delta?.type !== 'llm-event') return
    const ev = m.delta.event ?? {}
    const key = (ev.type ?? '?') + (ev.name ? ':' + ev.name : '')
    types.set(key, (types.get(key) ?? 0) + 1)
    if (ev.type === 'text-delta' && types.get(key) <= 3) console.log('  TEXT-DELTA:', JSON.stringify(ev.text))
  })
  setTimeout(resolve, 25000)
})
console.log('\n=== 事件类型 ===')
for (const [k, v] of [...types.entries()].sort()) console.log('  ' + k.padEnd(30), v)
try { ws.close() } catch {}
