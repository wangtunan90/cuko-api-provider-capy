import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const ORPHAN = 'device_01M8B938XSJXVKESPK51JFDEB4'
const act = async (label, fn) => { try { const r = await fn(); console.log(label + ' ->', JSON.stringify(r ?? {}).slice(0, 100)) } catch (e) { console.log(label + ' 失败: ' + e.message.slice(0, 140)) } }
await act('revoke', () => c.request('POST', `/orgs/${org.id}/devices/${ORPHAN}/revoke`, { body: {} }))
await act('remove', () => c.request('POST', `/orgs/${org.id}/devices/${ORPHAN}/remove`, { body: {} }))
const rest = await c.listDevices()
console.log('剩余设备:', rest.map(d => d.name + '(' + (d.connected ? '在线' : '离线') + ')').join(', '))
