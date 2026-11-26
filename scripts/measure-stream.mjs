/** 测量 SSE 帧到达节奏，判断是否逐 token 流式。 */
const BASE = 'http://127.0.0.1:' + (process.env.PORT ?? 3100)
const t0 = Date.now()
const res = await fetch(BASE + '/v1/responses', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    cuckSessionId: 'cuck_' + crypto.randomUUID(),
    model: 'particle/particle-1',
    requestId: 'req_' + crypto.randomUUID(),
    input: [{ type: 'text', text: '用大约 200 字介绍一下你自己，分三点，直接给正文。' }],
  }),
})

const reader = res.body.getReader()
const decoder = new TextDecoder()
let buffer = ''
let frames = 0
let chars = 0
console.log('HTTP', res.status, '| content-type:', res.headers.get('content-type'))

while (true) {
  const { done, value } = await reader.read()
  if (done) break
  buffer += decoder.decode(value, { stream: true })
  let idx
  while ((idx = buffer.indexOf('\n\n')) !== -1) {
    const block = buffer.slice(0, idx)
    buffer = buffer.slice(idx + 2)
    if (block.startsWith(':')) { console.log(`  +${((Date.now()-t0)/1000).toFixed(2)}s  keepalive`); continue }
    const ev = /event: (\w+)/.exec(block)?.[1]
    const data = /data: (.+)/s.exec(block)?.[1]
    let parsed; try { parsed = JSON.parse(data) } catch { parsed = data }
    const delta = (parsed?.output ?? []).join('')
    frames += 1
    chars += delta.length
    console.log(`  +${((Date.now()-t0)/1000).toFixed(2)}s  ${ev}  len=${delta.length}  累计=${chars}`)
  }
}
console.log('\n总帧数:', frames, '| 总字数:', chars, '| 总耗时:', ((Date.now()-t0)/1000).toFixed(2) + 's')
