import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, extractReply } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const jam = process.argv[2] ?? 'jam_225GFA5XF5HY93XY2M6098VTJ6'

for (let i = 0; i < 8; i++) {
  const page = await c.readEvents(jam, { limit: 100 })
  const items = page.items ?? []
  const reply = extractReply(items)
  console.log('poll', i, '| 事件', items.length, '| done', reply.done, '| 错误', reply.errors.join('|').slice(0,80), '| 正文', JSON.stringify(reply.text))
  if (reply.done || reply.errors.length) {
    console.log('\n全部事件 kind:')
    for (const ev of items) console.log('  ', ev.kind, '|', JSON.stringify(ev.payload).slice(0, 150))
    break
  }
  await new Promise(r => setTimeout(r, 4000))
}
const meta = await c.request('GET', `/orgs/${org.id}/jams/${jam}`)
console.log('\n会话元信息: status=' + meta.status, '| projectId=' + meta.projectId, '| title=' + JSON.stringify(meta.title))
console.log('lastModelId=' + meta.lastModelId)
