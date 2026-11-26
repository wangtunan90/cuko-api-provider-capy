import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, extractReply } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const PARENT = 'jam_01M8B5F5TW3GKWGFXZT2V3MVNZ'

async function sideThread() {
  const r = await c.request('POST', `/orgs/${org.id}/jams/${PARENT}/side-threads`, { body: { requestId: crypto.randomUUID() } })
  return r.id
}
async function ask(jam, text, timeoutMs = 90000) {
  await c.sendMessage(jam, text)
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    const page = await c.readEvents(jam, { limit: 100 })
    const r = extractReply(page.items ?? [])
    if (r.done || r.errors.length) return r.errors.length ? 'ERROR:' + r.errors[0] : r.text
    await new Promise(x => setTimeout(x, 2500))
  }
  return '(超时)'
}

const A = await sideThread()
console.log('会话A:', A)
console.log('A 记数字:', await ask(A, '请记住这个数字：42。只回复「记住了」。'))

const B = await sideThread()
console.log('会话B:', B)
console.log('B 问数字:', await ask(B, '我刚才让你记的数字是多少？只回复数字，不知道就回复「不知道」。'))

const A2 = await ask(A, '我刚才让你记的数字是多少？只回复数字。')
console.log('A 再问自己:', A2)
