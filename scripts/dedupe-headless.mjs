import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'
import { readDevice } from '../src/device.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const keep = readDevice()?.deviceId ?? null
console.log('保留:', keep)
for (const d of (await c.listDevices()).filter(x => /cuko-headless/i.test(x.name ?? '') && x.id !== keep)) {
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/revoke`, { body: {} }) } catch {}
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/remove`, { body: {} }); console.log('已删多余设备', d.id) } catch (e) { console.log('删除失败', e.message.slice(0, 60)) }
}
console.log('剩余:', (await c.listDevices()).map(d => d.name).join(', '))
