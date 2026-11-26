const list = await (await fetch('http://127.0.0.1:9333/json/list')).json()
const page = list.find(t => t.type === 'page' && /capy\.ai/.test(t.url ?? ''))
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j) })
let id = 0
const call = (method, params = {}) => new Promise((resolve) => {
  const myId = ++id
  const onMsg = (e) => { let m; try { m = JSON.parse(String(e.data)) } catch { return } if (m.id !== myId) return; ws.removeEventListener('message', onMsg); resolve(m.result) }
  ws.addEventListener('message', onMsg)
  ws.send(JSON.stringify({ id: myId, method, params }))
})
await call('Network.enable')
const r = await call('Storage.getCookies')
const all = r?.cookies ?? []
console.log('全量 cookie 数:', all.length)
const capy = all.filter(c => /capy/i.test(c.domain))
for (const c of capy) console.log('  ', c.domain, '|', c.name, '| httpOnly=' + c.httpOnly, '| len=' + (c.value ?? '').length)
const names = new Set(capy.map(c => c.name))
console.log('\n含 __client?', names.has('__client'))
ws.close()
