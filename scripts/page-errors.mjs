/** 用 CDP 打开管理页，抓控制台错误与未捕获异常。 */
const { spawn } = await import('node:child_process')
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--remote-debugging-port=9444', '--user-data-dir=C:\\Windows\\Temp\\capy-page-probe', 'about:blank'], { stdio: 'ignore' })
await new Promise(r => setTimeout(r, 2500))
const list = await (await fetch('http://127.0.0.1:9444/json/list')).json()
const page = list.find(t => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej) })
let id = 0
const send = (method, params = {}) => new Promise((resolve) => { const myId = ++id; const on = (e) => { let m; try { m = JSON.parse(String(e.data)) } catch { return } if (m.id !== myId) return; ws.removeEventListener('message', on); resolve(m.result) }; ws.addEventListener('message', on); ws.send(JSON.stringify({ id: myId, method, params })) })
ws.addEventListener('message', (e) => {
  let m; try { m = JSON.parse(String(e.data)) } catch { return }
  if (m.method === 'Runtime.exceptionThrown') console.log('[异常]', m.params.exceptionDetails.exception?.description?.slice(0, 400) ?? m.params.exceptionDetails.text)
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('[console.error]', m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300))
})
await send('Runtime.enable')
await send('Page.enable')
await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true })
await send('Page.navigate', { url: 'http://127.0.0.1:3100/?t=' + Date.now() + '#console' })
await new Promise(r => setTimeout(r, 5000))
const res = await send('Runtime.evaluate', { expression: 'JSON.stringify({models: document.getElementById("models").children.length, endpoint: document.getElementById("endpoint").textContent, hasNotice: !!document.getElementById("noticeText"), saveNoticeType: typeof saveNotice, noticeVal: document.getElementById("noticeText").value.slice(0, 40)})', returnByValue: true })
console.log('页面状态:', res?.result?.value)
try { ws.close() } catch {}
try { proc.kill() } catch {}
