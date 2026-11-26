/** 清空前：撤销并移除本账号里我们注册过的所有探针/无头设备。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const devices = await c.listDevices()
console.log('清点设备:', devices.length)
for (const d of devices) {
  console.log(' -', d.id, d.name, '| host=' + (d.hostname ?? '-'), '| connected=' + d.connected)
}
const targets = devices.filter((d) => /cuko|dsh-/i.test(d.name ?? '') || /dsh-|cuko/i.test(d.hostname ?? ''))
console.log('\n要删除的:', targets.map((d) => d.name).join(', ') || '(无)')
for (const d of targets) {
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/revoke`, { body: {} }) } catch {}
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/remove`, { body: {} }); console.log('  已移除', d.name) }
  catch (e) { console.log('  移除失败', d.name, e.message.slice(0, 100)) }
}
const rest = await c.listDevices()
console.log('\n剩余设备:', rest.map((d) => d.name).join(', ') || '(无)')
