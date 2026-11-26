/** 验证管理端改的思考强度真的下发到 Capy。 */
const BASE = 'http://127.0.0.1:3100'
const post = async (p, body) => (await fetch(BASE + p, { method: 'POST', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })).json()
const put = async (p, body) => (await fetch(BASE + p, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()

import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })

async function run(model, label) {
  const r = await fetch(BASE + '/v1/responses', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cuckSessionId: 'cuck_' + crypto.randomUUID(), model, requestId: 'req_' + crypto.randomUUID(), input: [{ type: 'text', text: '只回复：ok' }] }),
  })
  const raw = await r.text()
  const sid = /"providerSessionId":"(jam_[^"]+)"/.exec(raw)?.[1]
  const page = await c.readEvents(sid, { limit: 200 })
  const asst = (page.items ?? []).filter(e => e.kind === 'assistant').at(-1)
  console.log(label.padEnd(28), '-> reasoningMode =', asst?.payload?.model?.reasoningMode, '| model =', asst?.payload?.model?.modelId)
  // 清理
  await c.request('POST', `/orgs/${org.id}/jams/delete`, { body: { jamIds: [sid] } }).catch(() => {})
}

const M = 'deepseek/deepseek-v4.1-flash-ads'
await put('/api/models', { id: M, effort: 'low' })
await run(M, '管理端设为 low')

await put('/api/models', { id: M, effort: 'max' })
await run(M, '管理端设为 max')

await put('/api/models', { id: M, effort: 'high' })
await run(M, '恢复 high')
