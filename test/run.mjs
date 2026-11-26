/**
 * 离线单测：只测纯函数，不碰网络。
 * 运行：npm test
 */
import { extractReply, buildHeaders, ulid } from '../src/capy/client.js'
import { estimateUsage } from '../src/turn.js'
import { partialJsonText, mapUsage } from '../src/realtime.js'

const tests = []
const test = (name, fn) => tests.push({ name, fn })
const assert = (cond, msg) => { if (!cond) throw new Error(msg ?? '断言失败') }
assert.equal = (a, b, msg) => { if (a !== b) throw new Error((msg ?? '') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)) }

const assistant = (blocks, stopReason = 'end_turn') => ({ id: 'e' + Math.random(), kind: 'assistant', payload: { blocks, stopReason } })

test('正文从 message_user 的 args.text 取', () => {
  const r = extractReply([assistant([{ type: 'tool_use', toolName: 'message_user', args: { state: 'final', text: '你好' } }])])
  assert.equal(r.text, '你好')
})

test('thinking 不计入正文', () => {
  const r = extractReply([assistant([{ type: 'thinking', text: '想一下' }, { type: 'tool_use', toolName: 'message_user', args: { text: '答案' } }])])
  assert.equal(r.text, '答案')
  assert.equal(r.thinking, '想一下')
})

test('纯 text 块也能取到', () => {
  const r = extractReply([assistant([{ type: 'text', text: '直接回答' }])])
  assert.equal(r.text, '直接回答')
})

test('Message delivered 视为结束', () => {
  const r = extractReply([
    assistant([{ type: 'tool_use', toolName: 'message_user', args: { text: 'x' } }]),
    { id: 't1', kind: 'tool_result', payload: { blocks: [{ type: 'text', text: 'Message delivered.' }] } },
  ])
  assert(r.done, '应判定完成')
})

test('其它 tool_result 不算结束', () => {
  const r = extractReply([{ id: 't1', kind: 'tool_result', payload: { blocks: [{ type: 'text', text: 'something else' }] } }])
  assert(!r.done, '不应判定完成')
})

test('error 事件被收集并标记结束', () => {
  const r = extractReply([{ id: 'x', kind: 'error', payload: { code: 'model_unavailable', message: '模型不可用' } }])
  assert.equal(r.errors.length, 1)
  assert.equal(r.errors[0], '模型不可用')
  assert(r.done)
})

test('多段 message_user 会拼接', () => {
  const r = extractReply([
    assistant([{ type: 'tool_use', toolName: 'message_user', args: { text: '前半' } }]),
    assistant([{ type: 'tool_use', toolName: 'message_user', args: { text: '后半' } }]),
  ])
  assert.equal(r.text, '前半后半')
})

test('usage 估算：中文按字、英文按 4 字符', () => {
  const u = estimateUsage('你好', 'abcdefgh')
  assert.equal(u.input_tokens, 2)
  assert.equal(u.output_tokens, 2)
  assert.equal(u.total_tokens, 4)
})

test('请求头必须带 ads-models', () => {
  const h = buildHeaders('tok')
  assert.equal(h['x-capy-client-features'], 'message-edit,visual,ads-models')
  assert.equal(h['x-capy-client-surface'], 'web')
  assert(h.Authorization.startsWith('Bearer '), '要有 Bearer')
})

test('ulid 是 26 位 Crockford', () => {
  const id = ulid()
  assert.equal(id.length, 26)
  assert(/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id), '字符集不对: ' + id)
})

test('增量 JSON 能抽出未写完的 text', () => {
  assert.equal(partialJsonText('{"state": "final", "text": "你'), '你')
  assert.equal(partialJsonText('{"state":"final","text":"abc'), 'abc')
  assert.equal(partialJsonText('{"state":"final","text":'), '')
})

test('真实 usage 优先于估算', () => {
  const u = mapUsage({ inputTokens: 100, outputTokens: 20, totalTokens: 120 }, 'x', 'y')
  assert.equal(u.total_tokens, 120)
  const e = mapUsage(null, '你好', 'hi')
  assert(e.total_tokens > 0, '应回退估算')
})

let pass = 0
const failures = []
for (const t of tests) {
  try { await t.fn(); pass += 1; console.log('  ✓ ' + t.name) }
  catch (e) { failures.push([t.name, e.message]); console.log('  ✗ ' + t.name + ' -> ' + e.message) }
}
console.log('\n' + pass + '/' + tests.length + ' 通过')
if (failures.length > 0) process.exit(1)
