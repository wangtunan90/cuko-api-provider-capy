/**
 * Capy 云端 API 的最小客户端。
 *
 * ## 全部约定都是实测出来的
 *
 * - 基址是 https://api.capy.ai/app（不是 /api/v1，那里一律 RouteNotFound）。
 * - 只有 Bearer 不够，必须带 x-capy-client-* 系列头，否则 401 或拿不到 ads 模型。
 *   ads-models 正是「Free with ads」那批免费模型的放行开关。
 * - 建会话（无项目）必须给 device + workspace {kind:'worktree'}：
 *   不带 root 表示「在设备上新建目录」，带 root 会被判成「该设备没有这个 Capy worktree」。
 * - 会话回复不一定落在 assistant 的 text 块里：Capy 是 agent，正常回复要通过
 *   message_user 工具投递，正文在 tool_use.args.text（state === 'final'）。
 *
 * @module src/capy/client
 */

export const API_ORIGIN = 'https://api.capy.ai'

const STABLE_CLIENT_ID = 'web_' + Math.random().toString(36).slice(2, 18)



export const APP_BASE = '/app'
export const WEB_ORIGIN = 'https://capy.ai'

/** 客户端能力声明——ads-models 决定能否使用「Free with ads」免费模型。 */
export const CLIENT_FEATURES = Object.freeze(['message-edit', 'visual', 'ads-models'])

/**
 * 构造请求头。
 *
 * @param {string} token session JWT
 * @param {{ surface?: 'web'|'desktop'|'cli', clientId?: string, timezone?: string, features?: string[] }} [opts]
 */
export function buildHeaders(token, opts = {}) {
  const {
    surface = 'web',
    clientId = STABLE_CLIENT_ID,
    timezone = 'Asia/Shanghai',
    features = CLIENT_FEATURES,
  } = opts
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Origin: WEB_ORIGIN,
    'x-capy-client-features': features.join(','),
    'x-capy-client-surface': surface,
    'x-capy-client-id': clientId,
    'x-capy-client-timezone': timezone,
  }
}

/** ULID（Capy 的 jam_/event_ 前缀 id 用的就是它）。 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export function ulid(now = Date.now()) {
  let t = now
  let time = ''
  for (let i = 0; i < 10; i += 1) { time = ALPHABET[t % 32] + time; t = Math.floor(t / 32) }
  let random = ''
  for (const byte of globalThis.crypto.getRandomValues(new Uint8Array(16))) random += ALPHABET[byte % 32]
  return time + random
}

/** 一个薄封装：固定基址、头、错误抛出。 */
export class CapyClient {
  /**
   * @param {object} deps
   * @param {() => Promise<string>} deps.token 每次请求前取最新 token
   * @param {string} deps.orgId
   * @param {object} [deps.clientOptions] 传给 buildHeaders
   */
  constructor({ token, orgId, clientOptions = {} }) {
    this.getToken = token
    this.orgId = orgId
    this.clientOptions = clientOptions
  }

  async request(method, path, { body } = {}) {
    const token = await this.getToken()
    const res = await fetch(API_ORIGIN + APP_BASE + path, {
      method,
      headers: buildHeaders(token, this.clientOptions),
      signal: AbortSignal.timeout(30_000),
      signal: AbortSignal.timeout(30_000),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const text = await res.text()
    if (!res.ok) {
      const err = new Error(`${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`)
      err.status = res.status
      err.body = text
      throw err
    }
    return text.length === 0 ? undefined : JSON.parse(text)
  }

  listOrganizations() {
    return this.request('GET', '/organizations')
  }

  listDevices() {
    return this.request('GET', `/orgs/${this.orgId}/devices`)
  }

  listModels() {
    return this.request('GET', '/models')
  }

  listJams({ limit = 20 } = {}) {
    return this.request('GET', `/orgs/${this.orgId}/jams?limit=${limit}`)
  }

  /**
   * 新建会话。
   *
   * @param {{ message: string, modelId: string, deviceId: string, jamId?: string, requestId?: string }} opts
   */
  createJam({ message, modelId, deviceId, jamId = 'jam_' + ulid(), requestId = ulid() }) {
    return this.request('POST', `/orgs/${this.orgId}/jams`, {
      body: {
        jamId,
        requestId,
        message,
        model: { modelId },
        mentions: [],
        files: [],
        device: { deviceId, workspace: { kind: 'worktree' } },
      },
    })
  }

  /**
   * 往已有会话追加一条消息。
   *
   * model 是**每条消息**都能覆盖的：一个账号因此可以同时对外提供多个模型，
   * 不必为每个模型各建一个模板会话。reasoningMode 就是思考强度。
   *
   * @param {string} jamId
   * @param {string} text
   * @param {{ modelId?: string, reasoningMode?: string }} [opts]
   */
  sendMessage(jamId, text, opts = {}) {
    const body = { text }
    if (opts.modelId) {
      body.model = { modelId: opts.modelId, ...(opts.reasoningMode ? { reasoningMode: opts.reasoningMode } : {}) }
    }
    return this.request('POST', `/orgs/${this.orgId}/jams/${jamId}/message`, { body })
  }

  readEvents(jamId, { limit = 50 } = {}) {
    return this.request('GET', `/orgs/${this.orgId}/jams/${jamId}/events?limit=${limit}`)
  }
}

/**
 * 从事件流里归并出助手这一轮的正文。
 *
 * 正文优先取 message_user 工具的 args.text（Capy 的正常投递路径），
 * 没有就退回到 assistant 的 text 块。
 *
 * @param {Array<any>} events
 * @returns {{ text: string, thinking: string, tools: Array<{name: string, args: any}>, errors: string[], done: boolean }}
 */
export function extractReply(events = []) {
  let text = ''
  let thinking = ''
  const tools = []
  const errors = []
  let done = false
  for (const ev of events) {
    if (ev?.kind === 'error') {
      errors.push(ev.payload?.message ?? JSON.stringify(ev.payload))
      done = true
      continue
    }
    if (ev?.kind === 'tool_result' && typeof ev.payload?.blocks?.[0]?.text === 'string' && ev.payload.blocks[0].text === 'Message delivered.') {
      done = true
    }
    if (ev?.kind !== 'assistant') continue
    for (const block of ev.payload?.blocks ?? []) {
      if (block.type === 'thinking') thinking += block.text ?? ''
      else if (block.type === 'text' && !ev.payload?.blocks?.some((x) => x.type === 'tool_use')) text += block.text ?? ''
      else if (block.type === 'tool_use') {
        tools.push({ name: block.toolName, args: block.args })
        if (block.toolName === 'message_user' && typeof block.args?.text === 'string') text += block.args.text
      }
    }
  }
  return { text, thinking, tools, errors, done }
}


