/**
 * 对本地 Provider 做一轮 Cuko 契约测试：新对话 → 续接 → 压缩。
 */
const BASE = 'http://127.0.0.1:' + (process.env.PORT ?? 3100)

async function post(body) {
  const res = await fetch(BASE + '/v1/responses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) { console.log('  HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200)); return { frames: [] } }
  const text = await res.text()
  const frames = []
  for (const block of text.split('\n\n')) {
    if (!block.trim() || block.startsWith(':')) continue
    const ev = /event: (\w+)/.exec(block)?.[1]
    const data = /data: (.+)/s.exec(block)?.[1]
    let parsed
    try { parsed = JSON.parse(data) } catch { parsed = data }
    frames.push({ event: ev, data: parsed })
  }
  return { frames }
}

const cuckSessionId = 'cuck_' + crypto.randomUUID()
const req = (n) => 'req_' + n + '_' + crypto.randomUUID()

console.log('=== 1. 新对话（无 providerSessionId）===')
const t0 = Date.now()
const r1 = await post({ cuckSessionId, model: 'particle/particle-1', requestId: req(1), input: [{ type: 'text', text: '只回复两个字：你好。' }] })
const sid = r1.frames.find((f) => f.data?.providerSessionId)?.data.providerSessionId
let text = ''
for (const f of r1.frames) {
  if (f.event === 'message') text += (f.data.output ?? []).join('')
  if (f.event === 'done') console.log('  done usage=' + JSON.stringify(f.data.usage))
  if (f.event === 'error') console.log('  error ' + JSON.stringify(f.data))
}
console.log('  首帧带 session:', sid ? 'YES ' + sid : 'NO')
console.log('  正文:', JSON.stringify(text))
console.log('  耗时:', ((Date.now() - t0) / 1000).toFixed(1) + 's')

console.log('\n=== 2. 续接（带 providerSessionId）===')
const t1 = Date.now()
const r2 = await post({ cuckSessionId, providerSessionId: sid, model: 'particle/particle-1', requestId: req(2), input: [{ type: 'text', text: '我刚才让你说的是什么？只回复那几个字。' }] })
let text2 = ''
for (const f of r2.frames) {
  if (f.event === 'message') text2 += (f.data.output ?? []).join('')
  if (f.event === 'error') console.log('  error ' + JSON.stringify(f.data))
}
console.log('  正文:', JSON.stringify(text2))
console.log('  耗时:', ((Date.now() - t1) / 1000).toFixed(1) + 's')

console.log('\n=== 3. 幂等（重复 requestId）===')
const dup = await post({ cuckSessionId, providerSessionId: sid, model: 'particle/particle-1', requestId: req(2), input: [{ type: 'text', text: '重复' }] })
console.log('  结果:', JSON.stringify(dup).slice(0, 160))
