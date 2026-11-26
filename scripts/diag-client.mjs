import { readCookies } from '../src/browser-login.js'
const cookies = await readCookies(9333)
const get = (n) => cookies.find((c) => c.name === n)?.value ?? null
const session = get('__session')
const uat = get('__client_uat')
const cookieHeader = [session ? '__session=' + session : '', uat ? '__client_uat=' + uat : ''].filter(Boolean).join('; ')

for (const [label, url, init] of [
  ['GET /v1/client', 'https://clerk.capy.ai/v1/client', { headers: { Cookie: cookieHeader, Origin: 'https://capy.ai' } }],
  ['POST /v1/client', 'https://clerk.capy.ai/v1/client', { method: 'POST', headers: { Cookie: cookieHeader, Origin: 'https://capy.ai', 'Content-Type': 'application/x-www-form-urlencoded' }, body: '' }],
]) {
  const res = await fetch(url, init)
  const sc = res.headers.getSetCookie ? res.headers.getSetCookie() : []
  const names = sc.map((c) => c.split('=')[0])
  const body = await res.text()
  console.log(label, '->', res.status, '| set-cookie:', names.join(',') || '(none)')
  if (res.ok) console.log('   body 前 200:', body.slice(0, 200))
}
