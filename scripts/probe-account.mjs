import { getSessionToken, readStoredCredential } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'

const cred = readStoredCredential()
const r = await fetch('https://clerk.capy.ai/v1/client', { headers: { Authorization: 'Bearer ' + cred.clientToken, Accept: 'application/json' } })
const j = await r.json()
const user = j.response?.user ?? {}
console.log('user keys:', Object.keys(user).join(', '))
console.log('email_addresses:', JSON.stringify(user.email_addresses ?? null).slice(0, 200))
console.log('first_name:', user.first_name, '| last_name:', user.last_name)
const sess = j.response?.sessions?.[0] ?? {}
console.log('session:', sess.status, '| expire:', sess.expire_at ? new Date(sess.expire_at).toISOString() : '-')

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const dev = (await c.listDevices())[0]
console.log('\n设备字段:', Object.keys(dev).join(', '))
console.log(JSON.stringify(dev).slice(0, 700))
