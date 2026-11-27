import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const all = await c.listDevices()
for (const d of all.filter(x => /^cuko-(stab|ic|probe|test|intercept)/i.test(x.name ?? ''))) {
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/revoke`, { body: {} }) } catch {}
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/remove`, { body: {} }); console.log('已删', d.name) } catch {}
}
console.log('剩余:', (await c.listDevices()).map(d => d.name).join(', '))
