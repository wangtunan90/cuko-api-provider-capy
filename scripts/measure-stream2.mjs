const BASE = 'http://127.0.0.1:3100'
const t0 = Date.now()
const res = await fetch(BASE + '/v1/responses', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    cuckSessionId: 'cuck_' + crypto.randomUUID(), model: 'particle/particle-1', requestId: 'req_' + crypto.randomUUID(),
    input: [{ type: 'text', text: '请不要调用 message_user 工具，直接用普通助手文本回答：用 200 字介绍你自己。' }],
  }),
})
const reader = res.body.getReader(); const dec = new TextDecoder()
let buf = '', frames = 0, chars = 0
while (true) {
  const { done, value } = await reader.read(); if (done) break
  buf += dec.decode(value, { stream: true })
  let i
  while ((i = buf.indexOf('\n\n')) !== -1) {
    const block = buf.slice(0, i); buf = buf.slice(i + 2)
    if (block.startsWith(':')) continue
    const ev = /event: (\w+)/.exec(block)?.[1]
    const data = /data: (.+)/s.exec(block)?.[1]
    let p; try { p = JSON.parse(data) } catch { p = {} }
    const d = (p.output ?? []).join('')
    frames++; chars += d.length
    console.log(`  +${((Date.now()-t0)/1000).toFixed(2)}s ${ev} len=${d.length} 累计=${chars}`)
  }
}
console.log('\n帧数:', frames, '| 字数:', chars, '| 耗时:', ((Date.now()-t0)/1000).toFixed(2) + 's')
