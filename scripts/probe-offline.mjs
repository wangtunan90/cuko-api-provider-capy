import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, extractReply } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const jam = process.argv[2] ?? 'jam_01M8B5F5TW3GKWGFXZT2V3MVNZ'

for (let i = 0; i < 8; i++) {
  const page = await c.readEvents(jam, { limit: 100 })
  const items = page.items ?? []
  const reply = extractReply(items)
  console.log('poll', i, '| 事件', items.length, '| done', reply.done, '| 错误', reply.errors.length, '| 正文长度', reply.text.length)
  if (reply.done || reply.errors.length) {
    console.log('\n最后 4 条事件:')
    for (const ev of items.slice(-4)) console.log('  [' + ev.kind + '/' + ev.state + '] ' + JSON.stringify(ev.payload).slice(0, 220))
    console.log('\n正文:', reply.text.slice(0, 300) || '(空)')
    break
  }
  await new Promise(r => setTimeout(r, 4000))
}
