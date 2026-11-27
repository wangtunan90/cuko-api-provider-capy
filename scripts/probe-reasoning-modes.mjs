/** 试 reasoningMode 的几种"关闭思考"取值，看 Capy 是否接受、是否真的不思考。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, buildHeaders, API_ORIGIN, APP_BASE, extractReply } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const device = (await c.listDevices()).find((d) => d.connected) ?? (await c.listDevices())[0]
const call = async (m, p, b) => {
  const res = await fetch(API_ORIGIN + APP_BASE + p, { method: m, headers: { ...buildHeaders(jwt), 'Content-Type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) })
  return { status: res.status, body: await res.json().catch(() => null) }
}

for (const mode of ['none', 'off', 'disabled']) {
  const jamId = 'jam_' + ulid()
  const created = await call('POST', `/orgs/${org.id}/jams`, {
    jamId, requestId: ulid(), message: '你好，用一句话介绍你自己',
    model: { modelId: 'deepseek/deepseek-v4.1-flash-ads', reasoningMode: mode },
    mentions: [], files: [],
    device: { deviceId: device.id, workspace: { kind: 'worktree' } },
  })
  if (created.status !== 200) {
    console.log(mode.padEnd(10), '→ 建会话失败', created.status, JSON.stringify(created.body).slice(0, 120))
    continue
  }
  await new Promise((r) => setTimeout(r, 12000))
  const page = await c.readEvents(jamId, { limit: 200 })
  const items = page.items ?? []
  let thinking = 0, text = 0
  for (const ev of items) {
    if (ev.kind !== 'assistant') continue
    for (const b of ev.payload?.blocks ?? []) {
      if (b.type === 'thinking') thinking += (b.text ?? '').length
      if (b.type === 'text') text += (b.text ?? '').length
    }
  }
  const r = extractReply(items)
  console.log(mode.padEnd(10), '→ 建会话 200 | 思考字=' + thinking + ' 正文字=' + (text || r.text.length))
}
