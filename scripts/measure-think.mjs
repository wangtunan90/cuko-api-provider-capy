const BASE = 'http://127.0.0.1:3100'
const t0 = Date.now()
const res = await fetch(BASE + '/v1/responses', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    cuckSessionId: 'cuck_' + crypto.randomUUID(), model: 'particle/particle-1', requestId: 'req_' + crypto.randomUUID(),
    input: [{ type: 'text', text: '不要调用 message_user，直接用文本回答：为什么天空是蓝色的？讲清瑞利散射。' }],
  }),
})
const reader = res.body.getReader(); const dec = new TextDecoder()
let buf = '', frames = 0, out = 0, think = 0
const samples = []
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
    const o = (p.output ?? []).join(''); const th = p.think ?? ''
    if (o.length) out += o.length
    if (th.length) think += th.length
    frames++
    if (th.length > 0 && samples.length < 6) {
      samples.push(`  +${((Date.now()-t0)/1000).toFixed(2)}s ${ev} think="${th.slice(0,40)}" out=${JSON.stringify(o.slice(0,20))}`)
    }
  }
}
console.log(samples.join('\n'))
console.log(`\n帧数=${frames} 正文字数=${out} 思考字数=${think} 耗时=${((Date.now()-t0)/1000).toFixed(2)}s`)
