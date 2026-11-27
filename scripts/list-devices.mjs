import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
for (const d of await c.listDevices()) {
  console.log([d.name.padEnd(22), d.id, 'connected=' + d.connected].join(' | '))
}
