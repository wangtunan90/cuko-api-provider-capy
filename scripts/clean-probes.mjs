import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const all = await c.listDevices()
const targets = all.filter(d => /^cuko-(test|probe)/i.test(d.name ?? ''))
console.log('待清理:', targets.map(d => d.name).join(', ') || '(无)')
for (const d of targets) {
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/revoke`, { body: {} }) } catch {}
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/remove`, { body: {} }); console.log('  已删', d.name) } catch (e) { console.log('  失败', d.name, e.message.slice(0, 80)) }
}
const rest = await c.listDevices()
console.log('剩余:', rest.map(d => d.name + '(connected=' + d.connected + ')').join(', '))
