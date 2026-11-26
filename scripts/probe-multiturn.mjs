import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, extractReply } from '../src/capy/client.js'

async function withRetry(fn, n = 4) { let last; for (let i = 0; i < n; i++) { try { return await fn() } catch (e) { last = e; await new Promise(r => setTimeout(r, 1500*(i+1))) } } throw last }
const { jwt } = await withRetry(() => getSessionToken())
const org = (await withRetry(() => new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations()))[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const TEMPLATE = 'jam_01M8B59H46DZA2ZZN7T87T2PMQ'

async function ask(jam, text, timeoutMs = 150000) {
  const before = (await withRetry(() => c.readEvents(jam, { limit: 200 }))).items?.length ?? 0
  await withRetry(() => c.sendMessage(jam, text))
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    const page = await withRetry(() => c.readEvents(jam, { limit: 200 }))
    const fresh = extractReply((page.items ?? []).slice(before))
    if (fresh.done || fresh.errors.length) return fresh.errors.length ? 'ERR:' + fresh.errors[0] : fresh.text
    await new Promise(x => setTimeout(x, 2500))
  }
  return '(超时)'
}

const child = await withRetry(() => c.request('POST', `/orgs/${org.id}/jams/${TEMPLATE}/side-threads`, { body: { requestId: crypto.randomUUID() } }))
console.log('会话:', child.id)
console.log('T1 记数字:', (await ask(child.id, '请记住数字 7391。只回复「好」。')).slice(0, 60))
console.log('T2 问数字:', (await ask(child.id, '我刚才让你记的数字是多少？只回复数字。')).slice(0, 80))
console.log('T3 再加一:', (await ask(child.id, '把它加 1 是多少？只回复数字。')).slice(0, 80))
