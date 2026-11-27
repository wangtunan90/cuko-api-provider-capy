/** 逐个试轻档，看哪个真能不思考。 */
const BASE = 'http://127.0.0.1:3100'
const MID = 'deepseek/deepseek-v4.1-flash-ads'

async function run(effort) {
  await fetch(BASE + '/api/models', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: MID, enabled: true, effort }),
  })
  const res = await fetch(BASE + '/v1/responses', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cuckSessionId: 'cuck_' + crypto.randomUUID(),
      requestId: 'req_' + crypto.randomUUID(),
      model: MID,
      input: [{ type: 'text', text: '一句话回答：猫为什么怕黄瓜？' }],
    }),
  })
  const text = await res.text()
  const frames = [...text.matchAll(/event: message\ndata: (\{.*?\})/g)].map((m) => JSON.parse(m[1]))
  const think = frames.filter((f) => f.think)
  console.log(effort.padEnd(8), '→ think 帧=' + String(think.length).padStart(3) +
    '  思考字=' + String(think.reduce((a, f) => a + f.think.length, 0)).padStart(4))
}

for (const m of ['none', 'instant', 'minimal', 'low', 'max']) await run(m)
