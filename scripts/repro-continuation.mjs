/** 复现：deepseek 模型下第二轮（续接）出字情况。 */
const BASE = 'http://127.0.0.1:3100'
async function post(body) {
  const res = await fetch(BASE + '/v1/responses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const text = await res.text()
  const chars = [...text.matchAll(/"output":\["([^"]*)"\]/g)].reduce((a, m) => a + m[1].length, 0)
  const sid = /"providerSessionId":"([^"]+)"/.exec(text)?.[1]
  const err = /event: error[\s\S]*?data: (\{[^\n]+\})/.exec(text)
  console.log('  → 正文=' + chars + '字' + (sid ? ' session=' + sid : '') + (err ? ' error=' + err[1].slice(0, 120) : ''))
  return { chars, sid }
}

const cuckSessionId = 'cuck_' + crypto.randomUUID()
console.log('第一轮:')
const r1 = await post({ cuckSessionId, requestId: 'req_' + crypto.randomUUID(), model: 'deepseek/deepseek-v4.1-flash-ads', input: [{ type: 'text', text: '你好，简单介绍一下你自己' }] })
console.log('第二轮（续接）:')
const r2 = await post({ cuckSessionId, requestId: 'req_' + crypto.randomUUID(), providerSessionId: r1.sid, model: 'deepseek/deepseek-v4.1-flash-ads', input: [{ type: 'text', text: '再说一句话' }] })
console.log('\n结论: 第一轮 ' + r1.chars + ' 字, 第二轮 ' + r2.chars + ' 字')
