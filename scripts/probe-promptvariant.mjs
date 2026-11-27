/** 比较 promptVariant: default vs minimal 的提示词规模与工具行为。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, buildHeaders, API_ORIGIN, APP_BASE, extractReply } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const device = (await c.listDevices())[0]
console.log('设备:', device.name, '| connected=', device.connected)

async function trial(label, extra) {
  const jamId = 'jam_' + ulid()
  const body = {
    jamId, requestId: ulid(),
    message: '你好',
    model: { modelId: 'particle/particle-1' },
    mentions: [], files: [],
    device: { deviceId: device.id, workspace: { kind: 'worktree' } },
    ...extra,
  }
  const res = await fetch(API_ORIGIN + APP_BASE + `/orgs/${org.id}/jams`, {
    method: 'POST', headers: buildHeaders(jwt), body: JSON.stringify(body),
  })
  const t = await res.text()
  console.log('\n' + label + ' -> 建会话', res.status, res.ok ? '' : t.slice(0, 120))
  if (!res.ok) return

  const t0 = Date.now()
  let usage = null, kinds = new Set(), chars = 0
  while (Date.now() - t0 < 100000) {
    const page = await c.readEvents(jamId, { limit: 100 })
    const items = page.items ?? []
    for (const ev of items) {
      if (ev.kind === 'assistant') {
        for (const b of ev.payload?.blocks ?? []) {
          if (b.type === 'tool_use') kinds.add('tool:' + b.toolName)
          if (b.type === 'text') { kinds.add('text'); chars += b.text.length }
        }
      }
      if (ev.kind === 'error') { kinds.add('error'); console.log('   error:', JSON.stringify(ev.payload).slice(0, 120)) }
    }
    const r = extractReply(items)
    if (r.done && items.some(e => e.kind === 'assistant')) break
    await new Promise(x => setTimeout(x, 2000))
  }
  console.log('   事件:', [...kinds].join(',') || '(无)', '| 正文', chars, '字 | 耗时', ((Date.now() - t0) / 1000).toFixed(1) + 's')
  await c.request('POST', `/orgs/${org.id}/jams/delete`, { body: { jamIds: [jamId] } }).catch(() => {})
}

await trial('A. default', {})
await trial('B. minimal', { promptVariant: 'minimal' })
