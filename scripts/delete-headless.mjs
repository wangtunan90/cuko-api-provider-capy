/** 删掉所有 cuco-headless 残留设备（先 revoke 再 remove），保留真实设备。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })

const all = await c.listDevices()
console.log('当前设备:')
for (const d of all) console.log('  ' + d.name.padEnd(22) + ' ' + d.id + ' connected=' + d.connected)

const targets = all.filter((d) => /cuko-headless/i.test(d.name ?? ''))
console.log('\n待删除 ' + targets.length + ' 台')
for (const d of targets) {
  try { await c.request('POST', `/orgs/${org.id}/devices/${d.id}/revoke`, { body: {} }) } catch (e) { console.log('  revoke 跳过: ' + e.message.slice(0, 80)) }
  try {
    await c.request('POST', `/orgs/${org.id}/devices/${d.id}/remove`, { body: {} })
    console.log('  已删除 ' + d.name + ' ' + d.id)
  } catch (e) { console.log('  删除失败 ' + d.id + ': ' + e.message.slice(0, 120)) }
}

const rest = await c.listDevices()
console.log('\n剩余设备:')
for (const d of rest) console.log('  ' + d.name.padEnd(22) + ' ' + d.id + ' connected=' + d.connected)
