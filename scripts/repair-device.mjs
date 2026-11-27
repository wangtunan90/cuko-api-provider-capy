/** 修复被测试脚本顶掉的 device.json：重新注册一台并验证能上线。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'
import { enrollDevice, startTunnel, readDevice } from '../src/device.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const call = async (m, p, b) => {
  const res = await fetch(API_ORIGIN + APP_BASE + p, { method: m, headers: { ...buildHeaders(jwt), 'Content-Type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) })
  return { status: res.status, body: await res.json().catch(() => null) }
}

console.log('修复前 device.json:', readDevice()?.deviceId ?? '(无)')
const info = await enrollDevice({ orgId: org.id, call }, { hostname: 'cuko-capy-headless', name: 'cuko-headless', persist: true })
console.log('新设备:', info.deviceId, '（已写入 device.json）')

let ready = false
const tunnel = startTunnel(info, {
  onStatus: (s, d) => { console.log('  status', s, d ?? ''); if (s === 'ready') ready = true },
  onInvoke: () => ({ status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify({ status: 'failed', error: { code: 'use_cuckoo_tools', message: 'x' } })) }),
})
await new Promise(r => setTimeout(r, 25000))
console.log('最终是否 ready:', ready)
const dev = (await call('GET', `/orgs/${org.id}/devices`)).body
console.log('服务端视角:', (Array.isArray(dev) ? dev : []).map(d => d.name + '=' + d.connected).join(', '))
tunnel.stop()
