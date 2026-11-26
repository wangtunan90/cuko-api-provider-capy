import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, extractReply } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const PARENT = 'jam_01M8B5F5TW3GKWGFXZT2V3MVNZ'

const r = await c.request('POST', `/orgs/${org.id}/jams/${PARENT}/side-threads`, { body: { requestId: crypto.randomUUID() } })
const jam = r.id
console.log('侧线程:', jam)
console.log('发送会触发工具的提示…')
await c.sendMessage(jam, '列出当前工作目录下的所有文件，用工具查。')

const t0 = Date.now()
while (Date.now() - t0 < 120000) {
  const page = await c.readEvents(jam, { limit: 100 })
  const items = page.items ?? []
  const reply = extractReply(items)
  if (reply.done || reply.errors.length) {
    console.log('耗时', ((Date.now()-t0)/1000).toFixed(1), 's')
    console.log('\n事件序列:')
    for (const ev of items) console.log('  ', ev.kind.padEnd(12), JSON.stringify(ev.payload).slice(0, 170))
    console.log('\n提取正文:', JSON.stringify(reply.text).slice(0, 200))
    console.log('错误:', reply.errors.join(' | ').slice(0, 200))
    await c.request('POST', `/orgs/${org.id}/jams/delete`, { body: { jamIds: [jam] } }).catch(() => {})
    break
  }
  await new Promise(x => setTimeout(x, 3000))
}
