/**
 * 浏览器登录：用一个独立 Chrome 登录 capy.ai，把 Clerk 的 __client cookie 取回来。
 *
 * ## 为什么用 cookie 而不是页面里的 JS
 *
 * Clerk 的 `window.Clerk.session.getToken()` 拿到的是**短命 session token**（60 秒），
 * 存下来没有意义。而 `__client` cookie 是**长期 client token**，
 * 拿它随时能换出新的 session token（见 auth.js 的 azp 逻辑）。
 * 所以只取这一个 cookie 就够了。
 *
 * ## 为什么不复用用户日常的 Chrome
 *
 * 独立 user-data-dir 才不会和用户正在用的窗口抢锁，也不会碰他的登录态。
 *
 * @module src/browser-login
 */
import { spawn } from 'node:child_process'
import { info as logInfo, warn as logWarn } from './log.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DATA_DIR } from './config.js'

export const CREDENTIAL_FILE = path.join(DATA_DIR, 'credential.json')
export const PROFILE_DIR = path.join(DATA_DIR, 'chrome-profile')
export const SIGN_IN_URL = 'https://capy.ai/sign-in'
export const DEBUG_PORT = 9333

export function findChrome() {
  const local = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local')
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ].filter(Boolean)
  return candidates.find((p) => fs.existsSync(p)) ?? null
}

/** 起一个带调试端口的 Chrome。 */
export function launchChrome({ url = SIGN_IN_URL, port = DEBUG_PORT, profileDir = PROFILE_DIR } = {}) {
  const exe = findChrome()
  if (exe === null) {
    logWarn('login', '没有找到 chrome.exe；试过常见安装路径与 CHROME_PATH')
    throw new Error('没有找到 chrome.exe，可用 CHROME_PATH 指定')
  }
  logInfo('login', '准备启动登录浏览器 ' + exe + ' port=' + port)
  fs.mkdirSync(profileDir, { recursive: true })
  const args = [
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profileDir,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    url,
  ]
  const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false })
  child.on('error', (e) => logWarn('login', '登录浏览器启动失败：' + String(e?.message ?? e)))
  child.on('spawn', () => logInfo('login', '登录浏览器进程已创建 pid=' + child.pid))
  child.on('exit', (code) => logInfo('login', '登录浏览器进程退出 code=' + code))
  child.unref()
  return { exe, port, profileDir }
}

async function cdpTargets(port) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`)
      const list = await res.json()
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (page) return page
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('Chrome 调试端口没就绪（' + port + '）')
}

/**
 * 通过 CDP 取**全量** cookie。
 *
 * 必须用 Storage.getCookies 而不是 Network.getCookies 按 URL 过滤：
 * 关键的那个 `__client` 挂在 **`.clerk.capy.ai`** 域上，按 `https://capy.ai/`
 * 过滤会读不到，登录就永远等不到。
 */
export async function readCookies(port, _domain = 'capy.ai') {
  const target = await cdpTargets(port)
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true })
    ws.addEventListener('error', () => reject(new Error('CDP 连接失败')), { once: true })
  })
  let id = 0
  const send = (method, params = {}) => new Promise((resolve) => {
    const myId = ++id
    const onMessage = (event) => {
      let msg
      try { msg = JSON.parse(String(event.data)) } catch { return }
      if (msg.id !== myId) return
      ws.removeEventListener('message', onMessage)
      resolve(msg.result)
    }
    ws.addEventListener('message', onMessage)
    ws.send(JSON.stringify({ id: myId, method, params }))
  })
  await send('Network.enable')
  const result = await send('Storage.getCookies')
  ws.close()
  return result?.cookies ?? []
}

/** 判断当前页面是否已经登录（有 __client 且有 __session）。 */
export function pickClerkCookies(cookies) {
  const get = (name) => cookies.find((c) => c.name === name)?.value ?? null
  return { clientToken: get('__client'), sessionCookie: get('__session') }
}

export function saveCredential(cred) {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(CREDENTIAL_FILE, JSON.stringify({ ...cred, savedAt: new Date().toISOString() }, null, 2), 'utf8')
  try { fs.chmodSync(CREDENTIAL_FILE, 0o600) } catch {}
  return cred
}

export function readCredential() {
  try { return JSON.parse(fs.readFileSync(CREDENTIAL_FILE, 'utf8')) } catch { return null }
}
