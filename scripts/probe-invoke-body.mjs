/** 打印工具调用的请求体，看 agent 到底要什么。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'
import { enrollDevice, startTunnel } from '../src/device.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const withRetry = async (fn, n = 4) => { let l; for (let i = 0; i < n; i++) { try { return await fn() } catch (e) { l = e; await new Promise(r => setTimeout(r, 1200 * (i + 1))) } } throw l }
const call = async (m, p, b) => {
  const res = await withRetry(() => fetch(API_ORIGIN + APP_BASE + p, { method: m, headers: { ...buildHeaders(jwt), 'Content-Type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) }))
  return { status: res.status, body: await res.json().catch(() => null) }
}

const info = await enrollDevice({ orgId: org.id, call }, { name: 'cuko-probe', hostname: 'cuko-probe' })
console.log('设备:', info.deviceId)

let shown = 0
const tunnel = startTunnel(info, {
  onInvoke: ({ kind, path, body }) => {
    if (shown < 4) {
      shown += 1
      console.log('\n=== invoke ' + kind + ' ' + path + ' ===')
      console.log('  请求体(' + body.length + 'B): ' + body.toString('utf8').slice(0, 500))
    }
    return { status: 503, headers: { 'content-type': 'application/json' }, body: Buffer.from('{"error":"no_backend"}') }
  },
})
await new Promise(r => setTimeout(r, 6000))

const jamId = 'jam_' + ulid()
await call('POST', `/orgs/${org.id}/jams`, {
  jamId, requestId: ulid(), message: '帮我列出当前工作目录下的文件。',
  model: { modelId: 'particle/particle-1' }, mentions: [], files: [],
  device: { deviceId: info.deviceId, workspace: { kind: 'worktree' } },
})
await new Promise(r => setTimeout(r, 25000))
tunnel.stop()
console.log('\nPROBE_DEVICE=' + info.deviceId)
