import { readCookies, pickClerkCookies } from '../src/browser-login.js'

const cookies = await readCookies(9333)
const get = (n) => cookies.find((c) => c.name === n)?.value ?? null
const session = get('__session')
const uat = get('__client_uat') ?? get('__client_uat_VSH_4VZe')
console.log('__session len:', session?.length, '| __client_uat:', uat)

// 用 CDP 拿 sessionId
const list = await (await fetch('http://127.0.0.1:9333/json/list')).json()
const page = list.find((t) => t.type === 'page' && /capy\.ai/.test(t.url ?? ''))
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j) })
const evalInPage = (expression) => new Promise((resolve) => {
  const id = Math.floor(Math.random() * 1e9)
  const onMsg = (e) => { let m; try { m = JSON.parse(String(e.data)) } catch { return } if (m.id !== id) return; ws.removeEventListener('message', onMsg); resolve(m.result?.result?.value) }
  ws.addEventListener('message', onMsg)
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
})
const sid = await evalInPage('window.Clerk.session.id')
console.log('sessionId:', sid)

// 关键测试：用 cookie 换 token
const tryMint = async (label, headers) => {
  const res = await fetch('https://clerk.capy.ai/v1/client/sessions/' + encodeURIComponent(sid) + '/tokens', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}',
  })
  const t = await res.text()
  let azp = null
  try { azp = JSON.parse(Buffer.from(JSON.parse(t).jwt.split('.')[1], 'base64url').toString()).azp } catch {}
  console.log(label, '->', res.status, '| azp=' + azp, '| set-cookie=' + (res.headers.get('set-cookie') ?? '').slice(0, 40))
  return res.ok
}

await tryMint('cookie __session+uat', { Cookie: '__session=' + session + '; __client_uat=' + uat, Origin: 'https://capy.ai' })
await tryMint('cookie 仅 __session', { Cookie: '__session=' + session, Origin: 'https://capy.ai' })
ws.close()
