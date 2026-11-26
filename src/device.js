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
export async function enrollDevice({ orgId, call }, opts = {}) {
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
      return writeDevice(info)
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
  const { onFrame, onStatus } = hooks
  let ws = null
  let stopped = false
  let readyTimer = null
  let resolveClosed
  const closed = new Promise((r) => { resolveClosed = r })

  const connect = () => {
    if (stopped) return
    onStatus?.('connecting')
    ws = new WebSocket(TUNNEL_URL, { headers: { Authorization: 'Bearer ' + info.token } })
    let helloSent = false

    const failTimer = setTimeout(() => {
      if (!helloSent) { onStatus?.('hello-timeout'); try { ws.close() } catch {} }
    }, HELLO_TIMEOUT_MS)

    ws.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : null
      if (raw === null) return
      let frame
      try { frame = JSON.parse(raw) } catch { return }
      onFrame?.(frame)
      try {
        fs.appendFileSync(path.join(DATA_DIR, 'frames-debug.log'), new Date().toISOString() + ' <- ' + JSON.stringify(frame).slice(0, 4000) + '\n')
      } catch {}
      logInfo('device', '收到帧 type=' + (frame.type ?? '?') + (frame.type === 'ping' ? '' : ' ' + JSON.stringify(frame).slice(0, 160)))

      if (frame.type === 'ping') {
        if (!helloSent) {
          helloSent = true
          clearTimeout(failTimer)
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
        }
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
      logInfo('device', '隧道关闭 code=' + event.code + ' reason=' + JSON.stringify(String(event.reason ?? '')))
      if (stopped) { resolveClosed('stopped'); return }
      const reason = CLOSE_REASON[event.code] ?? ('code:' + event.code)
      onStatus?.('closed', reason)
      if (reason === 'refused' || reason === 'update-required' || reason === 'cap') {
        resolveClosed(reason)
        return
      }
      // 其它情况按抖动退避重连
      setTimeout(connect, 2000)
    })
  }

  connect()

  return {
    stop() {
      stopped = true
      clearTimeout(readyTimer)
      try { ws?.close() } catch {}
    },
    closed,
  }
}
