/**
 * 通过 realtime WebSocket 跑一轮对话，拿到逐 token 增量。
 *
 * ## 为什么需要它
 *
 * HTTP 的 /events 接口只在 assistant 消息**提交后**才返回，实测一条 429 字的回复
 * 是 +6.5s 一次性到齐的。真正的增量只走 realtime 通道。
 *
 * ## 握手顺序（踩过）
 *
 * 先发 auth，**不要等回执**，隔 400ms 直接发 subscribe。
 * 服务端收到 subscribe 才回 subscribed；等 subscribed 再 subscribe 会死锁。
 *
 * ## 正文在哪
 *
 * Capy 是 agent，可见正文是 message_user 工具的参数，以 tool-input-delta
 * 分片流下来，形如 {"state": "final", "text": "..."}。所以要边收边解析出 text。
 *
 * @module src/realtime
 */

import { info as logInfo, warn as logWarn } from './log.js'

const WS_URL = 'wss://realtime-production.cloud.capy.ai/realtime'
const AUTH_DELAY_MS = 400

/**
 * 从分片累积的 JSON 文本里抽出 "text" 字段的当前值。
 * 分片可能停在字符串中间，所以按未闭合处理，只返回已确定的部分。
 *
 * @param {string} raw
 * @returns {string}
 */
export function partialJsonText(raw) {
  const key = raw.search(/"text"\s*:\s*"/)
  if (key === -1) return ''
  let i = raw.indexOf('"', raw.indexOf(':', key) + 1)
  if (i === -1) return ''
  i += 1
  let out = ''
  while (i < raw.length) {
    const ch = raw[i]
    if (ch === '\\') {
      const next = raw[i + 1]
      if (next === undefined) break
      if (next === 'n') out += '\n'
      else if (next === 't') out += '\t'
      else if (next === 'r') out += '\r'
      else if (next === 'u') {
        const hex = raw.slice(i + 2, i + 6)
        if (hex.length < 4) break
        out += String.fromCharCode(parseInt(hex, 16))
        i += 6
        continue
      } else out += next
      i += 2
      continue
    }
    if (ch === '"') break
    out += ch
    i += 1
  }
  return out
}

/**
 * 跑一轮对话。
 *
 * @param {object} deps
 * @param {string} deps.token session JWT
 * @param {string} deps.orgId
 * @param {string} deps.jamId
 * @param {(jamId: string, text: string) => Promise<any>} deps.send
 * @param {string} deps.text
 * @param {{ timeoutMs?: number, signal?: AbortSignal }} [opts]
 * @returns {AsyncGenerator<{ type: 'delta', text: string } | { type: 'think', text: string } | { type: 'done', usage: object } | { type: 'error', message: string }>}
 */
export async function* runTurnRealtime(deps, opts = {}) {
  const { token, orgId, jamId, send, text } = deps
  const { timeoutMs = 600_000, signal, stallMs } = opts

  const queue = []
  let notify = null
  let closed = false
  const push = (item) => {
    queue.push(item)
    notify?.()
  }

  /**
   * 单次连接。失败原因要尽量取全：
   * undici 的 error 事件只有 type，真正的异常挂在 e.error 上，
   * 之前只读 e.message 就得到一句空的「WS 连接失败: 」。
   */
  const connectOnce = () => new Promise((resolve, reject) => {
    const sock = new WebSocket(WS_URL)
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try { sock.close() } catch {}
      reject(new Error('WS 连接超时 15s'))
    }, 15_000)
    sock.addEventListener('open', () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(sock)
    })
    sock.addEventListener('error', (e) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      const detail = e?.error?.message ?? e?.message ?? (e?.error && String(e.error)) ?? (e?.type === 'error' ? '网络层直接断开' : e?.type) ?? '未知原因'
      reject(new Error('WS 连接失败: ' + detail))
    })
    sock.addEventListener('close', (ev) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(new Error('WS 握手被关闭 code=' + ev.code + ' reason=' + (ev.reason || '无')))
    })
  })

  let ws = null
  let lastErr = null
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      ws = await connectOnce()
      logInfo('realtime', 'WS 连接成功（第 ' + attempt + ' 次）jam=' + jamId.slice(0, 18))
      break
    } catch (e) {
      lastErr = e
      logWarn('realtime', '第 ' + attempt + '/3 次连接失败：' + e.message)
      if (attempt < 3) await sleep(600 * attempt)
    }
  }
  if (ws === null) {
    yield { type: 'error', code: 'ws_connect_failed', message: lastErr?.message ?? 'WS 连接失败' }
    return
  }

  ws.addEventListener('message', (event) => {
    let msg
    try { msg = JSON.parse(String(event.data)) } catch { return }
    if (msg.type === 'subscribed') { push({ kind: 'subscribed' }); return }
    if (msg.type !== 'delta') return
    if (msg.jamId !== undefined && msg.jamId !== jamId) return
    const delta = msg.delta
    if (!delta?.type) return
    if (delta.type === 'llm-event') push({ kind: 'llm', event: delta.event })
    else if (delta.type === 'turn-end') push({ kind: 'turn-end', outcome: delta.outcome })
    else if (delta.type === 'run-end') push({ kind: 'run-end', status: delta.status })
  })
  ws.addEventListener('close', (ev) => { closed = true; logWarn('realtime', '通道关闭 code=' + ev.code + ' jam=' + jamId.slice(0, 18)); push({ kind: 'closed' }) })
  ws.addEventListener('error', () => { closed = true; push({ kind: 'closed' }) })
  logInfo('realtime', 'WS 已连接并发送订阅 jam=' + jamId.slice(0, 18))

  ws.send(JSON.stringify({ type: 'auth', token }))
  await sleep(AUTH_DELAY_MS)
  ws.send(JSON.stringify({ type: 'subscribe', scopes: ['org:' + orgId, 'jam:' + jamId] }))

  await send(jamId, text)

  const startedAt = Date.now()
  let emitted = ''
  /** 有纯文本流时优先用它：模型若走了普通文本，message_user 的参数就是同一段话的副本，不能重复吐。 */
  let textStreamed = ''
  let argsRaw = new Map()
  /** 事件类型计数、首个正文增量时间，供日志定位慢在哪一步。 */
  const seen = new Map()
  let firstDeltaAt = 0
  const t0 = Date.now()
  let usage = null
  /** 最近一次收到任何事件的时间，以及多久没事件算卡死。 */
  let lastActivityAt = Date.now()
  // 首轮可以传更小的阈值，让「一个字都没来」的情况尽快退回轮询
  const STALL_MS = Number(stallMs ?? process.env.CAPY_STALL_MS ?? 45_000)
  let finished = false

  try {
    while (!finished) {
      if (Date.now() - startedAt > timeoutMs) { yield { type: 'error', message: '等待超时' }; return }
      signal?.throwIfAborted?.()

      if (queue.length === 0) {
        if (Date.now() - lastActivityAt > STALL_MS) {
          logWarn('realtime', '上游 ' + Math.round((Date.now() - lastActivityAt) / 1000) + 's 无任何事件，判定卡死')
          yield { type: 'error', code: 'stalled', message: '上游超过 ' + Math.round(STALL_MS / 1000) + ' 秒没有任何响应（Capy 侧可能卡在设备调用上）' }
          return
        }
        if (closed) { yield { type: 'error', message: 'WS 已断开' }; return }
        await Promise.race([
          new Promise((r) => { notify = r }),
          sleep(1000),
        ])
        notify = null
        continue
      }

      const item = queue.shift()
      lastActivityAt = Date.now()
      if (item.kind === 'llm') {
        const ev = item.event ?? {}
        seen.set(ev.type, (seen.get(ev.type) ?? 0) + 1)
        if (ev.type === 'reasoning-delta' && typeof ev.text === 'string' && ev.text.length > 0) {
          // 思考内容单独走 think 通道，和正文互不干扰
          yield { type: 'think', text: ev.text }
        } else if (ev.type === 'text-delta' && ev.text && !(emitted.length > 0 && textStreamed.length === 0)) {
          if (firstDeltaAt === 0) firstDeltaAt = Date.now()
          textStreamed += ev.text
          emitted += ev.text
          yield { type: 'delta', text: ev.text }
        } else if (ev.type === 'tool-input-delta' && ev.name === 'message_user' && textStreamed.length === 0) {
          // 记录每个分片到达时的大小，用来判断"上游是一次性给还是逐片给"
          const n = (argsRaw.get('__count:' + ev.id) ?? 0) + 1
          argsRaw.set('__count:' + ev.id, n)
          if (n <= 8) logInfo('realtime', 'tool-input-delta #' + n + ' 本片 ' + String(ev.text ?? '').length + ' 字节')
          const raw = (argsRaw.get(ev.id) ?? '') + (ev.text ?? '')
          argsRaw.set(ev.id, raw)
          const current = partialJsonText(raw)
          if (current.length > emitted.length && current.startsWith(emitted)) {
            if (firstDeltaAt === 0) firstDeltaAt = Date.now()
            const chunk = current.slice(emitted.length)
            emitted = current
            yield { type: 'delta', text: chunk }
          } else if (current !== emitted && current.length > 0) {
            // 解析漂移：以完整参数为准，最后校正
          }
        } else if (ev.type === 'tool-call') {
          const toolName = ev.name ?? ev.toolName ?? '?'
          const final = typeof ev.input?.text === 'string' ? ev.input.text : ''
          // 字段名或结构一变，这行日志就是第一现场
          logInfo('realtime', 'tool-call name=' + toolName + ' 正文=' + final.length + '字')
          if (toolName === 'message_user' && textStreamed.length === 0) {
            if (final.startsWith(emitted)) {
              const rest = final.slice(emitted.length)
              if (rest.length > 0) { emitted = final; yield { type: 'delta', text: rest } }
            } else if (final !== emitted) {
              emitted = final
            }
          }
        } else if (ev.type === 'finish' || ev.type === 'step-finish') {
          if (ev.usage) usage = ev.usage
        if (ev.type === 'finish') {
          logInfo('realtime', 'finish 输出=' + emitted.length + '字 首字=' + (firstDeltaAt ? firstDeltaAt - t0 : -1) + 'ms 耗时=' + (Date.now() - t0) + 'ms')
          logInfo('realtime', 'llm 事件统计 ' + JSON.stringify(Object.fromEntries(seen)))
          logInfo('realtime', 'usage ' + JSON.stringify(ev.usage ?? null))
        }
          if (ev.type === 'finish') finished = true
        }
      } else if (item.kind === 'turn-end' || item.kind === 'run-end') {
        finished = true
      } else if (item.kind === 'closed') {
        finished = true
      }
    }
  } finally {
    try { ws.close() } catch {}
  }

  yield { type: 'done', usage: mapUsage(usage, text, emitted) }
}

/** 把 Capy 的 usage 映射成 Cuko 契约字段；缺失时回退到粗估。 */
export function mapUsage(capyUsage, input, output) {
  if (capyUsage && Number.isFinite(capyUsage.inputTokens)) {
    return {
      input_tokens: capyUsage.inputTokens ?? 0,
      output_tokens: capyUsage.outputTokens ?? 0,
      total_tokens: capyUsage.totalTokens ?? (capyUsage.inputTokens ?? 0) + (capyUsage.outputTokens ?? 0),
    }
  }
  const count = (s) => {
    const cjk = (s.match(/[\u4e00-\u9fff]/g) ?? []).length
    return cjk + Math.ceil((s.length - cjk) / 4)
  }
  const i = count(input)
  const o = count(output)
  return { input_tokens: i, output_tokens: o, total_tokens: i + o }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}
