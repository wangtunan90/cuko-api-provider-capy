/** 用不同请求头试隧道握手，看 open 能不能触发。 */
import fs from 'node:fs'
const dev = JSON.parse(fs.readFileSync('data/device.json', 'utf8'))
const URL_T = 'wss://device-tunnel-production.cloud.capy.ai/tunnel'

const variants = [
  ['仅 Bearer', { Authorization: 'Bearer ' + dev.token }],
  ['Bearer + UA', { Authorization: 'Bearer ' + dev.token, 'User-Agent': 'Capy/0.10.0' }],
  ['Bearer + UA + Origin', { Authorization: 'Bearer ' + dev.token, 'User-Agent': 'Capy/0.10.0', Origin: 'https://capy.ai' }],
]

for (const [label, headers] of variants) {
  const result = await new Promise((resolve) => {
    let ws
    const done = (v) => { try { ws?.close() } catch {}; resolve(v) }
    const timer = setTimeout(() => done('超时（open 未触发）'), 8000)
    try { ws = new WebSocket(URL_T, { headers }) } catch (e) { clearTimeout(timer); return resolve('构造失败: ' + e.message) }
    ws.addEventListener('open', () => { clearTimeout(timer); done('open 成功') })
    ws.addEventListener('error', (e) => { clearTimeout(timer); done('error: ' + (e?.error?.message ?? e?.message ?? e?.type)) })
    ws.addEventListener('close', (ev) => { clearTimeout(timer); if (ev.code !== 1005 && ev.code !== 1006) done('close code=' + ev.code) })
  })
  console.log(label.padEnd(22), '->', result)
}
