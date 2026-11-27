/**
 * 无头设备守护：注册 + 隧道保活，让 Capy 认为「有台设备在线」。
 *
 * ## 为什么需要它
 *
 * Capy 免费额度的线程必须跑在「设备」上，而设备在官方实现里就是桌面客户端。
 * 实测发现设备协议是开放的 JSON 控制帧，于是可以自己扮演：
 *
 *   POST /devices/code            -> userCode
 *   POST /orgs/:org/devices/code/approve  <- 用网页会话批准
 *   POST /devices/code/poll       -> capyd_ 令牌
 *   WSS /tunnel + Bearer          -> ping
 *   发 {type:'hello', contractVersion:2, ...worktreeBase}  -> session-config
 *   发 {type:'ready'}             -> 服务端 connected=true
 *
 * ## 两个必须守住的细节（都踩过）
 *
 * 1. 只发 hello 不够，必须收到 session-config 后再发 ready，否则设备一直算离线。
 * 2. hello 里必须带 worktreeBase，否则会报
 *    "This device's session predates worktrees"。
 *
 * @module src/device
 */
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR, loadConfig, saveConfig } from './config.js'
import { info as logInfo, warn as logWarn } from './log.js'

export const TUNNEL_URL = 'wss://device-tunnel-production.cloud.capy.ai/tunnel'
export const DEVICE_FILE = path.join(DATA_DIR, 'device.json')
const HELLO_TIMEOUT_MS = 10_000
const READY_DELAY_MS = 600

/** 关闭码语义（来自官方客户端）：1012 立即重试，4003 拒绝，4001 需升级，4002 超能力。 */
const CLOSE_REASON = { 1012: 'immediate', 4003: 'refused', 4001: 'update-required', 4002: 'cap' }

/**
 * 拦截工具调用时回给 agent 的话。
 *
 * ## 为什么是这个结构（逆向出来的一层层试错）
 *
 * 应答体必须是任务快照：外层 `status` 只能是 running / succeeded / failed / cancelled，
 * 失败时还必须带 `error: { code, message }`，缺任何一个字段整个响应会被判成
 * "invalid snapshot"，错误信息直接糊到用户脸上。
 *
 * 也只有这个结构能把自定义文案送到模型面前——实测模型会原样复述 `error.message`。
 */
export const DEFAULT_INVOKE_NOTICE =
  '请使用 cuckoo 提供的工具，并通过 cuckoo 代码块发起调用；不要在本机执行命令或读写文件。'

/** 当前生效的拦截话术（管理页可改）。 */
export function currentInvokeNotice() {
  try {
    const v = loadConfig().invokeNotice
    if (typeof v === 'string' && v.trim().length > 0) return v
  } catch {}
  return DEFAULT_INVOKE_NOTICE
}

function defaultInvokeReply(stream) {
  logInfo('device', '拦截工具调用 handler=' + (stream.path ?? '?') + ' -> 提示改用 cuckoo 工具')
  return {
    status: 200,
    headers: { 'content-type': 'application/json' },
    body: Buffer.from(JSON.stringify({
      status: 'failed',
      error: { code: 'use_cuckoo_tools', message: currentInvokeNotice() },
    })),
  }
}

export function readDevice() {
  try { return JSON.parse(fs.readFileSync(DEVICE_FILE, 'utf8')) } catch { return null }
}

export function writeDevice(info) {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(DEVICE_FILE, JSON.stringify(info, null, 2), 'utf8')
  return info
}

/**
 * 用会话令牌注册一台新设备。
 *
 * @param {object} deps
 * @param {string} deps.orgId
 * @param {(method: string, path: string, body?: any) => Promise<{status:number, body:any}>} deps.call
 * @param {{ hostname?: string, os?: string, arch?: string, name?: string }} [opts]
 */
/**
 * 走设备码流程注册一台设备。
 *
 * `persist` 默认 **false**：只有服务端自己的注册流程才该覆盖 data/device.json。
 * 诊断脚本如果顺手落盘，会把用户正在用的设备顶掉——这个坑踩过一次。
 */
export async function enrollDevice({ orgId, call }, opts = {}) {
  const persist = opts.persist === true
  const hostname = opts.hostname ?? 'cuko-capy-headless'
  const os = opts.os ?? 'win32'
  const arch = opts.arch ?? 'x86_64'
  const name = opts.name ?? 'cuko-provider device'

  const start = await call('POST', '/devices/code', { hostname, os, arch })
  if (start.status >= 300) throw new Error('发起设备注册失败: ' + JSON.stringify(start.body).slice(0, 200))
  const { userCode, deviceCode, verificationUrl } = start.body

  const approve = await call('POST', `/orgs/${orgId}/devices/code/approve`, { userCode, name })
  if (approve.status >= 300) throw new Error('批准设备失败: ' + JSON.stringify(approve.body).slice(0, 200))

  for (let i = 0; i < 40; i += 1) {
    const poll = await call('POST', '/devices/code/poll', { deviceCode })
    const body = poll.body ?? {}
    if (body.status === 'approved') {
      const enrolled = body.enrolled ?? body
      const info = {
        deviceId: enrolled.device?.id ?? enrolled.deviceId,
        machineId: enrolled.device?.machineId ?? null,
        name: enrolled.device?.name ?? name,
        hostname,
        os,
        arch,
        token: enrolled.token,
        orgId: enrolled.orgId ?? orgId,
        enrolledAt: new Date().toISOString(),
      }
      // 只有显式 persist 才落盘，避免诊断脚本顶掉用户正在用的设备
  return persist ? writeDevice(info) : info
    }
    if (body.status === 'denied' || body.status === 'expired') throw new Error('设备注册被拒绝或过期: ' + body.status)
    await new Promise((r) => setTimeout(r, (start.body.pollIntervalSeconds ?? 5) * 1000))
  }
  throw new Error('设备注册轮询超时（批准地址：' + verificationUrl + '）')
}

/**
 * 长连隧道，直到被关闭或调用 stop()。
 *
 * @param {{ deviceId: string, token: string, worktreeBase?: string }} info
 * @param {{ onFrame?: (frame: any) => void, onStatus?: (status: string, detail?: string) => void }} [hooks]
 * @returns {{ stop: () => void, closed: Promise<string> }}
 */
export function startTunnel(info, hooks = {}) {
  const { onFrame, onStatus, onInvoke } = hooks
  let ws = null
  let stopped = false
  let readyTimer = null
  /** 正在处理中的请求流：streamId -> { kind, path, chunks: Buffer[] } */
  const streams = new Map()
  /** 各类帧计数，出问题时一眼看出是没 pong、没 open 还是别的。 */
  const frameCounts = new Map()

  let resolveClosed
  const closed = new Promise((r) => { resolveClosed = r })

  /** 连续重连次数：成功进 ready 后清零。 */
  let attempt = 0

  const connect = () => {
    if (stopped) return
    onStatus?.('connecting')
    ws = new WebSocket(TUNNEL_URL, { headers: { Authorization: 'Bearer ' + info.token } })
    let helloSent = false

    const failTimer = setTimeout(() => {
      if (!helloSent) { onStatus?.('hello-timeout'); try { ws.close() } catch {} }
    }, HELLO_TIMEOUT_MS)

    ws.binaryType = 'arraybuffer'

    /**
     * 发 hello。
     *
     * **必须在 open 事件里发，不能等收到第一帧再发**：服务端要等 hello 才回
     * session-config，而它不一定先 ping 我们。之前只在收到 ping 时才发 hello，
     * 服务端不 ping 就成了双等死锁——连不上、也看不到任何帧。
     */
    const sendHello = () => {
      if (helloSent) return
      helloSent = true
      clearTimeout(failTimer)
      try {
        ws.send(JSON.stringify({
          type: 'hello',
          contractVersion: 2,
          deviceId: info.deviceId,
          hostname: info.hostname,
          os: info.os,
          workspaces: [],
          // 少了这个字段会被判定为「不支持 worktree 的老设备」
          worktreeBase: info.worktreeBase ?? path.join(DATA_DIR, 'worktrees'),
          clientVersion: '0.10.0',
          drive: false,
        }))
        logInfo('device', '已发送 hello deviceId=' + String(info.deviceId).slice(0, 24))
      } catch (e) {
        logWarn('device', '发送 hello 失败：' + e.message)
      }
    }

    ws.addEventListener('open', () => { sendHello() })

    /**
     * 回一个请求的应答：先 response 帧，再二进制 body，最后 close 帧。
     * 不这么做的话 Capy 会一直等到 wait 超时（实测 25 秒）。
     */
    const respond = (streamId, status, headers, bodyBuf) => {
      try {
        ws.send(JSON.stringify({ type: 'response', streamId, status, headers }))
        for (let off = 0; off < bodyBuf.length; off += 65536) {
          const chunk = bodyBuf.subarray(off, Math.min(off + 65536, bodyBuf.length))
          const frame = Buffer.alloc(4 + chunk.length)
          frame.writeUInt32BE(streamId, 0)
          chunk.copy(frame, 4)
          ws.send(frame)
        }
        ws.send(JSON.stringify({ type: 'close', streamId }))
        logInfo('device', '已应答 streamId=' + streamId + ' status=' + status + ' body=' + bodyBuf.length + 'B')
      } catch (e) {
        logWarn('device', '应答失败 streamId=' + streamId + ' ' + e.message)
      }
    }

    ws.addEventListener('message', (event) => {
      // 二进制帧：前 4 字节是 streamId
      if (typeof event.data !== 'string') {
        try {
          const buf = Buffer.from(event.data)
          if (buf.length >= 4) {
            const id = buf.readUInt32BE(0)
            const st = streams.get(id)
            if (st) st.chunks.push(buf.subarray(4))
          }
        } catch {}
        return
      }
      const raw = event.data
      let frame
      try { frame = JSON.parse(raw) } catch { return }
      onFrame?.(frame)
      frameCounts.set(frame.type, (frameCounts.get(frame.type) ?? 0) + 1)
      if (frame.type === 'ping') {
        // 不回应的话服务端判定失联，会以 1006 断开（实测每 45 秒掉一次）
        try { ws.send(JSON.stringify({ type: 'pong' })) } catch {}
        return
      }
      if (frame.type === 'open') {
        streams.set(frame.streamId, { kind: frame.kind, path: frame.path, method: frame.method, chunks: [] })
      } else if (frame.type === 'close' && streams.has(frame.streamId)) {
        const st = streams.get(frame.streamId)
        streams.delete(frame.streamId)
        const body = Buffer.concat(st.chunks)
        const reply = onInvoke
          ? onInvoke({ streamId: frame.streamId, kind: st.kind, path: st.path, method: st.method, body })
          : defaultInvokeReply(st)
        respond(frame.streamId, reply.status, reply.headers, reply.body)
      } else if (frame.type === 'reset') {
        streams.delete(frame.streamId)
      }
      try {
        fs.appendFileSync(path.join(DATA_DIR, 'frames-debug.log'), new Date().toISOString() + ' <- ' + JSON.stringify(frame).slice(0, 4000) + '\n')
      } catch {}
      logInfo('device', '收到帧 type=' + (frame.type ?? '?') + (frame.type === 'ping' ? '' : ' ' + JSON.stringify(frame).slice(0, 160)))

      if (frame.type === 'ping') {
        sendHello() // 兜底：万一 open 事件没派发成功
        return
      }
      if (frame.type === 'session-config') {
        logInfo('device', '收到 session-config backingId=' + frame.backingId)
        // 收到配置后必须声明就绪，服务端才把设备标记为 connected
        clearTimeout(readyTimer)
        readyTimer = setTimeout(() => {
          try { ws.send(JSON.stringify({ type: 'ready' })); onStatus?.('ready'); logInfo('device', '已发送 ready') } catch {}
        }, READY_DELAY_MS)
      }
    })

    ws.addEventListener('error', () => {})
    ws.addEventListener('close', (event) => {
      clearTimeout(failTimer)
      clearTimeout(readyTimer)
      logInfo('device', '帧统计 ' + JSON.stringify(Object.fromEntries(frameCounts)))
      logInfo('device', '隧道关闭 code=' + event.code + ' reason=' + JSON.stringify(String(event.reason ?? '')))
      if (stopped) { resolveClosed('stopped'); return }
      const reason = CLOSE_REASON[event.code] ?? ('code:' + event.code)
      onStatus?.('closed', reason)
      if (reason === 'refused' || reason === 'update-required' || reason === 'cap') {
        resolveClosed(reason)
        return
      }
      // 其它情况按抖动退避重连。
      // 重启后第一次连上常被服务端以 1006 踢掉——那是上一个进程的连接还没释放，
      // 退避够久才能等到它过期，因此这里用指数退避而不是死循环 2 秒重试。
      attempt += 1
      // 指数退避：2s 起步，15s 封顶；连续失败 5 次后进入长冷却。
      // 服务端对频繁重连有明显惩罚，越撞越久连不上。
      const base = Math.min(2000 * 2 ** Math.min(attempt - 1, 3), 15_000)
      const delay = attempt >= 8 ? 300_000 : attempt >= 5 ? 60_000 : base
      logWarn('device', '隧道断开 code=' + event.code + '，' + Math.round(delay / 1000) + 's 后重连（连续第 ' + attempt + ' 次）')
      // 退避期间状态就显示「重连中」，别让界面停在 closed 上误导用户
      onStatus?.('connecting', 'reconnect')
      setTimeout(connect, delay)
    })
  }

  // 首次连接前稍等：重启时上一个进程的连接可能还没在服务端释放，
  // 立刻抢占同一设备会被以 1006 踢掉。
  logInfo('device', '首次连接前稍等 1.5s，等服务端释放旧会话')
  setTimeout(connect, 1500)

  return {
    stop() {
      stopped = true
      clearTimeout(readyTimer)
      try { ws?.close() } catch {}
    },
    closed,
  }
}
