/** none 与 max 对比：思考帧数、reasoningTokens。 */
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
      input: [{ type: 'text', text: '用一句话回答：为什么天空是蓝色的？' }],
    }),
  })
  const text = await res.text()
  const frames = [...text.matchAll(/event: message\ndata: (\{.*?\})/g)].map((m) => JSON.parse(m[1]))
  const think = frames.filter((f) => f.think)
  const usage = /"usage":(\{[^}]+\})/.exec(text)
  let reasoning = null
  try { reasoning = JSON.parse(usage[1]).reasoning_tokens ?? null } catch {}
  console.log(effort.padEnd(5), '→ think 帧=' + think.length +
    ' 思考字=' + think.reduce((a, f) => a + f.think.length, 0) +
    ' reasoningTokens=' + reasoning)
}

await run('none')
await run('max')
await run('none')
