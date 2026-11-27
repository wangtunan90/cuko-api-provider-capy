/** 看模型目录里和"思考"相关的字段，以及 Capy 接不接受 none/off。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const models = await c.request('GET', '/models')
const ids = ['deepseek/deepseek-v4.1-flash-1017', 'zai/glm-5.3-flash', 'particle/particle-1', 'deepseek/deepseek-v4.1-flash-ads']
for (const m of (Array.isArray(models) ? models : [])) {
  if (!ids.includes(m.id) && !m.id.includes('deepseek') && !m.id.includes('glm')) continue
  const keys = Object.keys(m)
  console.log('\n=== ' + m.id + ' ===')
  console.log('  字段:', keys.join(','))
  for (const k of ['efforts', 'defaultEffort', 'reasoning', 'reasoningMode', 'supportsReasoning', 'capabilities']) {
    if (m[k] !== undefined) console.log('  ' + k + ' = ' + JSON.stringify(m[k]).slice(0, 160))
  }
}
