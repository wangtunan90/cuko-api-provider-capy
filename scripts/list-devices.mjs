import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const devices = await c.listDevices()
console.log('设备数:', devices.length)
for (const d of devices) {
  console.log([d.id, (d.name ?? '-').padEnd(24), 'connected=' + d.connected, 'host=' + (d.hostname ?? '-'), 'created=' + (d.createdAt ?? '-')].join(' | '))
}
