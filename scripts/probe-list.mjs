import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const list = await c.listJams({ limit: 50 })
console.log('会话总数:', list.items.length)
for (const j of list.items) {
  console.log(' ', j.id.padEnd(34), '| parent=' + (j.parentJamId ?? '-'), '| title=' + JSON.stringify(j.title).slice(0,40), '| status=' + j.status)
}
try {
  const one = await c.request('GET', `/orgs/${org.id}/jams/jam_MEBXG8CFE45CA67HYR68DGBK1N`)
  console.log('\n直接查 MEBXG8 ->', one.id, one.status)
} catch (e) { console.log('\n直接查 MEBXG8 ->', e.message.slice(0, 140)) }
