/** 在页面里探测 Clerk 能提供哪些凭据。 */
const list = await (await fetch('http://127.0.0.1:9333/json/list')).json()
const page = list.find(t => t.type === 'page' && /capy\.ai/.test(t.url ?? ''))
if (!page) { console.log('没有 capy.ai 页面'); process.exit(0) }
console.log('目标页面:', page.url)

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej) })
let id = 0
const evaluate = (expression) => new Promise((resolve) => {
  const myId = ++id
  const onMsg = (e) => {
    let m; try { m = JSON.parse(String(e.data)) } catch { return }
    if (m.id !== myId) return
    ws.removeEventListener('message', onMsg)
    resolve(m.result?.result ?? m.result)
  }
  ws.addEventListener('message', onMsg)
  ws.send(JSON.stringify({ id: myId, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
})

const exprs = {
  hasClerk: 'typeof window.Clerk',
  sessionId: 'window.Clerk?.session?.id ?? null',
  clientId: 'window.Clerk?.client?.id ?? null',
  localStorageKeys: 'Object.keys(localStorage).slice(0, 20)',
  clerkKeys: 'Object.keys(localStorage).filter(k => /clerk/i.test(k))',
  sessionObjKeys: 'Object.keys(window.Clerk?.session ?? {}).slice(0, 30)',
  clientObjKeys: 'Object.keys(window.Clerk?.client ?? {}).slice(0, 30)',
}
for (const [k, expr] of Object.entries(exprs)) {
  const r = await evaluate(expr)
  console.log('  ' + k + ' =', JSON.stringify(r?.value ?? r).slice(0, 220))
}

// 试着拿 session token（短命但能立刻验证可用性）
const tok = await evaluate('(async () => { try { return await window.Clerk.session.getToken() } catch (e) { return "ERR:" + e.message } })()')
const val = tok?.value
console.log('\nsession token:', typeof val === 'string' ? val.slice(0, 40) + '... len=' + val.length : JSON.stringify(val))
ws.close()
