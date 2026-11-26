import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid } from '../src/capy/client.js'
import { runTurnRealtime } from '../src/realtime.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const jam = (await c.request('POST', `/orgs/${org.id}/jams/jam_01M8B5DVAH9754Y7BRPZ7QFJ99/side-threads`, { body: { requestId: ulid() } })).id
console.log('会话:', jam)
const t0 = Date.now()
let d = 0, th = 0, thSample = []
for await (const chunk of runTurnRealtime(
  { token: jwt, orgId: org.id, jamId: jam, send: (j, t) => c.sendMessage(j, t), text: '不要调用 message_user，直接用文本回答：为什么天空是蓝色的？讲清瑞利散射。' },
  { timeoutMs: 120000 },
)) {
  if (chunk.type === 'delta') d += chunk.text.length
  else if (chunk.type === 'think') { th += chunk.text.length; if (thSample.length < 5) thSample.push(chunk.text) }
  else console.log(`  +${((Date.now()-t0)/1000).toFixed(2)}s ${chunk.type}`)
}
console.log('正文', d, '字 | 思考', th, '字')
console.log('思考样本:', JSON.stringify(thSample))
