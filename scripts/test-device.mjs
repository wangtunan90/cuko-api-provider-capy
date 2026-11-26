/** 用固化后的守护模块跑一遍：上线 -> 建会话 -> 发消息 -> 收到回复。 */
import { writeDevice, startTunnel } from '../src/device.js'
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, extractReply, buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'

const info = writeDevice({
  deviceId: process.argv[2], token: process.argv[3], hostname: 'cuko-capy-headless',
  os: 'win32', arch: 'x86_64', orgId: process.argv[4],
})

const statuses = []
const tunnel = startTunnel(info, { onStatus: (s, d) => statuses.push(s + (d ? ':' + d : '')) })
await new Promise(r => setTimeout(r, 5000))
console.log('隧道状态:', statuses.join(' -> '))

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const dev = (await c.listDevices()).find(d => d.id === info.deviceId)
console.log('设备在线:', dev?.connected)

const body = { jamId: 'jam_' + ulid(), requestId: ulid(), message: '只回复两个字：你好。', model: { modelId: 'particle/particle-1' }, mentions: [], files: [],
  device: { deviceId: info.deviceId, workspace: { kind: 'worktree' } } }
const res = await fetch(API_ORIGIN + APP_BASE + `/orgs/${org.id}/jams`, { method: 'POST', headers: buildHeaders(await jwt), body: JSON.stringify(body) })
const jam = JSON.parse(await res.text()).id
console.log('建会话:', res.status, jam)

if (jam) {
  await c.sendMessage(jam, '再说一遍。')
  const t0 = Date.now()
  while (Date.now() - t0 < 60000) {
    const r = extractReply((await c.readEvents(jam, { limit: 100 })).items ?? [])
    if (r.errors.length) { console.log('错误:', r.errors.join('|').slice(0,200)); break }
    if (r.done) { console.log('回复:', JSON.stringify(r.text)); break }
    await new Promise(x => setTimeout(x, 3000))
  }
}
tunnel.stop()
