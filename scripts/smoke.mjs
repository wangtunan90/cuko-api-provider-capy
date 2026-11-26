/**
 * 冒烟测试：证明不启动 capy.exe 也能跑完一轮对话。
 *
 * 用法：node scripts/smoke.mjs [modelId]
 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, extractReply } from '../src/capy/client.js'

const modelId = process.argv[2] ?? 'deepseek/deepseek-v4.1-flash-ads'
const prompt = process.argv[3] ?? '用一句话自我介绍，不要用工具。'

const started = Date.now()
const { jwt, userId } = await getSessionToken()
console.log(`[smoke] 会话 token 就绪 userId=${userId} (${Date.now() - started}ms)`)

const client = new CapyClient({ token: async () => jwt, orgId: '' })
const orgs = await client.listOrganizations()
const org = orgs[0];
console.log(`[smoke] 组织 ${org.id} (${org.name})`)

const withOrg = new CapyClient({ token: async () => jwt, orgId: org.id })
const devices = await withOrg.listDevices()
const device = devices.find((d) => d.hardware?.formFactor) ?? devices[0]
if (!device) throw new Error('这个组织没有已注册的设备；无项目会话必须跑在设备上。')
console.log(`[smoke] 设备 ${device.id} (${device.name})`)

const created = await withOrg.createJam({ message: prompt, modelId, deviceId: device.id })
const jamId = created.id
console.log(`[smoke] 会话已建 ${jamId} model=${modelId}`)

for (let i = 0; i < 40; i += 1) {
  const page = await withOrg.readEvents(jamId, { limit: 100 })
  const reply = extractReply(page.items ?? [])
  if (reply.errors.length > 0) {
    console.log(`[smoke] 服务端报错: ${reply.errors.join(' | ')}`)
    process.exit(2)
  }
  if (reply.done) {
    console.log(`[smoke] 完成 (${((Date.now() - started) / 1000).toFixed(1)}s)`)
    console.log(`[smoke] thinking ${reply.thinking.length} 字`)
    console.log(`[smoke] 工具调用: ${reply.tools.map((t) => t.name).join(', ') || '(无)'}`)
    console.log('\n--- 回复正文 ---')
    console.log(reply.text || '(空)')
    process.exit(0)
  }
  await new Promise((r) => setTimeout(r, 2000))
}
console.log('[smoke] 超时未完成')
process.exit(1)
