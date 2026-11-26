import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const jams = (await c.listJams({ limit: 10 })).items
const src = jams.find(j => j.status === 'idle') ?? jams[0]
console.log('capy 关闭 | 基准会话:', src.id)

async function post(label, path, body) {
  const res = await fetch(API_ORIGIN + APP_BASE + path, { method: 'POST', headers: buildHeaders(await jwt), body: JSON.stringify(body) })
  const t = await res.text()
  let id
  try { id = JSON.parse(t).id } catch {}
  console.log(label.padEnd(28), res.status, (id ?? t.slice(0, 130)).replace(/\s+/g, ' '))
  return id
}

const forkCopy = await post('fork copy', `/orgs/${org.id}/jams/${src.id}/fork`, { requestId: ulid(), mode: 'copy' })
const forkSum  = await post('fork summary', `/orgs/${org.id}/jams/${src.id}/fork`, { requestId: ulid(), mode: 'summary' })
const side     = await post('side thread', `/orgs/${org.id}/jams/${src.id}/side-threads`, { requestId: ulid() })

for (const [label, id] of [['fork-copy', forkCopy], ['fork-summary', forkSum], ['side-thread', side]]) {
  if (!id) continue
  try {
    const r = await c.sendMessage(id, '只回复两个字：你好。')
    console.log('  发消息到', label, '->', JSON.stringify(r).slice(0, 90))
  } catch (e) { console.log('  发消息到', label, '失败:', e.message.slice(0, 160)) }
}
