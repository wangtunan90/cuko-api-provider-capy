const list = await (await fetch('http://127.0.0.1:9444/json/list')).json()
const page = list.find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j) })
let id = 0
const send = (method, params = {}) => new Promise((resolve) => {
  const myId = ++id
  const on = (e) => { let m; try { m = JSON.parse(String(e.data)) } catch { return } if (m.id !== myId) return; ws.removeEventListener('message', on); resolve(m.result) }
  ws.addEventListener('message', on); ws.send(JSON.stringify({ id: myId, method, params }))
})
await send('Page.navigate', { url: 'http://127.0.0.1:3124/?t=' + Date.now() })
await new Promise((r) => setTimeout(r, 5000))
const res = await send('Runtime.evaluate', {
  expression: '[...document.querySelectorAll("select[data-effort]")].map(s => [...s.options].map(o => o.text + "=" + o.value).join("|")).join("\\n")',
  returnByValue: true,
})
console.log(res?.result?.value ?? '(空)')
ws.close()
