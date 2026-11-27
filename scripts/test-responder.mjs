/**
 * 验证：假设备能应答工具调用后，是否不再卡死。
 * 步骤：注册设备 -> 起隧道（带应答） -> 建会话发消息 -> 看耗时与是否出字。
 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, buildHeaders, API_ORIGIN, APP_BASE, extractReply } from '../src/capy/client.js'
import { enrollDevice, startTunnel } from '../src/device.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const withRetry = async (fn, n = 4) => { let last; for (let i = 0; i < n; i++) { try { return await fn() } catch (e) { last = e; await new Promise(r => setTimeout(r, 1500 * (i + 1))) } } throw last }
const call = async (m, p, b) => {
  const res = await withRetry(() => fetch(API_ORIGIN + APP_BASE + p, { method: m, headers: { ...buildHeaders(jwt), 'Content-Type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) }))
  const t = await res.text()
  let body; try { body = JSON.parse(t) } catch { body = t }
  return { status: res.status, body }
}

console.log('注册临时设备…')
const info = await enrollDevice({ orgId: org.id, call }, { name: 'cuko-test', hostname: 'cuko-test' })
console.log('  设备:', info.deviceId)

let invokes = 0
const tunnel = startTunnel(info, {
  onStatus: (s, d) => console.log('  隧道:', s + (d ? ':' + d : '')),
  onInvoke: ({ kind, path }) => {
    invokes += 1
    console.log('  ← invoke ' + kind + ' ' + path)
    return { status: 503, headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify({ error: 'no_execution_backend' })) }
  },
})
await new Promise(r => setTimeout(r, 6000))

const dev = (await c.listDevices()).find(d => d.id === info.deviceId)
console.log('  服务端看到 connected =', dev?.connected)

const jamId = 'jam_' + ulid()
const created = await call('POST', `/orgs/${org.id}/jams`, {
  jamId, requestId: ulid(), message: '你好',
  model: { modelId: 'particle/particle-1' }, mentions: [], files: [],
  device: { deviceId: info.deviceId, workspace: { kind: 'worktree' } },
})
console.log('建会话:', created.status)
const t0 = Date.now()
let chars = 0, done = false
while (Date.now() - t0 < 90000) {
  const page = await withRetry(() => c.readEvents(jamId, { limit: 100 }))
  const r = extractReply(page.items ?? [])
  if (r.errors.length) { console.log('  错误:', r.errors[0].slice(0, 120)); break }
  if (r.done) { chars = r.text.length; done = true; break }
  await new Promise(x => setTimeout(x, 2000))
}
console.log(`结果: done=${done} 正文=${chars}字 耗时=${((Date.now() - t0) / 1000).toFixed(1)}s invoke次数=${invokes}`)
tunnel.stop()
await new Promise(r => setTimeout(r, 1500))
console.log('TEST_DEVICE=' + info.deviceId)
