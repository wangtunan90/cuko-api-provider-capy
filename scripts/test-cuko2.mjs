const BASE = 'http://127.0.0.1:' + (process.env.PORT ?? 3100)

async function post(body) {
  const res = await fetch(BASE + '/v1/responses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const raw = await res.text()
  if (!res.ok) return { status: res.status, body: raw.slice(0, 200) }
  const frames = []
  for (const block of raw.split('\n\n')) {
    if (!block.trim() || block.startsWith(':')) continue
    const ev = /event: (\w+)/.exec(block)?.[1]
    const data = /data: (.+)/s.exec(block)?.[1]
    let parsed; try { parsed = JSON.parse(data) } catch { parsed = data }
    frames.push({ event: ev, data: parsed })
  }
  return { status: res.status, frames }
}
const textOf = (r) => (r.frames ?? []).filter(f => f.event === 'message').map(f => (f.data.output ?? []).join('')).join('')

const cuck = 'cuck_' + crypto.randomUUID()
const fixedReq = 'req_fixed_' + crypto.randomUUID()

console.log('=== A. 幂等：同一 requestId 连发两次 ===')
const a1 = await post({ cuckSessionId: cuck, model: 'particle/particle-1', requestId: fixedReq, input: [{ type: 'text', text: '只回复：A' }] })
console.log('  第 1 次 ->', a1.status, JSON.stringify(textOf(a1)))
const a2 = await post({ cuckSessionId: cuck, model: 'particle/particle-1', requestId: fixedReq, input: [{ type: 'text', text: '只回复：A' }] })
console.log('  第 2 次 ->', a2.status, a2.body ? a2.body.slice(0, 120) : JSON.stringify(textOf(a2)))

console.log('\n=== B. 压缩（type=compress，带完整历史、无 session）===')
const b = await post({
  cuckSessionId: 'cuck_' + crypto.randomUUID(),
  model: 'particle/particle-1',
  requestId: 'req_c_' + crypto.randomUUID(),
  type: 'compress',
  input: [
    { type: 'text', text: '# 角色\n你是一个简洁的助手。' },
    { type: 'text', text: '用户:\n我最喜欢的数字是 88。' },
    { type: 'text', text: '助手:\n好的，记住了 88。' },
    { type: 'text', text: '用户:\n我最喜欢的数字是多少？' },
  ],
})
const bSid = (b.frames ?? []).find(f => f.data?.providerSessionId)?.data.providerSessionId
console.log('  状态:', b.status, '| 新 session:', bSid ?? '(无)')
console.log('  正文:', JSON.stringify(textOf(b)))

console.log('\n=== C. 用压缩得到的新 session 续接 ===')
if (bSid) {
  const c = await post({ cuckSessionId: 'cuck_x', providerSessionId: bSid, model: 'particle/particle-1', requestId: 'req_d_' + crypto.randomUUID(), input: [{ type: 'text', text: '刚才那个数字加 2 是多少？只回复数字。' }] })
  console.log('  正文:', JSON.stringify(textOf(c)))
}
