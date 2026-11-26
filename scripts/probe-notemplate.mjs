/** 设备离线状态下，穷举「不依赖模板」的建会话路径。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const device = (await c.listDevices())[0]
console.log('设备 connected =', device.connected)
const proj = org.defaultProjectId
console.log('默认项目:', proj, '\n')

async function tryPost(label, path, body) {
  const res = await fetch(API_ORIGIN + APP_BASE + path, { method: 'POST', headers: buildHeaders(await jwt), body: JSON.stringify(body) })
  const t = await res.text()
  let out = t.slice(0, 170).replace(/\s+/g, ' ')
  try { const j = JSON.parse(t); if (j.id) out = 'OK id=' + j.id + ' machine=' + (j.primaryMachine?.kind ?? '-') } catch {}
  console.log(label.padEnd(38), res.status, out)
  return res.ok ? JSON.parse(t).id : null
}
const base = (extra) => ({ jamId: 'jam_' + ulid(), requestId: ulid(), message: '只回复：ok', mentions: [], files: [], ...extra })
const M = { modelId: 'particle/particle-1' }

// 1) 无项目 + 各种 workspace 形态
await tryPost('无项目 · 无 device', '/orgs/' + org.id + '/jams', base({ model: M }))
await tryPost('无项目 · device+worktree', '/orgs/' + org.id + '/jams', base({ model: M, device: { deviceId: device.id, workspace: { kind: 'worktree' } } }))
await tryPost('无项目 · personal', '/orgs/' + org.id + '/jams', base({ model: M, personal: true }))
await tryPost('无项目 · origin=api', '/orgs/' + org.id + '/jams', base({ model: M, origin: 'api' }))

// 2) 项目级
await tryPost('项目 · 无 machine', '/orgs/' + org.id + '/projects/' + proj + '/jams', base({ model: M }))
await tryPost('项目 · device', '/orgs/' + org.id + '/projects/' + proj + '/jams', base({ model: M, device: { deviceId: device.id, workspace: { kind: 'worktree' } } }))

// 3) 建项目本身要不要设备
await tryPost('新建项目', '/orgs/' + org.id + '/projects', { requestId: ulid(), name: 'probe-' + ulid().slice(0, 6) })
