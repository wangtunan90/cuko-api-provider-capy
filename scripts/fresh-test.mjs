/** 用全新会话验证端到端。 */
const res = await fetch('http://127.0.0.1:3100/v1/responses', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    cuckSessionId: 'cuck_' + crypto.randomUUID(),
    requestId: 'req_' + crypto.randomUUID(),
    model: 'particle/particle-1',
    input: [{ type: 'text', text: '你好' }],
  }),
})
console.log('HTTP', res.status)
const text = await res.text()
const frames = (text.match(/event: message/g) ?? []).length
const chars = [...text.matchAll(/"output":\["([^"]*)"\]/g)].reduce((a, m) => a + m[1].length, 0)
console.log('帧数:', frames, '| 正文:', chars, '字')
const done = /event: done[\s\S]*?"usage":(\{[^}]+\})/.exec(text)
if (done) console.log('usage:', done[1])
const err = /event: error[\s\S]*?data: (\{[^\n]+\})/.exec(text)
if (err) console.log('error:', err[1].slice(0, 200))
