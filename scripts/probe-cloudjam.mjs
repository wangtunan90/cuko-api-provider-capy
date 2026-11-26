import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, extractReply } from '../src/capy/client.js'

async function withRetry(fn, n = 4) { let e; for (let i = 0; i < n; i++) { try { return await fn() } catch (x) { e = x; await new Promise(r => setTimeout(r, 1200 * (i + 1))) } } throw e }

const { jwt } = await withRetry(() => getSessionToken())
const org = (await withRetry(() => new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations()))[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const proj = org.defaultProjectId

const jam = (await c.request('POST', `/orgs/${org.id}/projects/${proj}/jams`, {
  body: { jamId: 'jam_' + ulid(), requestId: ulid(), message: '只回复两个字：你好。', model: { modelId: 'particle/particle-1' }, mentions: [], files: [] },
})).id
console.log('云会话:', jam)
const t0 = Date.now()
let last = 0
while (Date.now() - t0 < 120000) {
  const page = await c.readEvents(jam, { limit: 100 })
  const items = page.items ?? []
  const r = extractReply(items)
  if (items.length !== last) { last = items.length; console.log('  事件', items.length, '| kinds=' + items.map(e => e.kind).join(',')) }
  if (r.errors.length) { console.log('  错误:', r.errors.join('|').slice(0, 200)); break }
  if (r.done) { console.log('\n完成', ((Date.now()-t0)/1000).toFixed(1) + 's | 正文:', JSON.stringify(r.text)); break }
  await new Promise(x => setTimeout(x, 2000))
}
const meta = await c.request('GET', `/orgs/${org.id}/jams/${jam}`)
console.log('primaryMachine:', JSON.stringify(meta.primaryMachine))
