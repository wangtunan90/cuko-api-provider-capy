import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const PARENT = 'jam_01M8B5F5TW3GKWGFXZT2V3MVNZ'
const created = []
const t0 = Date.now()
for (let i = 0; i < 6; i++) {
  try {
    const r = await c.request('POST', `/orgs/${org.id}/jams/${PARENT}/side-threads`, { body: { requestId: crypto.randomUUID() } })
    created.push(r.id)
    console.log('side', i, '->', r.id, '| status', r.status, '| 累计', created.length)
  } catch (e) {
    console.log('side', i, '失败:', e.message.slice(0, 160))
    break
  }
}
console.log('\n创建', created.length, '个，耗时', ((Date.now()-t0)/1000).toFixed(1), 's')

// 清理
try {
  const del = await c.request('POST', `/orgs/${org.id}/jams/delete`, { body: { jamIds: created } })
  console.log('批量删除 ->', JSON.stringify(del).slice(0, 200))
} catch (e) {
  console.log('删除失败:', e.message.slice(0, 200))
  // 试单个
  try {
    await c.request('POST', `/orgs/${org.id}/jams/delete`, { body: { jamId: created[0] } })
    console.log('单个删除 OK')
  } catch (e2) { console.log('单个删除也失败:', e2.message.slice(0, 200)) }
}
