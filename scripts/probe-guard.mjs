/** 测：用户消息里的指令能否压制 agent 的工具调用；顺便看系统提示词的规模。 */
const BASE = 'http://127.0.0.1:3100'

async function run(label, text) {
  const res = await fetch(BASE + '/v1/responses', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cuckSessionId: 'cuck_' + crypto.randomUUID(),
      requestId: 'req_' + crypto.randomUUID(),
      model: 'particle/particle-1',
      input: [{ type: 'text', text }],
    }),
  })
  const raw = await res.text()
  const done = /"usage":(\{[^}]+\})/.exec(raw)
  let usage = null
  try { usage = JSON.parse(done[1]) } catch {}
  const frames = (raw.match(/event: message/g) ?? []).length
  const chars = [...raw.matchAll(/"output":\["([^"]*)"\]/g)].reduce((a, m) => a + m[1].length, 0)
  console.log(label)
  console.log('  usage: input=' + (usage?.input_tokens ?? '?') + ' output=' + (usage?.output_tokens ?? '?') + ' | 帧=' + frames + ' 正文=' + chars + '字')
  const err = /event: error\ndata: (\{[^\n]+\})/.exec(raw)
  if (err) console.log('  error:', err[1].slice(0, 140))
}

await run('A. 裸问“你好”', '你好')
await run('B. 加“纯聊天”约束', [
  '你现在是一个纯聊天助手，不是编程 agent。',
  '硬性要求：不要调用任何工具（message_user、read、bash 等一律不要），不要读写文件，',
  '不要询问工作区，直接像普通对话模型那样用文本回答。',
  '',
  '用户：你好',
].join('\n'))
