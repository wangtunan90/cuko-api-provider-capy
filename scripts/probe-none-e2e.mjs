/** 端到端：把 deepseek 设成 none，确认没有思考、正文不重复。 */
const BASE = 'http://127.0.0.1:3100'
const MID = 'deepseek/deepseek-v4.1-flash-ads'

const put = await fetch(BASE + '/api/models', {
  method: 'PUT', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ id: MID, enabled: true, effort: 'none' }),
})
console.log('设置 none →', put.status)

const info = await (await fetch(BASE + '/api/info')).json()
const row = info.models.find((m) => m.id === MID)
console.log('接口回报: effort=' + row.effort + ' efforts=' + row.efforts.join(','))

const res = await fetch(BASE + '/v1/responses', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    cuckSessionId: 'cuck_' + crypto.randomUUID(),
    requestId: 'req_' + crypto.randomUUID(),
    model: MID,
    input: [{ type: 'text', text: '用一句话回答：今天适合出门吗？' }],
  }),
})
const text = await res.text()
const frames = [...text.matchAll(/event: message\ndata: (\{.*?\})/g)].map((m) => JSON.parse(m[1]))
const think = frames.filter((f) => f.think)
const out = frames.filter((f) => f.output)
const body = out.map((f) => f.output.join('')).join('')
console.log('think 帧:', think.length, '| output 帧:', out.length, '| 正文长度:', body.length)
console.log('帧大小:', out.map((f) => f.output.join('').length).join(','))
console.log('正文:', JSON.stringify(body.slice(0, 120)))
const err = /event: error[\s\S]*?data: (\{[^\n]+\})/.exec(text)
if (err) console.log('error:', err[1].slice(0, 150))
