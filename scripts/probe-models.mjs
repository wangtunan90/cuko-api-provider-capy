import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'
async function withRetry(fn, n = 4) { let last; for (let i = 0; i < n; i++) { try { return await fn() } catch (e) { last = e; await new Promise(r => setTimeout(r, 1200*(i+1))) } } throw last }
const { jwt } = await withRetry(() => getSessionToken())
const org = (await withRetry(() => new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations()))[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const models = await c.listModels()
const ads = models.filter(m => /-ads$/.test(m.id) || m.ads)
console.log('=== 带 -ads 或 ads 字段的模型 ===')
for (const m of ads) console.log(' ', m.id.padEnd(42), m.name, '| ads=' + JSON.stringify(m.ads), '| pricing=' + JSON.stringify(m.pricing))
const free = models.filter(m => m.pricing && m.pricing.input === 0 && m.pricing.output === 0)
console.log('\n=== 零定价模型 ===')
for (const m of free) console.log(' ', m.id.padEnd(42), m.name)
console.log('\n总模型数:', models.length)
