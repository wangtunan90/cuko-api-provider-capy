import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, extractReply } from '../src/capy/client.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const jam = process.argv[2]
const page = await c.readEvents(jam, { limit: 200 })
const items = page.items ?? []
const r = extractReply(items)
console.log('事件数:', items.length, '| kinds:', items.map(e => e.kind).join(','))
const errs = items.filter(e => e.kind === 'error')
for (const e of errs) console.log('error:', JSON.stringify(e.payload).slice(0, 200))
console.log('正文:', JSON.stringify(r.text).slice(0, 400))
