/**
 * 一次性引导：创建（或指定）模板根会话。
 *
 * ## 为什么需要它
 *
 * Cuko 的新对话要从**模板根会话**派生侧线程，而侧线程会继承父会话全部历史。
 * 所以模板必须是干净的、以后再也不动的。
 *
 * ## 注意：这一步需要 capy.exe 在线
 *
 * 建**根**会话（不是侧线程）时 Capy 要在你设备上创建目录，设备离线会被拒：
 *   capy/InvalidRequest: This device is offline
 * 这是整个方案唯一需要客户端在线的动作。
 *
 * 用法：
 *   npm run bootstrap                    创建新的干净模板
 *   node scripts/bootstrap.mjs --pin jam_xxx   把已有的空会话指定为模板
 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid } from '../src/capy/client.js'
import { loadConfig, saveConfig } from '../src/config.js'

const SEED = process.env.CAPY_TEMPLATE_SEED ?? '这是通过 API 接入的会话。回答保持简洁，直接给结论。'

async function withRetry(fn, n = 4) {
  let last
  for (let i = 0; i < n; i += 1) {
    try { return await fn() } catch (e) { last = e; await new Promise((r) => setTimeout(r, 1200 * (i + 1))) }
  }
  throw last
}

const cfg = loadConfig()
const { jwt } = await withRetry(() => getSessionToken())
const client = (orgId) => new CapyClient({ token: async () => jwt, orgId })

const orgs = await client('').listOrganizations()
const orgId = cfg.orgId ?? orgs[0].id
const c = client(orgId)

const pinIndex = process.argv.indexOf('--pin')
if (pinIndex !== -1) {
  const jamId = process.argv[pinIndex + 1]
  if (!jamId) throw new Error('--pin 后面要跟 jam id')
  await c.request('GET', '/orgs/' + orgId + '/jams/' + jamId)
  saveConfig({ templateJamId: jamId })
  console.log('已把 ' + jamId + ' 设为模板（注意：它已有的历史会被所有新对话继承）')
  process.exit(0)
}

const devices = await c.listDevices()
const device = devices?.[0]
if (!device) throw new Error('这个组织没有已注册的设备，无法创建模板会话')

const jamId = 'jam_' + ulid()
try {
  await c.request('POST', '/orgs/' + orgId + '/jams', {
    body: {
      jamId,
      requestId: ulid(),
      message: SEED,
      model: { modelId: 'particle/particle-1' },
      mentions: [],
      files: [],
      device: { deviceId: device.id, workspace: { kind: 'worktree' } },
    },
  })
} catch (e) {
  if (String(e.message).includes('offline')) {
    console.error('设备离线。请先启动 capy.exe 并登录，再重跑本脚本。')
    process.exit(2)
  }
  throw e
}

saveConfig({ templateJamId: jamId, orgId, deviceId: device.id })
console.log('模板会话已创建：' + jamId)
console.log('种子内容：' + SEED)
console.log('之后所有新对话都会继承这段种子。')
