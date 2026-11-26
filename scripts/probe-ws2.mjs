import { getSessionToken } from '../src/capy/auth.js'
const { jwt } = await getSessionToken()
const orgId = 'org_01M8AZWYN5BAMVW398P7HJ78HX'

for (const variant of ['no-headers', 'with-headers', 'query-token']) {
  const url = variant === 'query-token'
    ? `wss://realtime-production.cloud.capy.ai/realtime?token=${encodeURIComponent(jwt)}`
    : 'wss://realtime-production.cloud.capy.ai/realtime'
  console.log('\n--- ' + variant + ' ---')
  const opts = variant === 'with-headers' ? { headers: { Origin: 'https://capy.ai' } } : undefined
  const ws = new WebSocket(url, opts)
  const got = []
  await new Promise((resolve) => {
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ type: 'auth', token: jwt }))
      setTimeout(() => ws.send(JSON.stringify({ type: 'subscribe', scopes: ['org:' + orgId] })), 400)
    })
    ws.addEventListener('message', (e) => got.push(String(e.data).slice(0, 120)))
    ws.addEventListener('error', (e) => got.push('ERR ' + (e.message ?? e.type)))
    ws.addEventListener('close', (e) => { got.push('CLOSE ' + e.code); resolve() })
    setTimeout(resolve, 7000)
  })
  console.log('  收到 ' + got.length + ' 条:', JSON.stringify(got.slice(0, 3)))
  try { ws.close() } catch {}
  await new Promise(r => setTimeout(r, 800))
}
