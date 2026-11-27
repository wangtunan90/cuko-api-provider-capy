/** 连上隧道待 150 秒，观察心跳与掉线。 */
import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'
import { enrollDevice, startTunnel } from '../src/device.js'

const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const call = async (m, p, b) => {
  const res = await fetch(API_ORIGIN + APP_BASE + p, { method: m, headers: { ...buildHeaders(jwt), 'Content-Type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) })
  return { status: res.status, body: await res.json().catch(() => null) }
}

const info = await enrollDevice({ orgId: org.id, call }, { name: 'cuko-stab2', hostname: 'cuko-stab2' })
console.log('设备:', info.deviceId)

const events = []
const tunnel = startTunnel(info, {
  onStatus: (s, d) => { events.push(Date.now() + ' status=' + s + (d ? ':' + d : '')); console.log('  status', s, d ?? '') },
  onInvoke: () => ({ status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify({ status: 'failed', error: { code: 'x', message: 'x' } })) }),
})

const t0 = Date.now()
await new Promise(r => setTimeout(r, 100000))
console.log('\n=== 100 秒内的连接事件 ===')
for (const e of events) console.log('  +' + ((Number(e.split(' ')[0]) - t0) / 1000).toFixed(0) + 's ' + e.split(' ').slice(1).join(' '))
const drops = events.filter(e => /closed|1006/.test(e)).length
console.log('掉线次数:', drops)
tunnel.stop()
console.log('STAB_DEVICE=' + info.deviceId)
