/** 对所有 handler 回 200 + {}，观察 agent 后续要什么，并看是否出字。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, buildHeaders, API_ORIGIN, APP_BASE, extractReply } from '../src/capy/client.js'
import { enrollDevice, startTunnel } from '../src/device.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const withRetry = async (fn, n = 4) => { let l; for (let i = 0; i < n; i++) { try { return await fn() } catch (e) { l = e; await new Promise(r => setTimeout(r, 1200 * (i + 1))) } } throw l }
const call = async (m, p, b) => {
  const res = await withRetry(() => fetch(API_ORIGIN + APP_BASE + p, { method: m, headers: { ...buildHeaders(jwt), 'Content-Type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) }))
  return { status: res.status, body: await res.json().catch(() => null) }
}

const info = await enrollDevice({ orgId: org.id, call }, { name: 'cuko-probe2', hostname: 'cuko-probe2' })
const handlers = new Map()
const tunnel = startTunnel(info, {
  onInvoke: ({ body }) => {
    let h = '?'
    try { h = JSON.parse(body.toString('utf8')).handler ?? '?' } catch {}
    handlers.set(h, (handlers.get(h) ?? 0) + 1)
    return { status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from('{}') }
  },
})
await new Promise(r => setTimeout(r, 6000))

const jamId = 'jam_' + ulid()
console.log('建会话:', (await call('POST', `/orgs/${org.id}/jams`, {
  jamId, requestId: ulid(), message: '你好，简单介绍一下你自己。',
  model: { modelId: 'particle/particle-1' }, mentions: [], files: [],
  device: { deviceId: info.deviceId, workspace: { kind: 'worktree' } },
})).status)

const t0 = Date.now()
let done = false, text = ''
while (Date.now() - t0 < 100000) {
  const page = await withRetry(() => c.readEvents(jamId, { limit: 100 }))
  const r = extractReply(page.items ?? [])
  if (r.errors.length) { console.log('错误:', r.errors[0].slice(0, 150)); break }
  if (r.done) { done = true; text = r.text; break }
  await new Promise(x => setTimeout(x, 2000))
}
console.log('结果: done=' + done + ' 正文=' + text.length + '字 耗时=' + ((Date.now() - t0) / 1000).toFixed(1) + 's')
console.log('正文片段:', JSON.stringify(text.slice(0, 160)))
console.log('handler 统计:', JSON.stringify(Object.fromEntries(handlers)))
tunnel.stop()
console.log('PROBE2_DEVICE=' + info.deviceId)
