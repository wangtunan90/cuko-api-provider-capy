import { readCookies, pickClerkCookies } from '../src/browser-login.js'

try {
  const list = await (await fetch('http://127.0.0.1:9333/json/list')).json()
  console.log('CDP targets:', list.length)
  for (const t of list) console.log('  ', t.type, '|', (t.url ?? '').slice(0, 70))
} catch (e) { console.log('CDP 不可用:', e.message) ; process.exit(0) }

try {
  const cookies = await readCookies(9333)
  console.log('\ncapy 相关 cookie:', cookies.length)
  for (const c of cookies) console.log('  ', c.domain, '|', c.name, '| len=' + String(c.value ?? '').length)
  const picked = pickClerkCookies(cookies)
  console.log('\n__client:', picked.clientToken ? '有 len=' + picked.clientToken.length : '无')
  console.log('__session:', picked.sessionCookie ? '有' : '无')
} catch (e) { console.log('读 cookie 失败:', e.message) }
