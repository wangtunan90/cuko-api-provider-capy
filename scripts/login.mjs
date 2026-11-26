/**
 * 浏览器登录：打开 Chrome，等你在页面里登录 capy.ai，然后自动抓凭据保存。
 *
 * 用法：npm run login
 *      node scripts/login.mjs --port 9333 --timeout 300
 */
import { launchChrome, readCookies, pickClerkCookies, saveCredential, readCredential, DEBUG_PORT, SIGN_IN_URL } from '../src/browser-login.js'

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name)
  return i === -1 ? fallback : process.argv[i + 1]
}
const port = Number(arg('port', DEBUG_PORT))
const timeoutSec = Number(arg('timeout', 300))

const existing = readCredential()
if (existing && !process.argv.includes('--force')) {
  console.log('已有保存的登录态：userId=' + existing.userId + '（要重新登录加 --force）')
}

console.log('启动 Chrome…')
const { exe } = launchChrome({ port })
console.log('  ' + exe)
console.log('  请在打开的窗口里登录 capy.ai，最长等待 ' + timeoutSec + ' 秒…')

const deadline = Date.now() + timeoutSec * 1000
let cred = null
while (Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 2000))
  let cookies
  try { cookies = await readCookies(port) } catch { continue }
  const { clientToken, sessionCookie } = pickClerkCookies(cookies)
  if (!clientToken || !sessionCookie) continue

  // 用 client token 查一次 /v1/client，确认登录态有效并拿到 userId / sessionId
  const res = await fetch('https://clerk.capy.ai/v1/client', {
    headers: { Authorization: 'Bearer ' + clientToken, Accept: 'application/json' },
  })
  if (!res.ok) continue
  const body = await res.json()
  const user = body?.response?.user
  const session = body?.response?.sessions?.[0]
  if (!user?.id || !session?.id) continue

  cred = saveCredential({
    userId: user.id,
    sessionId: session.id,
    clientToken,
    email: user.email_addresses?.[0]?.email_address ?? null,
    firstName: user.first_name ?? null,
  })
  break
}

if (cred === null) {
  console.error('超时：没有检测到登录完成。可以重跑本命令，登录态会保留在这个独立 profile 里。')
  process.exit(2)
}

console.log('\n登录成功')
console.log('  userId : ' + cred.userId)
console.log('  email  : ' + (cred.email ?? '(未取到)'))
console.log('  凭据已保存到 data/credential.json')
console.log('\n可以关闭这个 Chrome 窗口了。')
