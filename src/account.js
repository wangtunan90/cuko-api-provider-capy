/**
 * 账号 / 设备状态汇总，供管理页展示与「辅助登录」使用。
 *
 * @module src/account
 */
import { spawn } from 'node:child_process'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readStoredCredential } from './capy/auth.js'

/** capy.exe 的常见安装位置。 */
export function capyExePath() {
  const local = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local')
  return path.join(local, 'Programs', 'Capy', 'Capy.exe')
}

export function isCapyInstalled() {
  return fs.existsSync(capyExePath())
}

export function isCapyRunning() {
  // 端口 51915 只在主进程活着时监听；用它做低成本判断
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port: 51915 })
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => resolve(false))
    setTimeout(() => { socket.destroy(); resolve(false) }, 600).unref?.()
  })
}

/** 启动 Capy（隐藏到托盘），用于辅助登录 / 恢复设备在线。 */
export function launchCapy() {
  const exe = capyExePath()
  if (!fs.existsSync(exe)) throw new Error('没有找到 capy.exe：' + exe)
  const child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false })
  child.unref()
  return exe
}

/** 本地凭据的基本信息（不联网）。 */
export function localCredentialInfo() {
  try {
    const stored = JSON.parse(fs.readFileSync(
      path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'Capy', 'session-credential.json'),
      'utf8',
    ))
    return { present: true, userId: stored.userId ?? null, sessionId: stored.sessionId ?? null }
  } catch {
    return { present: false }
  }
}
