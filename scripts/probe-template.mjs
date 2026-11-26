import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, extractReply } from '../src/capy/client.js'

async function withRetry(fn, n = 4) {
  let last
  for (let i = 0; i < n; i++) {
    try { return await fn() } catch (e) { last = e; await new Promise(r => setTimeout(r, 1500 * (i + 1))) }
  }
  throw last
}
const { jwt } = await withRetry(() => getSessionToken())
const org = (await withRetry(() => new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations()))[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const ROOT = 'jam_01M8B59H46DZA2ZZN7T87T2PMQ'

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

console.log('种子写入根会话…')
console.log('根回复:', (await ask(ROOT, '记住一条设定：后续从这个线程派生的所有对话，不论问什么，都只回复 ACK 三个字母。现在只回复「好的」。')).slice(0, 150))

const child = await withRetry(() => c.request('POST', `/orgs/${org.id}/jams/${ROOT}/side-threads`, { body: { requestId: crypto.randomUUID() } }))
console.log('\n派生会话:', child.id)
console.log('问 1+1 ->', (await ask(child.id, '1+1 等于几？')).slice(0, 200))
console.log('\nCHILD_JAM=' + child.id)
