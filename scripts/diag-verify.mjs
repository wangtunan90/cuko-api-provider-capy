import { readCookies, pickClerkCookies, saveCredential } from '../src/browser-login.js'
import { mintSessionToken } from '../src/capy/auth.js'

const cookies = await readCookies(9333)
const { clientToken } = pickClerkCookies(cookies)
console.log('__client:', clientToken ? 'len=' + clientToken.length : '无')
if (!clientToken) process.exit(1)

const res = await fetch('https://clerk.capy.ai/v1/client', { headers: { Authorization: 'Bearer ' + clientToken, Accept: 'application/json' } })
const body = await res.json()
const session = body?.response?.sessions?.[0]
const user = session?.user ?? body?.response?.user
console.log('/v1/client ->', res.status, '| userId:', user?.id, '| sessionId:', session?.id)
if (!session) { console.log('无 session'); process.exit(1) }
console.log('user.id =', user?.id)

const jwt = await mintSessionToken({ sessionId: session.id, clientToken })
const claims = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString())
console.log('换出 session token | azp =', claims.azp)
const api = await fetch('https://api.capy.ai/app/organizations', { headers: { Authorization: 'Bearer ' + jwt, Accept: 'application/json' } })
console.log('打 Capy API ->', api.status)
saveCredential({ userId: user?.id ?? null, sessionId: session.id, clientToken, source: 'browser' })
console.log('已保存凭据')
