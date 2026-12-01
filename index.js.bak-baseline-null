/**
 * Cuko API Provider for Capy。
 *
 * ## 架构
 *
 * 一个 Cuko 会话 = 一个 Capy 侧线程（providerSessionId 就是 jamId）。
 * 新会话从**冻结的模板根会话**派生侧线程；模型与思考强度是**每条消息**上的覆盖，
 * 所以一个 Capy 账号可以同时对外提供多个模型（参考项目是「一个账号一个模型」）。
 *
 * ## 三个约束
 *
 * 1. 侧线程继承父会话全部历史 —— 模板必须冻结且干净。
 * 2. 侧线程只能从根会话派生，不能从侧线程再派生。
 * 3. 免费模型是隐藏变体（-ads），必须带 x-capy-client-features: ads-models。
 *
 * @module index
 */
import http from 'node:http'
import { execFileSync, exec, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getSessionToken } from './src/capy/auth.js'
import { CapyClient, buildHeaders } from './src/capy/client.js'
import sea from 'node:sea'
import { loadConfig, saveConfig, ROOT, DATA_DIR } from './src/config.js'
import { resolveModelCaps, fallbackCaps } from './src/catalog.js'
import { getSession, setSession, seenRequest, markRequest, forgetRequest } from './src/store.js'
import { runTurn } from './src/turn.js'
import { runTurnRealtime } from './src/realtime.js'
import { capyExePath, isCapyInstalled, launchCapy, localCredentialInfo } from './src/account.js'
import { readDevice, enrollDevice, startTunnel, writeDevice } from './src/device.js'
import { info as logInfo, warn as logWarn, error as logError } from './src/log.js'
import { DEBUG_PORT, SIGN_IN_URL, launchChrome, readCookies, pickClerkCookies, saveCredential } from './src/browser-login.js'

/**
 * 版本号。
 *
 * 打包后读不到 package.json，所以由构建脚本用 esbuild define 注入；
 * 直接跑 node 时读 package.json。
 */
const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : readPackageVersion()

function readPackageVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version ?? '0.0.0'
  } catch { return '0.0.0' }
}
let cfg = loadConfig()

/** token 只有 60 秒寿命，提前换新。 */
let tokenState = { jwt: null, at: 0 }
async function currentToken(force = false) {
  if (!force && tokenState.jwt !== null && Date.now() - tokenState.at < 45_000) return tokenState.jwt
  const { jwt } = await getSessionToken()
  tokenState = { jwt, at: Date.now() }
  return jwt
}

const runtime = { orgId: cfg.orgId, deviceId: cfg.deviceId, templateJamId: cfg.templateJamId }
/** 无头设备守护：有 data/device.json 就自动上线，这样新对话永远不受设备离线影响。 */
let tunnel = null
let tunnelStatus = 'idle'
const tunnelLog = []

/** 连续失败多少次后自动换设备。服务端拒绝握手时，老令牌是救不回来的。 */
let tunnelFailStreak = 0
let reenrolling = false

function startDeviceTunnel() {
  const info = readDevice()
  if (info === null) { tunnelStatus = '未注册'; return null }
  runtime.deviceId = info.deviceId
  tunnel = startTunnel(info, {
    onStatus: (s, detail) => {
      tunnelStatus = s + (detail ? ':' + detail : '')
      tunnelLog.push({ at: new Date().toISOString(), status: tunnelStatus })
      if (tunnelLog.length > 20) tunnelLog.shift()

      if (s === 'ready') { tunnelFailStreak = 0; return }
      if (s !== 'closed') return

      // 只有「服务端明确拒绝」才说明是设备令牌的问题。
      // 1006 / hello-timeout 属于共性问题，换设备也没用，反而会不断产生新设备 ID。
      if (detail !== 'refused') return

      tunnelFailStreak += 1
      if (tunnelFailStreak >= 3 && !reenrolling) {
        // 连不上三次，且从来没进过 ready：多半是设备令牌失效，换一台新的
        reenrolling = true
        logWarn('device', '连续 ' + tunnelFailStreak + ' 次握手失败，自动重新注册设备')
        void (async () => {
          try {
            await enrollDevice(
              { orgId: runtime.orgId, call: (m, p2, b) => callApp(m, p2, b) },
              { hostname: os.hostname(), name: os.hostname(), persist: true },
            )
            tunnel?.stop()
            startDeviceTunnel()
            logInfo('device', '已重新注册设备并重连')
          } catch (e) {
            logError('device', '自动重新注册失败：' + String(e.message ?? e).slice(0, 120))
          } finally {
            reenrolling = false
            tunnelFailStreak = 0
          }
        })()
      }
    },
  })
  return info
}
let modelCaps = {}
const locks = new Set()

const client = () => new CapyClient({ token: () => currentToken(), orgId: runtime.orgId })

/** 直接打 Capy app 接口，给设备注册之类的管理动作复用。 */
async function callApp(method, pathName, body) {
  const token = await currentToken()
  const res = await fetch('https://api.capy.ai/app' + pathName, {
    method,
    headers: { ...buildHeaders(token), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const text = await res.text()
  let parsed
  try { parsed = JSON.parse(text) } catch { parsed = text }
  return { status: res.status, body: parsed }
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload) })
  res.end(payload)
}

const MAX_BODY = 2 * 1024 * 1024

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let tooLarge = false
    req.on('data', (c) => {
      if (tooLarge) return
      size += c.length
      if (size > MAX_BODY) { tooLarge = true; const err = new Error('请求体过大'); err.code = 'body_too_large'; reject(err); return }
      chunks.push(c)
    })
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) } catch (e) { reject(e) }
    })
    req.on('error', reject)
  })
}

function inputToText(input) {
  const parts = []
  for (const item of input ?? []) {
    if (item?.type === 'text' && typeof item.text === 'string') parts.push(item.text)
    else if (item?.type === 'file') parts.push('[附件：' + (item.filename ?? 'file') + '（当前版本未透传文件）]')
  }
  return parts.join('\n\n')
}

async function refreshCatalog() {
  try {
    modelCaps = await resolveModelCaps((p) => client().request('GET', p), cfg.models.map((m) => m.id))
  } catch (e) {
    // 目录拉不到时用实测兜底档位，绝不让界面退化成只剩 default
    modelCaps = fallbackCaps(cfg.models.map((m) => m.id))
    console.warn('[capy] 拉模型目录失败（已用兜底档位）：' + e.message)
  }
}

/** 把 config 里的模型和目录能力合并成管理页要的形状。 */
function modelRows() {
  return cfg.models.map((m) => ({
    id: m.id,
    name: m.name,
    enabled: m.enabled !== false,
    effort: m.effort ?? modelCaps[m.id]?.defaultEffort ?? null,
    // 首位放「关闭思考」：Capy 认 reasoningMode:"none"（实测建会话成功、思考 0 字）
    efforts: ['none', ...(modelCaps[m.id]?.efforts ?? fallbackCaps([m.id])[m.id].efforts)],
    defaultEffort: modelCaps[m.id]?.defaultEffort ?? null,
    context: modelCaps[m.id]?.context ?? null,
    output: modelCaps[m.id]?.output ?? null,
  }))
}

/** 上一次成功拉到的好状态；网络抖动时用它兜底，避免管理页闪成一片「—」。 */
let accountCache = null

async function accountState() {
  const local = localCredentialInfo()
  // 只认我们自己的凭据文件；本机 Capy 桌面端的登录态仅作为可选快捷方式
  let ownCredential = false
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'credential.json'), 'utf8'))
    ownCredential = typeof saved?.clientToken === 'string'
  } catch {}
  let orgName = null, ownerName = null, device = null, error = null
  try {
    const orgs = await client().listOrganizations()
    const org = orgs.find((o) => o.id === runtime.orgId) ?? orgs[0]
    if (org) { runtime.orgId = org.id; orgName = org.name }
    const devices = await client().listDevices()
    device = devices.find((d) => d.id === runtime.deviceId) ?? devices[0] ?? null
    if (device) {
      runtime.deviceId = device.id
      ownerName = device.ownerName ?? null
    }
  } catch (e) {
    error = String(e?.message ?? e)
    // 拉不到就用上次的好数据，并把错误透出去让前端提示
    if (accountCache !== null) return { ...accountCache, signedIn: local.present, stale: true, error }
  }
  const state = {
    signedIn: ownCredential,
    desktopAvailable: local.present && !ownCredential,
    userId: local.userId,
    orgId: runtime.orgId,
    orgName,
    ownerName,
    device: device === null ? null : {
      id: device.id,
      name: device.name,
      connected: device.connected === true,
      lastConnectedAt: device.lastConnectedAt ?? null,
      workspaces: (device.workspaces ?? []).map((w) => w.root).filter(Boolean),
    },
    templateJamId: runtime.templateJamId,
    capyInstalled: isCapyInstalled(),
    capyPath: capyExePath(),
    stale: false,
    error,
  }
  accountCache = state
  return state
}

async function bootstrapTemplate() {
  if (!runtime.templateJamId) {
    const seed = '这是通过 API 接入的会话。回答保持简洁，直接给结论。'
    const { ulid } = await import('./src/capy/client.js')
    const jamId = 'jam_' + ulid()
    try {
      await client().request('POST', '/orgs/' + runtime.orgId + '/jams', {
        body: {
          jamId, requestId: ulid(), message: seed,
          model: { modelId: cfg.models[0]?.id ?? 'particle/particle-1' },
          mentions: [], files: [],
          device: { deviceId: runtime.deviceId, workspace: { kind: 'worktree' } },
        },
      })
    } catch (e) {
      throw new Error(String(e.message).includes('offline')
        ? '设备离线：先在管理页点「启动 Capy」登录，等设备显示在线后再建模板'
        : String(e.message))
    }
    runtime.templateJamId = jamId
    cfg = saveConfig({ templateJamId: jamId, orgId: runtime.orgId, deviceId: runtime.deviceId })
    return { templateJamId: jamId, created: true }
  }
  return { templateJamId: runtime.templateJamId, created: false }
}

/**
 * 开一个新会话。
 *
 * 首选**直接建根会话**——无头设备常在线时这是最干净的路径：
 * 没有历史继承，也不需要模板。设备离线时才退回「从模板派生侧线程」。
 *
 * 注意 workspace 必须是 `{kind:'worktree'}` 且不带 root，带 root 会被判成
 * 「该设备没有这个 Capy worktree」。
 */
/** 读一个会话当前的事件 id 集合，用作「只要这条消息之后的事件」的基线。 */
async function readEventIds(jamId) {
  try {
    const page = await client().readEvents(jamId, { limit: 200 })
    return (page.items ?? []).map((e) => e.id)
  } catch {
    return []
  }
}

async function newJam(modelId, firstMessage) {
  const { ulid } = await import('./src/capy/client.js')
  if (runtime.deviceId) {
    try {
      const created = await client().request('POST', '/orgs/' + runtime.orgId + '/jams', {
        body: {
          jamId: 'jam_' + ulid(),
          requestId: ulid(),
          message: firstMessage,
          model: { modelId },
          mentions: [],
          files: [],
          device: { deviceId: runtime.deviceId, workspace: { kind: 'worktree' } },
        },
      })
      const jamIdNew = created.id
      return { jamId: jamIdNew, baselineIds: await readEventIds(jamIdNew) }
    } catch (e) {
      const offline = String(e?.message ?? '').includes('offline')
      if (!offline || !runtime.templateJamId) throw e
      console.warn('[capy] 设备离线，退回模板派生')
    }
  }
  if (!runtime.templateJamId) throw new Error('既没有可用设备也没有模板会话，无法新建对话')
  const created = await client().request('POST', '/orgs/' + runtime.orgId + '/jams/' + runtime.templateJamId + '/side-threads', {
    body: { requestId: crypto.randomUUID() },
  })
  const jamIdNew = created.id
  return { jamId: jamIdNew, baselineIds: await readEventIds(jamIdNew) }
}

async function handleResponses(req, res) {
  let payload
  try { payload = await readBody(req) } catch (e) { return sendJson(res, e.code === 'body_too_large' ? 413 : 400, { code: e.code ?? 'invalid_request', message: String(e?.message ?? e) }) }
  const { cuckSessionId, requestId, model } = payload
  if (!cuckSessionId || !requestId || !model) {
    return sendJson(res, 400, { code: 'invalid_request', message: '缺少 cuckSessionId / requestId / model' })
  }
  const modelCfg = cfg.models.find((m) => m.id === model)
  if (!modelCfg || modelCfg.enabled === false) {
    return sendJson(res, 400, { code: 'invalid_request', message: '未启用或不存在的模型：' + model })
  }
  /**
   * 无头设备没在线时，Capy 侧的工具调用会全部悬空，请求只能白等几十秒。
   * 这里直接快速失败，并把**当前设备状态**告诉调用方，便于用户判断要不要等。
   */
  if (readDevice() !== null && tunnelStatus !== 'ready') {
    return sendJson(res, 503, {
      code: 'device_unavailable',
      message: '无头设备未就绪（当前状态：' + tunnelStatus + '），请等待设备连接后重试',
      deviceStatus: tunnelStatus,
    })
  }

  if (seenRequest(requestId)) {
    return sendJson(res, 409, { code: 'idempotency_conflict', message: '重复的 requestId' })
  }
  markRequest(requestId, { cuckSessionId, model })

  const isCompress = payload.type === 'compress'
  const text = inputToText(payload.input)
  const abort = new AbortController()
  req.on('close', () => abort.abort())

  let providerSessionId = payload.providerSessionId ?? getSession(cuckSessionId)?.providerSessionId
  let jamId
  let baselineIds = []
  /** 建会话时已经把首条消息带进去了，就不需要再发一次，否则会被当成第二轮。 */
  let messageSentOnCreate = false
  try {
    if (providerSessionId && !isCompress) {
      jamId = providerSessionId
      baselineIds = await readEventIds(jamId)
    } else {
      const made = await newJam(modelCfg.id, text)
      jamId = made.jamId
      baselineIds = made.baselineIds
      messageSentOnCreate = true
    }
    providerSessionId = jamId
  } catch (e) {
    forgetRequest(requestId)
    return sendJson(res, 502, { code: 'provider_unavailable', message: String(e?.message ?? e) })
  }

  if (locks.has(jamId)) {
    forgetRequest(requestId)
    return sendJson(res, 429, { code: 'rate_limit_exceeded', message: '这个会话还在处理上一条消息' })
  }
  locks.add(jamId)
  logInfo('turn', '开始 jam=' + jamId.slice(0, 18) + ' model=' + modelCfg.id + ' compress=' + isCompress + ' 建会话即发=' + messageSentOnCreate + ' 入参=' + text.length + '字')

  /** 模型与思考强度逐条消息下发，这是「一个账号多模型」的关键。 */
  const attempt = { modelId: modelCfg.id, ...(modelCfg.effort ? { reasoningMode: modelCfg.effort } : {}) }
  const send = messageSentOnCreate
    ? async () => {}
    : (j, t) => client().sendMessage(j, t, attempt)

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  const write = (event, data) => res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')

  let firstFrame = true
  const emit = ({ output, think, force = false } = {}) => {
    const data = {}
    if (output !== undefined && output.length > 0) data.output = output
    if (think !== undefined && think.length > 0) data.think = think
    if (!force && data.output === undefined && data.think === undefined) return
    if (firstFrame) { data.cuckSessionId = cuckSessionId; data.providerSessionId = providerSessionId; firstFrame = false }
    write('message', data)
  }
  // Cuckoo 客户端已支持在后续帧更新 providerSessionId，
  // 所以不需要为"首帧带句柄"空发一帧——第一个有内容的帧带上即可。
  const startedAt = Date.now()
  const keepAlive = setInterval(() => {
    if (!res.writableEnded) res.write(': keepalive ' + Math.floor((Date.now() - startedAt) / 1000) + 's\n\n')
  }, 20_000)

  try {
    setSession(cuckSessionId, { providerSessionId, model })
    const startRealtime = async (stallMs) => runTurnRealtime(
      { token: await currentToken(), orgId: runtime.orgId, jamId, send, text },
      { timeoutMs: cfg.turnTimeoutMs, signal: abort.signal, stallMs },
    )
    const startPolling = () => runTurn(client(), jamId, text, {
      pollIntervalMs: cfg.pollIntervalMs, timeoutMs: cfg.turnTimeoutMs, signal: abort.signal, send, baselineIds,
    })

    /**
     * 发送正文增量。
     *
     * 原则：**上游给多少就转发多少，收到一片转一片**。
     * 实测 Capy 的 message_user 参数也是逐片下发的（2.5 秒内 8+ 片），
     * 只是偶尔会一次性给一整块；只有那种超长单块才在本地切开，
     * 否则会把天然的节奏打乱成整齐的 24 字一帧。
     */
    const SLICE_THRESHOLD = 200
    const emitText = async (text) => {
      if (text.length <= SLICE_THRESHOLD) { emit({ output: [text] }); return }
      for (let i = 0; i < text.length; i += 24) {
        emit({ output: [text.slice(i, i + 24)] })
        if (i + 24 < text.length) await new Promise((r) => setTimeout(r, 10))
      }
    }

    /**
     * 是否对调用方隐藏思考过程。
     *
     * Capy 的 reasoningMode:"none" 只降低思考预算，agent 框架仍然会推理
     * （实测几个"轻档"思考量都在 400~1000 字）。所以这里在转发层直接挡掉 think，
     * 让 Cuckoo 侧表现为"没有思考"，同时仍然发 none 尽力少算。
     */
    const suppressThink = modelCfg.effort === 'none'

    /** 消费一条产出流，统一把增量写进 SSE。 */
    const consume = async (gen, idleGiveUpMs = 0) => {
      let emitted = false
      let sawAny = false
      let chars = 0
      const t0 = Date.now()
      for await (const chunk of gen) {
        if (chunk.type === 'delta') { emitted = true; sawAny = true; chars += chunk.text.length; await emitText(chunk.text) }
        else if (chunk.type === 'think') { sawAny = true; if (!suppressThink) emit({ think: chunk.text }) }
        else if (chunk.type === 'done') {
          logInfo('turn', '完成 jam=' + jamId.slice(0, 18) + ' 正文=' + chars + '字 耗时=' + (Date.now() - t0) + 'ms')
          // output_tokens=0 且一个字都没吐，说明这轮实际上没产出，不能当成功收尾
          if (!emitted) return { ok: false, emitted: false, empty: true, usage: chunk.usage }
          write('done', { finishReason: 'stop', usage: chunk.usage ?? undefined })
          return { ok: true, emitted }
        }
        else if (chunk.type === 'error') return { ok: false, emitted, error: chunk.message, code: chunk.code }
        if (idleGiveUpMs > 0 && !sawAny && Date.now() - t0 > idleGiveUpMs) return { ok: false, emitted, idle: true }
      }
      return { ok: false, emitted }
    }


    // 新会话的消息在建会话时就发出去了，这里先抢 WS 拿增量；拿不到再退回轮询。
    let emittedChars = 0
    // 首轮：8 秒内一个字都没有就回退轮询；续接给足 45 秒（模型可能思考久）
    const first = await consume(await startRealtime(messageSentOnCreate ? 8000 : 45_000), 0)
    if (first.ok) return
    if (first.code === 'stalled' && !messageSentOnCreate) {
      logError('turn', '判定卡死 jam=' + jamId.slice(0, 18) + ' ' + first.error)
      logWarn('turn', '判定卡死，改用只读轮询兜底 jam=' + jamId.slice(0, 18))
      return
    }
    if (first.emitted) { logWarn('turn', '已吐字但流异常结束 jam=' + jamId.slice(0, 18) + ' 原因=' + JSON.stringify({ code: first.code ?? null, error: first.error ?? null })); write('done', { finishReason: 'stop', truncated: true, usage: undefined }); return }

    // 续接时消息已经由 send 发出去，不能再用带 send 的轮询（会重复发一条）。
    // 但可以「只读轮询」：把 send 换成空函数，只把已经提交的回复捞回来。
    if (!messageSentOnCreate) {
      logWarn('turn', 'WS 未出字，改用只读轮询兜底 jam=' + jamId.slice(0, 18) + ' 原因=' + JSON.stringify({ code: first.code ?? null, empty: first.empty ?? false, error: first.error ?? null }))
      const readOnly = await consume(runTurn(client(), jamId, text, {
        pollIntervalMs: 600, timeoutMs: 60_000, signal: abort.signal, send: async () => {}, baselineIds,
      }), 0)
      if (readOnly.ok) return
      if (readOnly.emitted) { logWarn('turn', '只读兜底吐字不完整 jam=' + jamId.slice(0, 18)); write('done', { finishReason: 'stop', truncated: true, usage: undefined }); return }
      // 把真正的原因带给调用方：之前丢了 readOnly.error，用户只能看到一句笼统提示。
      const devNote = tunnelStatus === 'ready' ? '设备在线' : '设备状态 ' + tunnelStatus
      const reason = readOnly.error
        ? 'Capy 拒绝了这次续接：' + String(readOnly.error).slice(0, 140)
        : readOnly.empty
          ? 'Capy 这一轮没有产生任何回复（' + devNote + '）'
          : first.error ?? ('实时通道与轮询都没有拿到内容（' + devNote + '）')
      logError('turn', '续接失败 jam=' + jamId.slice(0, 18)
        + ' device=' + tunnelStatus
        + ' ws=' + JSON.stringify({ code: first.code ?? null, empty: first.empty ?? false, error: first.error ?? null })
        + ' poll=' + JSON.stringify({ error: readOnly.error ?? null, empty: readOnly.empty ?? false })
        + ' → ' + reason)
      write('error', { code: 'provider_unavailable', message: reason })
      return
    }

    logWarn('turn', '回退轮询 jam=' + jamId.slice(0, 18) + ' 原因=' + JSON.stringify({ code: first.code ?? null, error: first.error ?? null, idle: first.idle ?? false, empty: first.empty ?? false }))
    const polled = await consume(startPolling(), 0)
    if (polled.ok) return
    if (polled.empty) {
      logError('turn', '本轮无产出 jam=' + jamId.slice(0, 18) + ' usage=' + JSON.stringify(polled.usage ?? null))
      write('error', { code: 'provider_unavailable', message: 'Capy 本轮没有返回任何内容（设备状态 ' + tunnelStatus + '，可能是设备掉线或模型拒绝），请重试' })
      return
    }
    if (polled.error) { write('error', { code: 'provider_unavailable', message: polled.error }); return }
    logWarn('turn', '轮询兜底已吐字但未正常收尾 jam=' + jamId.slice(0, 18)); write('done', { finishReason: 'stop', truncated: true, usage: undefined })
  } catch (e) {
    if (!abort.signal.aborted && !res.writableEnded) write('error', { code: 'internal_error', message: String(e?.message ?? e) })
  } finally {
    logInfo('turn', '结束 jam=' + jamId.slice(0, 18) + ' 耗时=' + (Date.now() - startedAt) + 'ms 首帧=' + (firstFrame ? '否' : '是'))
    clearInterval(keepAlive)
    if (firstFrame) forgetRequest(requestId)
    locks.delete(jamId)
    if (!res.writableEnded) res.end()
  }
}

/**
 * 读管理页。
 *
 * 打包成单文件 exe 后没有 ui/ 目录，页面被塞进 exe 资源里，走 `node:sea` 取。
 * 开发时仍然从磁盘读，方便改完刷新即见效。
 */
function readUi() {
  if (sea.isSea()) {
    try { return sea.getAsset('ui/index.html', 'utf8') } catch {}
  }
  try { return fs.readFileSync(path.join(ROOT, 'ui', 'index.html'), 'utf8') } catch { return null }
}

/** 读静态资源（图片等二进制）。 */
function readUiAsset(name) {
  if (sea.isSea()) {
    try { return Buffer.from(sea.getAsset('ui/assets/' + name)) } catch {}
  }
  try { return fs.readFileSync(path.join(ROOT, 'ui', 'assets', name)) } catch { return null }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  // 访问日志：排查"浏览器到底有没有打开"这类问题时，它是唯一可靠证据
  if (!url.pathname.startsWith('/ui/assets/')) logInfo('http', req.method + ' ' + url.pathname)
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) pageLoadedAt = Date.now()
  // 有 /api/* 说明浏览器里已经有一个活着的管理页。
  // Chrome 对"已经打开的同一地址"会切标签而不重新加载，此时收不到 GET /，
  // 但页面显然是可用的——不能因此判定"没打开"。
  if (url.pathname.startsWith('/api/')) apiSeenAt = Date.now()
  try {
    if (req.method === 'GET' && url.pathname.startsWith('/ui/assets/')) {
      const assetName = path.basename(url.pathname)
      const buf = readUiAsset(assetName)
      if (buf === null) return sendJson(res, 404, { code: 'invalid_request', message: 'not found' })
      const ext = path.extname(assetName).toLowerCase()
      const type = ext === '.png' ? 'image/png' : ext === '.jpg' ? 'image/jpeg' : ext === '.svg' ? 'image/svg+xml' : 'application/octet-stream'
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600' })
      return res.end(buf)
    }
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      const html = readUi()
      if (html === null) return sendJson(res, 500, { code: 'internal_error', message: 'ui/index.html 缺失' })
      // 管理页随时可能被改，禁止缓存，避免用户刷新后看到的还是旧界面
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, must-revalidate' })
      return res.end(html)
    }
    if (req.method === 'GET' && url.pathname === '/api/info') {
      return sendJson(res, 200, {
        version: VERSION,
        port: cfg.port,
        endpoint: 'http://127.0.0.1:' + cfg.port,
        templateJamId: runtime.templateJamId,
        models: modelRows(),
        invokeNotice: cfg.invokeNotice,
        onboarded: cfg.onboarded === true,
        proxy: cfg.proxy ?? '',
      })
    }
    if (req.method === 'GET' && url.pathname === '/api/account') {
      return sendJson(res, 200, await accountState())
    }
    if (req.method === 'POST' && url.pathname === '/api/account/launch') {
      try { launchCapy() } catch (e) { return sendJson(res, 400, { code: 'invalid_request', message: String(e.message) }) }
      return sendJson(res, 200, { ok: true })
    }
    if (req.method === 'GET' && url.pathname === '/api/device') {
      const info = readDevice()
      return sendJson(res, 200, {
        registered: info !== null,
        deviceId: info?.deviceId ?? null,
        hostname: info?.hostname ?? null,
        status: tunnelStatus,
        log: tunnelLog.slice(-6),
      })
    }
    if (req.method === 'POST' && url.pathname === '/api/device/enroll') {
      try {
        const info = await enrollDevice(
          { orgId: runtime.orgId, call: (m, p, b) => callApp(m, p, b) },
          { hostname: os.hostname(), name: os.hostname(), persist: true },
        )
        tunnel?.stop()
        startDeviceTunnel()
        return sendJson(res, 200, { ok: true, deviceId: info.deviceId })
      } catch (e) { return sendJson(res, 400, { code: 'invalid_request', message: String(e.message) }) }
    }
    if (req.method === 'POST' && url.pathname === '/api/login/desktop') {
      try {
        const { readStoredCredential } = await import('./src/capy/auth.js')
        const cred = readStoredCredential()
        fs.mkdirSync(DATA_DIR, { recursive: true })
        fs.writeFileSync(path.join(DATA_DIR, 'credential.json'), JSON.stringify({
          userId: cred.userId, sessionId: cred.sessionId, clientToken: cred.clientToken,
          source: 'desktop', savedAt: new Date().toISOString(),
        }, null, 2), 'utf8')
        return sendJson(res, 200, { ok: true })
      } catch (e) { return sendJson(res, 400, { code: 'invalid_request', message: String(e.message) }) }
    }
    if (req.method === 'POST' && url.pathname === '/api/login/browser') {
      try {
        launchChrome({ port: DEBUG_PORT, url: SIGN_IN_URL })
        watchBrowserLogin(DEBUG_PORT)
        return sendJson(res, 200, { ok: true, port: DEBUG_PORT, watching: true })
      } catch (e) { return sendJson(res, 400, { code: 'invalid_request', message: String(e.message) }) }
    }
    if (req.method === 'GET' && url.pathname === '/api/login/status') {
      return sendJson(res, 200, { watching: loginWatcher !== null })
    }
    if (req.method === 'POST' && url.pathname === '/api/template') {
      try { return sendJson(res, 200, await bootstrapTemplate()) }
      catch (e) { return sendJson(res, 400, { code: 'invalid_request', message: String(e.message) }) }
    }
    if (req.method === 'GET' && url.pathname === '/api/system-proxy') {
      const proxy = readSystemProxy()
      return sendJson(res, 200, { platform: process.platform, proxy })
    }
    if (req.method === 'GET' && url.pathname === '/api/network') {
      const info = await egressInfo(url.searchParams.get('force') === '1')
      return sendJson(res, 200, info)
    }
    if (req.method === 'PUT' && url.pathname === '/api/config') {
      const body = await readBody(req)
      const patch = {}
      if (typeof body.invokeNotice === 'string' && body.invokeNotice.trim().length > 0) patch.invokeNotice = body.invokeNotice.trim()
      if (typeof body.onboarded === 'boolean') patch.onboarded = body.onboarded
      if (typeof body.proxy === 'string') patch.proxy = body.proxy.trim()
      if (Object.keys(patch).length === 0) return sendJson(res, 400, { code: 'invalid_request', message: '没有可更新的字段' })
      const proxyBefore = cfg.proxy ?? ''
      cfg = saveConfig(patch)
      logInfo('admin', '更新配置 ' + JSON.stringify(patch).slice(0, 200))
      // 代理变了就地重启（用户不用手动关开程序）；必须在 return 之前调度
      if (typeof patch.proxy === 'string' && patch.proxy !== proxyBefore) {
        logInfo('admin', '代理变更，准备重启进程：' + (patch.proxy || '直连'))
        setTimeout(() => process.exit(RESTART_CODE), 400)
      }
      return sendJson(res, 200, { ok: true, invokeNotice: cfg.invokeNotice })
    }
    if (req.method === 'PUT' && url.pathname === '/api/models') {
      const body = await readBody(req)
      const target = cfg.models.find((m) => m.id === body.id)
      if (!target) return sendJson(res, 404, { code: 'invalid_request', message: '没有这个模型' })
      if (typeof body.enabled === 'boolean') target.enabled = body.enabled
      if (typeof body.effort === 'string') target.effort = body.effort
      if (typeof body.name === 'string' && body.name.trim().length > 0) target.name = body.name.trim()
      cfg = saveConfig({ models: cfg.models })
      return sendJson(res, 200, { ok: true, models: modelRows() })
    }
    if (req.method === 'GET' && url.pathname === '/v1/models') {
      return sendJson(res, 200, {
        data: cfg.models.filter((m) => m.enabled !== false).map((m) => ({ id: m.id, name: m.name })),
      })
    }
    if (req.method === 'POST' && url.pathname === '/v1/responses') {
      return await handleResponses(req, res)
    }
    return sendJson(res, 404, { code: 'invalid_request', message: 'not found' })
  } catch (e) {
    if (!res.headersSent) sendJson(res, 500, { code: 'internal_error', message: String(e?.message ?? e) })
  }
})



/** 管理页被真正加载过几次；用来验证"浏览器到底开没开"。 */
let pageLoadedAt = 0
/** 最近一次收到 /api/* 的时间（说明浏览器里有活页面）。 */
let apiSeenAt = 0

/** 默认 3100，被占用就一路往上加。 */
function listenFrom(startPort, attempts = 60) {
  return new Promise((resolve, reject) => {
    let port = startPort
    const attempt = () => {
      const onError = (err) => {
        server.removeListener('listening', onListening)
        // Windows 上端口被占用有时抛 EACCES 而不是 EADDRINUSE，两种都要继续往上试
        const busy = err.code === 'EADDRINUSE' || err.code === 'EACCES'
        if (busy && attempts > 0) {
          attempts -= 1
          port += 1
          try { server.close() } catch {}
          setTimeout(attempt, 50)
          return
        }
        reject(err)
      }
      const onListening = () => {
        server.removeListener('error', onError)
        resolve(port)
      }
      server.once('error', onError)
      server.once('listening', onListening)
      try { server.listen(port, '127.0.0.1') } catch (e) { onError(e) }
    }
    attempt()
  })
}

/**
 * 用系统默认浏览器打开管理页。
 *
 * 直接照搬参考项目 cuko-api-quick/bridge/open-browser.js 的实现：
 *   1. exec('start "" "<url>"')        —— 走 ShellExecute
 *   2. rundll32 url.dll,FileProtocolHandler
 *   3. PowerShell Start-Process
 *
 * 不做"直接 spawn 浏览器"、不做"页面是否加载"的验证——那两样都是我自作聪明加的，
 * 反而引入了权限交接失败、重复开标签的问题。这里只做一件事：把 URL 交给系统。
 */
function openBrowser(url) {
  return new Promise((resolve) => {
    if (!url) { resolve(false); return }
    const clean = url.replace(/"/g, '')

    // macOS / Linux：命令行工具直接调默认浏览器
    if (process.platform !== 'win32') {
      const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open'
      execFile(cmd, [clean], { windowsHide: true }, (err) => {
        if (err) logWarn('browser', cmd + ' 失败：' + String(err.message).split('\n')[0].slice(0, 100))
        else logInfo('browser', cmd + ' 打开命令已发出')
        resolve(!err)
      })
      return
    }
    exec('start "" "' + clean + '"', { windowsHide: true }, (err) => {
      if (!err) { logInfo('browser', 'start 打开命令已发出'); resolve(true); return }
      logWarn('browser', 'start 失败：' + String(err.message).split('\n')[0].slice(0, 100))
      execFile('rundll32.exe', ['url.dll,FileProtocolHandler', clean], { windowsHide: true }, (err2) => {
        if (!err2) { logInfo('browser', 'rundll32 打开命令已发出'); resolve(true); return }
        execFile('powershell.exe', [
          '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden',
          '-Command', 'Start-Process "' + clean + '"',
        ], { windowsHide: true }, (err3) => {
          if (!err3) logInfo('browser', 'powershell 打开命令已发出')
          else logWarn('browser', '自动打开浏览器全部失败，请手动访问 ' + clean)
          resolve(!err3)
        })
      })
    })
  })
}

/**
 * 查本机出口 IP 与归属地，供管理页「网络出口」卡片使用。
 *
 * 为什么要它：程序用 Node 的 fetch 访问 api.capy.ai，**默认不走系统代理**；
 * 而浏览器走系统代理。用户装的是系统代理模式 VPN 时，两者出口地区会不一样，
 * 表现就是「浏览器能登录、程序侧却不可用」。这里把真实出口暴露出来便于比对。
 */
let egressCache = { at: 0, data: null }
/**
 * 读取 Windows 的「系统代理」设置。
 *
 * 用户往往不知道 VPN 监听在哪个端口（Clash 7890 与 7897 都常见），
 * 这里直接把系统里配好的那一份读出来，省得他们猜。
 */
/**
 * 带着代理环境变量重启自己。
 *
 * Node 的 NODE_USE_ENV_PROXY 只在启动时读取，所以改代理必须换进程。
 * 用 detached + stdio ignore：老进程退出后新进程继续跑，不依赖终端。
 * 端口会先释放再启动，避免抢占导致端口号漂移。
 */
/** 请求监护进程用新配置重启自己。 */
const RESTART_CODE = 75

/**
 * 监护进程：负责拉起真正的服务进程，并在配置变更时重启它。
 *
 * 为什么要多一层：Node 的 NODE_USE_ENV_PROXY 只在**进程启动时**读取，
 * 改代理必须换进程。但如果直接 spawn 一个脱离的子进程再退出，
 * 用户那边 `npm start` 的终端会直接结束、日志也断了。
 * 所以父进程留前台监护：子进程输出直连终端，重启时只是换个子进程。
 */
async function supervise() {
  let firstRun = true
  for (;;) {
    const proxy = String(loadConfig().proxy ?? '').trim()
    const env = { ...process.env, CUKO_SUPERVISOR: '1', CUKO_PROXY_ACTIVE: proxy }
    // 只有第一次启动才自动开浏览器；代理变更导致的重启不要重复弹窗
    if (!firstRun) env.CUKO_SKIP_OPEN = '1'
    firstRun = false
    if (proxy) {
      env.HTTPS_PROXY = proxy
      env.HTTP_PROXY = proxy
      env.NODE_USE_ENV_PROXY = '1'
      env.NO_PROXY = '127.0.0.1,localhost'
    } else {
      delete env.HTTPS_PROXY
      delete env.HTTP_PROXY
      delete env.NODE_USE_ENV_PROXY
    }
    if (proxy) console.log('[capy] 出站代理：' + proxy)
    const child = spawn(process.execPath, process.argv.slice(1), { env, stdio: 'inherit' })
    const forward = () => { try { child.kill() } catch {} }
    process.once('SIGINT', forward)
    process.once('SIGTERM', forward)
    const code = await new Promise((resolve) => {
      child.on('exit', (c, sig) => resolve(c ?? (sig ? 1 : 0)))
      child.on('error', () => resolve(1))
    })
    process.removeListener('SIGINT', forward)
    process.removeListener('SIGTERM', forward)
    if (code !== RESTART_CODE) process.exit(code)
    console.log('[capy] 配置变更，正在用新配置重启服务…')
  }
}

function readSystemProxy() {
  if (process.platform !== 'win32') return null
  try {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
    const out = execFileSync('reg', ['query', key, '/v', 'ProxyServer'], { encoding: 'utf8', windowsHide: true, timeout: 5000 })
    const m = /REG_SZ\s+(\S+)/.exec(out)
    if (!m) return null
    const raw = m[1].trim()
    // 可能是 127.0.0.1:7897，也可能是 http=host:port;https=host:port
    const part = /https?=([^;]+)/.exec(raw)?.[1] ?? raw.split(';')[0]
    const hostPort = part.replace(/^[a-z]+=/, '').trim()
    if (hostPort.length === 0) return null
    return hostPort.includes('://') ? hostPort : 'http://' + hostPort
  } catch { return null }
}

async function egressInfo(force = false) {
  if (!force && Date.now() - egressCache.at < 30_000 && egressCache.data !== null) return egressCache.data
  const out = {
    ip: null, country: null, region: null, city: null, org: null,
    proxies: {
      HTTPS_PROXY: process.env.HTTPS_PROXY ?? process.env.https_proxy ?? null,
      HTTP_PROXY: process.env.HTTP_PROXY ?? process.env.http_proxy ?? null,
      NODE_USE_ENV_PROXY: process.env.NODE_USE_ENV_PROXY ?? null,
    },
    error: null,
    checkedAt: new Date().toISOString(),
  }
  try {
    const res = await fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(6000) })
    const text = await res.text()
    out.ip = /ip=([0-9a-f.:]+)/i.exec(text)?.[1] ?? null
    out.country = /loc=(\w+)/i.exec(text)?.[1] ?? null
  } catch (e) { out.error = String(e?.message ?? e).slice(0, 100) }
  try {
    const res = await fetch('https://ipinfo.io/json', { signal: AbortSignal.timeout(6000) })
    const j = await res.json()
    out.city = j.city ?? null
    out.region = j.region ?? null
    out.org = j.org ?? null
    out.ip = out.ip ?? j.ip ?? null
    out.country = out.country ?? j.country ?? null
  } catch {}
  egressCache = { at: Date.now(), data: out }
  return out
}

/** 解析身份：组织、设备、模型目录。登录前后都会调用。 */
async function refreshIdentity(first = false) {
  try {
    await currentToken(true)
    const orgs = await client().listOrganizations()
    runtime.orgId = orgs?.some((o) => o.id === cfg.orgId) ? cfg.orgId : (orgs?.[0]?.id ?? runtime.orgId)
    const devices = await client().listDevices()
    const local = readDevice()
    if (local !== null && !devices.some((d) => d.id === local.deviceId)) {
      // 设备在账号里已被删除（或换了账号），本地凭据作废，否则会一直拿它重连
      logWarn('device', '本地设备 ' + local.deviceId.slice(0, 20) + ' 已不在账号中，清除本地凭据')
      try { fs.unlinkSync(path.join(DATA_DIR, 'device.json')) } catch {}
    }
    const localDeviceId = readDevice()?.deviceId
    runtime.deviceId = devices?.find((d) => d.id === cfg.deviceId)?.id ?? devices?.find((d) => d.id === localDeviceId)?.id ?? runtime.deviceId
    await refreshCatalog()
    if (!first) console.log('[capy] 身份已刷新 org=' + runtime.orgId)
    return true
  } catch (e) {
    console.warn('[capy] 尚未登录或凭据不可用：' + String(e?.message ?? e).slice(0, 120))
    if (first) console.warn('[capy] 打开管理页完成第 1 步即可。')
    return false
  }
}

/** 浏览器登录的守望线程：轮询 CDP，抓到 __client 就落盘并刷新身份。 */
let loginWatcher = null
function watchBrowserLogin(port) {
  if (loginWatcher !== null) return
  const deadline = Date.now() + 5 * 60 * 1000
  loginWatcher = (async () => {
    try {
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2000))
        let cookies
        try { cookies = await readCookies(port) } catch { continue }
        const { clientToken } = pickClerkCookies(cookies)
        if (!clientToken) continue
        const res = await fetch('https://clerk.capy.ai/v1/client', {
          headers: { Authorization: 'Bearer ' + clientToken, Accept: 'application/json' },
        })
        if (!res.ok) continue
        const body = await res.json()
        const session = body?.response?.sessions?.[0]
        // user 嵌在 session 里，不在 response 顶层
        const user = session?.user ?? body?.response?.user
        if (!session?.id) continue
        saveCredential({
          userId: user.id,
          sessionId: session.id,
          clientToken,
          email: user.email_addresses?.[0]?.email_address ?? null,
          firstName: user.first_name ?? null,
          source: 'browser',
        })
        tokenState = { jwt: null, at: 0 }
        console.log('[capy] 已获取浏览器登录态 userId=' + user.id)
        await refreshIdentity()
        if (runtime.deviceId === null) {
          // 登录后通常还需要重新选一次设备
          try { const ds = await client().listDevices(); runtime.deviceId = ds?.[0]?.id ?? null } catch {}
        }
        return
      }
      console.warn('[capy] 浏览器登录等待超时')
    } finally {
      loginWatcher = null
    }
  })()
}

/**
 * 启动流程。
 *
 * 不用顶层 await：打包成单文件 exe 时入口必须是 CommonJS，
 * 而 CJS 不支持顶层 await，所以启动逻辑收进这里统一调用。
 */
/** 给可能挂住的网络调用套一层超时，避免启动被卡死。 */
function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(label + '超时（' + Math.round(ms / 1000) + 's）')), ms)),
  ])
}

/** 已有实例在跑就直接返回它的端口，避免重复启动抢端口、抢设备。 */
async function detectExistingInstance() {
  try {
    const res = await fetch('http://127.0.0.1:' + cfg.port + '/api/info', { signal: AbortSignal.timeout(1500) })
    if (!res.ok) return null
    const info = await res.json()
    return info?.endpoint ? cfg.port : null
  } catch { return null }
}

async function boot() {
  // Node 的 NODE_USE_ENV_PROXY 只在**进程启动时**读取，运行时改 process.env 无效
  // （实测：运行时设置后 fetch 仍走直连）。所以代理变了就把自己重启成新进程。
  const wantProxy = String(cfg.proxy ?? '').trim()
  const appliedProxy = process.env.CUKO_PROXY_ACTIVE ?? ''
  if (wantProxy !== appliedProxy) {
    // 交给监护进程用新的环境变量重启（它才是唯一能改 env 的地方）
    logInfo('boot', '代理从「' + (appliedProxy || '直连') + '」变为「' + (wantProxy || '直连') + '」，请求重启')
    process.exit(RESTART_CODE)
  }

  // 允许用环境变量临时指定端口：CI 冒烟测试、多实例调试都靠它
  const envPort = Number(process.env.CUKO_PORT ?? process.env.CUKO_HTTP_PORT ?? NaN)
  if (Number.isInteger(envPort) && envPort > 0) cfg.port = envPort
  // 一开始就出声：之前"双击后什么都没有"就是因为日志要等到 listen 之后才出现
  console.log('[capy] 启动中…')
  logInfo('boot', '开始启动 dir=' + DATA_DIR)

  // 已经有实例在跑（比如上次双击的窗口没关），就只把管理页打开，不再起第二个
  const existing = await detectExistingInstance()
  if (existing !== null) {
    const url = 'http://127.0.0.1:' + existing + '/'
    console.log('[capy] 检测到已有实例在运行：' + url)
    logInfo('boot', '已有实例，直接打开 ' + url)
    if (process.env.CAPY_NO_OPEN !== '1') await openBrowser(url, { verify: false })
    return
  }

  // 先起服务、先开页面，身份刷新放后台。
  // 之前先 await refreshIdentity 再 listen，光启动就要 5 秒才见浏览器。
  const wantPort = cfg.port
  const actualPort = await listenFrom(wantPort)
  cfg.port = actualPort
  // 端口被占用而自动 +1 时，把新端口记下来：下次启动就用它，
  // 否则每次都要从 3100 重新往上试，Cuckoo 那边的地址也得跟着改。
  if (actualPort !== wantPort) {
    try {
      saveConfig({ port: actualPort })
      console.log('[capy] 端口 ' + wantPort + ' 被占用，改用 ' + actualPort + ' 并已记住')
      logInfo('boot', '端口从 ' + wantPort + ' 改到 ' + actualPort + '（已写入 config.json）')
    } catch (e) {
      logWarn('boot', '记录端口失败：' + String(e?.message ?? e).slice(0, 100))
    }
  }
  const pageUrl = 'http://127.0.0.1:' + actualPort + '/'
  console.log('[capy] Cuko Provider 运行在 http://127.0.0.1:' + actualPort)
  console.log('[capy] 管理页: ' + pageUrl)
  console.log('[capy] 模型: ' + cfg.models.filter((m) => m.enabled !== false).map((m) => m.id).join(', '))
  if (process.env.CAPY_NO_OPEN !== '1' && process.env.CUKO_SKIP_OPEN !== '1') setTimeout(() => { void openBrowser(pageUrl) }, 300)

  // 后台拿身份：页面已经开了，拉到之后再更新界面/起设备隧道
  void (async () => {
    try {
      await withTimeout(refreshIdentity(true), 20_000, '身份刷新')
      const info = startDeviceTunnel()
      if (info !== null) console.log('[capy] 无头设备 ' + info.deviceId.slice(0, 18) + '… 上线中')
    } catch (e) {
      logWarn('boot', '身份刷新失败（不影响页面）：' + String(e?.message ?? e).slice(0, 120))
    }
  })()
}

process.on('uncaughtException', (e) => {
  logError('boot', '未捕获异常：' + String(e?.message ?? e))
  console.error('[capy] 未捕获异常：' + String(e?.message ?? e))
})
process.on('unhandledRejection', (e) => {
  logError('boot', '未处理 Promise 拒绝：' + String(e?.message ?? e))
})

if (process.env.CUKO_SUPERVISOR === '1') {
  // 被监护的服务进程
  boot().catch((e) => {
    logError('boot', '启动失败：' + String(e?.message ?? e))
    console.error('[capy] 启动失败：' + String(e?.message ?? e))
    process.exit(1)
  })
} else {
  // 前台监护进程：拉起服务、必要时用新配置重启
  supervise().catch((e) => {
    console.error('[capy] 监护进程异常：' + String(e?.message ?? e))
    process.exit(1)
  })
}


