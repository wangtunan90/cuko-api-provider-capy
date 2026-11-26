import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const TEMPLATE = 'jan_test'.replace('n', 'm')

let jam
try {
  jam = (await c.request('POST', `/orgs/${org.id}/jams/${process.argv[2] ?? 'jam_01M8B5DVAH9754Y7BRPZ7QFJ99'}/side-threads`, { body: { requestId: ulid() } })).id
} catch (e) { console.log('建会话失败:', e.message.slice(0, 160)); process.exit(1) }
console.log('会话:', jam)

const url = 'wss://realtime-production.cloud.capy.ai/realtime'
console.log('连接', url)
const ws = new WebSocket(url, { headers: { Origin: 'https://capy.ai' } })
const counts = new Map()
await new Promise((resolve) => {
  let authSent = false
  let subSent = false
  ws.addEventListener('open', () => {
    console.log('  [open]')
    ws.send(JSON.stringify({ type: 'auth', token: jwt }))
    authSent = true
  })
  ws.addEventListener('error', (e) => console.log('  [error]', e.message ?? e.type))
  ws.addEventListener('close', (e) => { console.log('  [close]', e.code, JSON.stringify(e.reason)); resolve() })
  ws.addEventListener('message', async (e) => {
    const raw = typeof e.data === 'string' ? e.data : '<binary ' + (e.data.byteLength ?? '?') + '>'
    let m; try { m = JSON.parse(raw) } catch { console.log('  [raw]', raw.slice(0, 160)); return }
    console.log('  [msg]', m.type, JSON.stringify(m).slice(0, 150))
    if ((m.type === 'subscribed' || m.type === 'auth_ok' || m.type === 'authenticated') && !subSent) {
      subSent = true
      ws.send(JSON.stringify({ type: 'subscribe', scopes: [`org:${org.id}`, `jam:${jam}`] }))
      setTimeout(() => { console.log('发送消息…'); c.sendMessage(jam, '用大约 100 字介绍一下你自己。').catch(e => console.log('发送失败', e.message.slice(0,120))) }, 600)
    }
    if (m.type === 'delta') {
      const t = m.delta?.type ?? '?'
      counts.set(t, (counts.get(t) ?? 0) + 1)
    }
  })
  setTimeout(() => { console.log('  [timeout]'); resolve() }, 35000)
})
console.log('\n=== delta 类型统计 ===')
for (const [k, v] of [...counts.entries()].sort()) console.log('  ' + k.padEnd(24), v)
if (counts.size === 0) console.log('  (没有收到任何 delta)')
try { ws.close() } catch {}
