const token = process.argv[2]
if (!token) { console.log('usage: node probe-hello2.mjs <capyd_token>'); process.exit(1) }
const deviceId = process.argv[3]
console.log('token 前缀:', token.slice(0, 6), '| deviceId:', deviceId)

const url = 'wss://device-tunnel-production.cloud.capy.ai/tunnel'
for (const mode of ['wait-ping', 'send-now']) {
  console.log('\n--- ' + mode + ' ---')
  const ws = new WebSocket(url, { headers: { Authorization: 'Bearer ' + token } })
  const got = []
  await new Promise((resolve) => {
    ws.addEventListener('open', () => {
      console.log('  [open]')
      if (mode === 'send-now') send()
    })
    let sent = false
    const send = () => {
      if (sent) return
      sent = true
      console.log('  [send hello]')
      ws.send(JSON.stringify({ type: 'hello', contractVersion: 2, deviceId, hostname: 'dsh-probe', os: 'win32', workspaces: [], clientVersion: '0.10.0' }))
    }
    ws.addEventListener('message', (e) => {
      const d = String(e.data)
      got.push(d)
      console.log('  [msg]', d.slice(0, 200))
      if (mode === 'wait-ping' && d.includes('ping')) send()
    })
    ws.addEventListener('error', (e) => console.log('  [error]', e.message || e.type || '(empty)'))
    ws.addEventListener('close', (e) => { console.log('  [close]', e.code, JSON.stringify(e.reason)); resolve() })
    setTimeout(resolve, 10000)
  })
  console.log('  收到', got.length, '帧')
  try { ws.close() } catch {}
  await new Promise(r => setTimeout(r, 800))
}
