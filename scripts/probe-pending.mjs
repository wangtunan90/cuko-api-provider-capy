/** 高频轮询：看 assistant 事件是否会以 pending/流式状态出现。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const jam = (await c.request('POST', `/orgs/${org.id}/jams/jam_01M8B5DVAH9754Y7BRPZ7QFJ99/side-threads`, { body: { requestId: ulid() } })).id
console.log('会话:', jam)
const base = new Set(((await c.readEvents(jam, { limit: 200 })).items ?? []).map(e => e.id))
await c.sendMessage(jam, '用大约 150 字介绍你自己，分三点。')
const t0 = Date.now()
const states = new Map()
let lastSig = ''
while (Date.now() - t0 < 60000) {
  const items = (await c.readEvents(jam, { limit: 200 })).items ?? []
  const fresh = items.filter(e => !base.has(e.id))
  const sig = fresh.map(e => e.id + ':' + e.state + ':' + (JSON.stringify(e.payload).length)).join('|')
  if (sig !== lastSig) {
    lastSig = sig
    console.log(`+${((Date.now()-t0)/1000).toFixed(2)}s  新事件 ${fresh.length} 条`)
    for (const e of fresh) {
      states.set(e.kind + '/' + e.state, (states.get(e.kind + '/' + e.state) ?? 0) + 1)
      const len = JSON.stringify(e.payload).length
      console.log('     ' + e.kind + '/' + e.state + '  payloadLen=' + len)
    }
  }
  if (fresh.some(e => e.kind === 'tool_result' && JSON.stringify(e.payload).includes('Message delivered'))) break
  await new Promise(r => setTimeout(r, 250))
}
console.log('\n=== 出现过的 kind/state ===')
for (const [k, v] of [...states.entries()].sort()) console.log('  ' + k.padEnd(28), v)
