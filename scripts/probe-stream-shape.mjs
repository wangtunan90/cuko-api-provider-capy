/** 看一次真实请求里，正文到底分几帧下来。 */
const BASE = 'http://127.0.0.1:3100'
const res = await fetch(BASE + '/v1/responses', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    cuckSessionId: 'cuck_' + crypto.randomUUID(),
    requestId: 'req_' + crypto.randomUUID(),
    model: 'deepseek/deepseek-v4.1-flash-ads',
    input: [{ type: 'text', text: '请用大约 300 字介绍你自己，分段说明。' }],
  }),
})
const text = await res.text()
const frames = [...text.matchAll(/event: message\ndata: (\{.*?\})/g)].map((m) => JSON.parse(m[1]))
const outFrames = frames.filter((f) => f.output)
const thinkFrames = frames.filter((f) => f.think)
const outChars = outFrames.reduce((a, f) => a + f.output.join('').length, 0)
console.log('总帧数:', frames.length)
console.log('think 帧:', thinkFrames.length, '| 总思考字:', thinkFrames.reduce((a, f) => a + f.think.length, 0))
console.log('output 帧:', outFrames.length, '| 总正文字:', outChars)
console.log('output 帧大小分布:', outFrames.map((f) => f.output.join('').length).join(','))
