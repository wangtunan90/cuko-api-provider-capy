import { readCookies, pickClerkCookies } from '../src/browser-login.js'
try {
  const cookies = await readCookies(9333)
  console.log('cookie 总数:', cookies.length)
  const capy = cookies.filter(c => /capy/i.test(c.domain))
  for (const c of capy) console.log('  ', c.domain, '|', c.name, '| len=' + String(c.value ?? '').length)
  const { clientToken } = pickClerkCookies(cookies)
  console.log('\n__client:', clientToken ? 'len=' + clientToken.length : '无')
} catch (e) { console.log('读失败:', e.message) }
