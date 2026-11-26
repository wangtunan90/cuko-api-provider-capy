import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid } from '../src/capy/client.js'
import { runTurnRealtime } from '../src/realtime.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const jam = (await c.request('POST', `/orgs/${org.id}/jams/jam_01M8B5DVAH9754Y7BRPZ7QFJ99/side-threads`, { body: { requestId: ulid() } })).id
console.log('会话:', jam)
const t0 = Date.now()
let n = 0
for await (const chunk of runTurnRealtime(
  { token: jwt, orgId: org.id, jamId: jam, send: (j, t) => c.sendMessage(j, t), text: '写一段 800 字左右的散文，主题是秋雨，段落要连贯。' },
  { timeoutMs: 120000 },
)) {
  if (chunk.type === 'delta') { n += 1; console.log(`  +${((Date.now()-t0)/1000).toFixed(2)}s delta #${n} len=${chunk.text.length} ${JSON.stringify(chunk.text.slice(0,40))}`) }
  else console.log(`  +${((Date.now()-t0)/1000).toFixed(2)}s ${chunk.type}`, JSON.stringify(chunk).slice(0, 180))
}
console.log('总增量段数:', n)
