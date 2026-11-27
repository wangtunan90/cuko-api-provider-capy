/** 验证 openBrowser 的几种写法，哪个真的能唤出浏览器。 */
import http from 'node:http'
import { spawn, exec } from 'node:child_process'

const PORT = 3999
let hits = 0
const srv = http.createServer((req, res) => { hits += 1; res.end('ok') })
await new Promise(r => srv.listen(PORT, '127.0.0.1', r))
const url = 'http://127.0.0.1:' + PORT + '/ping'

const variants = [
  ['spawn cmd /c start "" url（现状）', () => spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref()],
  ['spawn cmd /c start "" "<url>"（整串）', () => spawn('cmd', ['/c', 'start "" "' + url + '"'], { detached: true, stdio: 'ignore', windowsHide: true }).unref()],
  ['exec start "" url', () => exec('start "" "' + url + '"', () => {})],
  ['rundll32 FileProtocolHandler', () => spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' }).unref()],
]

for (const [label, fn] of variants) {
  hits = 0
  try { fn() } catch (e) { console.log(label, '抛错:', e.message); continue }
  await new Promise(r => setTimeout(r, 4000))
  console.log(label.padEnd(38), '->', hits > 0 ? '✅ 浏览器确实打开了' : '❌ 没有请求')
}

srv.close()
