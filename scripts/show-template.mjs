import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, extractReply } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const T = 'jam_01M8B5DVAH9754Y7BRPZ7QFZ99'.replace('QFZ', 'QFJ')

const meta = await c.request('GET', `/orgs/${org.id}/jams/${T}`)
console.log('模板会话:', meta.id)
console.log('标题:', JSON.stringify(meta.title), '| 创建于:', meta.createdAt, '| 模型:', meta.lastModelId)
const page = await c.readEvents(T, { limit: 100 })
console.log('事件数:', (page.items ?? []).length)
console.log('\n--- 里面实际有什么 ---')
for (const ev of page.items ?? []) {
  if (ev.kind === 'message') console.log('[用户] ' + JSON.stringify(ev.payload.text).slice(0, 160))
  else if (ev.kind === 'assistant') {
    for (const b of ev.payload.blocks ?? []) {
      if (b.type === 'tool_use' && b.args?.text) console.log('[助手] ' + JSON.stringify(b.args.text).slice(0, 160))
      else if (b.type === 'text') console.log('[助手] ' + JSON.stringify(b.text).slice(0, 160))
      else if (b.type === 'thinking') console.log('[思考] (' + b.text.length + ' 字)')
    }
  } else console.log('[' + ev.kind + ']')
}
