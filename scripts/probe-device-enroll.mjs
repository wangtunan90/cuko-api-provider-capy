/** 探针：不带桌面端，注册一台我们自己的设备。 */
import { getSessionToken } from '../src/capy/auth.js'
import { buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto'

const { jwt } = await getSessionToken()
const H = { ...buildHeaders(jwt), 'Content-Type': 'application/json' }
const call = async (method, path, body) => {
  const res = await fetch(API_ORIGIN + APP_BASE + path, { method, headers: H, ...(body ? { body: JSON.stringify(body) } : {}) })
  const t = await res.text()
  let parsed; try { parsed = JSON.parse(t) } catch { parsed = t }
  return { status: res.status, body: parsed }
}

// 1) 发起设备码
const start = await call('POST', '/devices/code', { hostname: 'dsh-probe', os: 'win32', arch: 'x86_64' })
console.log('1) start:', start.status, JSON.stringify(start.body).slice(0, 300))
if (start.status >= 300) process.exit(1)
const { userCode, deviceCode, verificationUrl } = start.body
console.log('   userCode =', userCode, '| 验证地址 =', verificationUrl)

// 2) 用网页会话批准（这就是「浏览器登录」之后我们替用户点的那一下）
const orgs = await call('GET', '/organizations')
const orgId = orgs.body[0].id
const approve = await call('POST', '/orgs/' + orgId + '/devices/code/approve', { userCode, name: 'dsh-probe-device' })
console.log('2) approve:', approve.status, JSON.stringify(approve.body).slice(0, 200))

// 3) 轮询拿凭据
for (let i = 0; i < 5; i++) {
  const poll = await call('POST', '/devices/code/poll', { deviceCode })
  console.log('3) poll', i, ':', poll.status, JSON.stringify(poll.body).slice(0, 400))
  if (poll.body?.status === 'approved') {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    console.log('\n   enrolled 内容:', JSON.stringify(poll.body.enrolled ?? poll.body).slice(0, 400))
    console.log('   本地生成 Ed25519 密钥对，公钥长度:', publicKey.export({ format: 'der', type: 'spki' }).length)
    break
  }
  await new Promise(r => setTimeout(r, (poll.body?.pollIntervalSeconds ?? 2) * 1000))
}
