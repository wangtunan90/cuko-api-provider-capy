import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })

// 用一个带明显历史痕迹的父会话，方便验证是否被继承
const parent = 'jam_01M8B5F5TW3GKWGFXZT2V3MVNZ'
const p = await c.readEvents(parent, { limit: 100 })
console.log('=== 父会话事件摘要 ===')
for (const ev of p.items ?? []) {
  const txt = JSON.stringify(ev.payload)
  console.log(' ', ev.kind.padEnd(12), txt.slice(0, 130))
}

// 新建侧线程，先不发消息，直接看它自带了什么
const r = await c.request('POST', `/orgs/${org.id}/jams/${parent}/side-threads`, { body: { requestId: crypto.randomUUID() } })
console.log('\n=== 新侧线程:', r.id, '===')
const fresh = await c.readEvents(r.id, { limit: 100 })
console.log('事件数:', (fresh.items ?? []).length)
for (const ev of fresh.items ?? []) {
  console.log('\n--- kind=' + ev.kind + ' state=' + ev.state + ' ---')
  console.log(JSON.stringify(ev.payload, null, 2).slice(0, 1800))
}
console.log('\nSIDE_JAM=' + r.id)
