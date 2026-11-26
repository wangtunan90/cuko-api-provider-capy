import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid, buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const device = (await c.listDevices())[0]
const proj = org.defaultProjectId

async function post(label, path, body) {
  const res = await fetch(API_ORIGIN + APP_BASE + path, { method: 'POST', headers: buildHeaders(await jwt), body: JSON.stringify(body) })
  const t = await res.text()
  if (!res.ok) { console.log(label.padEnd(32), res.status, t.slice(0, 120).replace(/\s+/g,' ')); return }
  const j = JSON.parse(t)
  console.log(label.padEnd(32), res.status, 'machine=' + j.primaryMachine?.kind, '| status=' + j.status, '| id=' + j.id)
  return j.id
}

const model = 'anthropic/claude-sonnet-4-6'
const mk = (extra) => ({ jamId: 'jam_' + ulid(), requestId: ulid(), message: '只回复两个字：你好。', model: { modelId: model }, mentions: [], files: [], ...extra })

const cloudJam = await post('项目 + 云端 small', '/orgs/' + org.id + '/projects/' + proj + '/jams', mk({ machineSize: 'small' }))
await post('项目 + 设备', '/orgs/' + org.id + '/projects/' + proj + '/jams', mk({ device: { deviceId: device.id, workspace: { kind: 'worktree' } } }))
await post('无项目 + 设备', '/orgs/' + org.id + '/jams', mk({ device: { deviceId: device.id, workspace: { kind: 'worktree' } } }))
if (cloudJam) console.log('CLOUD_JAM=' + cloudJam)
