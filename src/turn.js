/**
 * 跑一轮对话，把它变成可以逐步消费的增量。
 *
 * ## 为什么是轮询而不是 WebSocket
 *
 * Capy 的 realtime 通道推的是 CDC 变更和 LLM delta，接起来要处理订阅生命周期
 * 与重连；而 events 接口本来就有游标语义，先按事件提交粒度出字足够用。
 * 轮询间隔 800ms，实测一轮 7~13s 的回复会分成 2~4 段吐出来。
 *
 * ## 什么时候算一轮结束
 *
 * Capy 是 agent，回复通过 message_user 工具投递，成功后系统回一条
 * tool_result「Message delivered.」—— 这个才是可靠的终止信号。
 * assistant 的 stopReason=end_turn **不是**：多步任务里它会中途出现。
 *
 * @module src/turn
 */

import { info as logInfo } from './log.js'

const DELIVERED = 'Message delivered.'

/**
 * @param {import('./capy/client.js').CapyClient} client
 * @param {string} jamId
 * @param {string} text
 * @param {{ pollIntervalMs?: number, timeoutMs?: number, signal?: AbortSignal, idleMs?: number }} [opts]
 * @returns {AsyncGenerator<{ type: 'delta', text: string } | { type: 'notice', text: string } | { type: 'done', usage: object } | { type: 'error', message: string }>}
 */
export async function* runTurn(client, jamId, text, opts = {}) {
  const {
    pollIntervalMs = 800,
    timeoutMs = 600_000,
    idleMs = 20_000,
    signal,
    send,
    fromScratch = false,
  } = opts

  const page0 = (await client.readEvents(jamId, { limit: 200 })).items ?? []
  // fromScratch：消息在建会话时就已发出，要连同已经产生的事件一起读，不能只等新事件
  const seen = new Set(fromScratch ? [] : page0.map((e) => e.id))
  await (send ?? ((j, t) => client.sendMessage(j, t)))(jamId, text)

  const startedAt = Date.now()
  let lastEventAt = Date.now()
  let emitted = ''
  let lastStopReason
  let round = 0

  while (Date.now() - startedAt < timeoutMs) {
    signal?.throwIfAborted?.()
    const page = await client.readEvents(jamId, { limit: 200 })
    const items = page.items ?? []
    let delivered = false
    let failure

    round += 1
    const fresh = items.filter((e) => !seen.has(e.id))
    if (fresh.length > 0) {
      logInfo('turn', 'poll#' + round + ' +' + (Date.now() - startedAt) + 'ms 新事件 ' + fresh.length + ' 条 [' + fresh.map((e) => e.kind).join(',') + ']')
    }

    for (const ev of fresh) {
      seen.add(ev.id)
      lastEventAt = Date.now()

      if (ev.kind === 'error') {
        failure = ev.payload?.message ?? JSON.stringify(ev.payload)
        continue
      }
      if (ev.kind === 'tool_result') {
        const block = ev.payload?.blocks?.[0]
        if (block?.text === DELIVERED) delivered = true
        continue
      }
      if (ev.kind !== 'assistant') continue

      lastStopReason = ev.payload?.stopReason
      for (const block of ev.payload?.blocks ?? []) {
        if (block.type === 'thinking') {
          if (block.text) yield { type: 'think', text: block.text }
          continue
        }
        if (block.type === 'text' && block.text) {
          emitted += block.text
          yield { type: 'delta', text: block.text }
          continue
        }
        if (block.type === 'tool_use' && block.toolName === 'message_user' && typeof block.args?.text === 'string') {
          emitted += block.args.text
          yield { type: 'delta', text: block.args.text }
        }
      }
    }

    if (failure !== undefined) {
      yield { type: 'error', message: failure }
      return
    }
    if (delivered) {
      logInfo('turn', 'poll 完成 正文=' + emitted.length + '字 轮数=' + round + ' 耗时=' + (Date.now() - startedAt) + 'ms')
      yield { type: 'done', usage: estimateUsage(text, emitted) }
      return
    }
    if (lastStopReason === 'end_turn' && emitted.length > 0 && Date.now() - lastEventAt >= idleMs) {
      yield { type: 'done', usage: estimateUsage(text, emitted) }
      return
    }
    await sleep(pollIntervalMs, signal)
  }

  if (emitted.length > 0) {
    yield { type: 'done', usage: estimateUsage(text, emitted) }
    return
  }
  yield { type: 'error', message: '本轮没有产生任何输出（Capy 侧可能未响应）' }
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener?.('abort', () => {
      clearTimeout(timer)
      reject(new Error('aborted'))
    }, { once: true })
  })
}

/**
 * Capy 没有现成的 token 计数字段，按字符数粗估。
 * Cuko 契约允许估算值，这里保持可追溯：中文按 1 字 ≈ 1 token，英文按 4 字符 ≈ 1 token。
 */
export function estimateUsage(input, output) {
  const count = (s) => {
    const cjk = (s.match(/[\u4e00-\u9fff]/g) ?? []).length
    const rest = s.length - cjk
    return cjk + Math.ceil(rest / 4)
  }
  const inputTokens = count(input)
  const outputTokens = count(output)
  return {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: inputTokens + outputTokens,
  }
}
