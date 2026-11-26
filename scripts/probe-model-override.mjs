/**
 * 验证：能否在 message 上覆盖 model + reasoningMode。
 * 这决定「一个账号暴露 3 个模型」是否成立。
 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, ulid } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })

const models = await c.listModels()
for (const m of models.filter(x => /particle-1|deepseek-v4.1-flash|glm-5\.3-flash/.test(x.id))) {
  console.log('目录:', m.id, '| efforts=' + JSON.stringify(m.efforts), '| default=' + m.defaultEffort)
}

const jam = (await c.request('POST', `/orgs/${org.id}/jams/jam_01M8B5DVAH9754Y7BRPZ7QFJ99/side-threads`, { body: { requestId: ulid() } })).id
console.log('\n侧线程:', jam, '(模板模型应为 particle-1)')

async function sendWith(model, reasoningMode) {
  const body = { text: '只回复两个字：收到。', model: { modelId: model, ...(reasoningMode ? { reasoningMode } : {}) } }
  const r = await c.request('POST', `/orgs/${org.id}/jams/${jam}/message`, { body })
  console.log('  发送 ->', r.deduped === false ? 'ok' : JSON.stringify(r))
}
async function servedModel() {
  const page = await c.readEvents(jam, { limit: 200 })
  const asst = (page.items ?? []).filter(e => e.kind === 'assistant').at(-1)
  return asst?.payload?.model ?? null
}

for (const [label, model, effort] of [
  ['deepseek-ads / high', 'deepseek/deepseek-v4.1-flash-ads', 'high'],
  ['glm-5.3-flash-ads / low', 'zai/glm-5.3-flash-ads', 'low'],
  ['particle-1 / medium', 'particle/particle-1', 'medium'],
]) {
  const before = ((await c.readEvents(jam, { limit: 200 })).items ?? []).length
  await sendWith(model, effort)
  const t0 = Date.now()
  while (Date.now() - t0 < 90000) {
    const items = (await c.readEvents(jam, { limit: 200 })).items ?? []
    const fresh = items.slice(before)
    const err = fresh.find(e => e.kind === 'error')
    if (err) { console.log(`  ${label} -> ERROR ` + JSON.stringify(err.payload).slice(0, 200)); break }
    const asst = fresh.filter(e => e.kind === 'assistant').at(-1)
    const done = fresh.some(e => e.kind === 'tool_result' && JSON.stringify(e.payload).includes('Message delivered'))
    if (done && asst) {
      console.log(`  ${label} -> 实际 model=` + JSON.stringify(asst.payload?.model) + ` (${((Date.now()-t0)/1000).toFixed(1)}s)`)
      break
    }
    await new Promise(r => setTimeout(r, 2000))
  }
}
