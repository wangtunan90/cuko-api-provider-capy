import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const all = await c.listDevices()
const targets = all.filter(d => /cuko-/i.test(d.name ?? '') && !/WangYongPeng/i.test(d.name ?? ''))
console.log('待清理 ' + targets.length + ' 台:', targets.map(d => d.name).join(', '))
for (const d of targets) {
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/revoke`, { body: {} }) } catch {}
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/remove`, { body: {} }) } catch {}
}
const rest = await c.listDevices()
console.log('剩余:', rest.map(d => d.name + '(connected=' + d.connected + ')').join(', '))
