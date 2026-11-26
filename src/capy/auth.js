/**
 * 用 Capy 桌面端已登录的凭据换出可用的 Bearer。
 *
 * ## 为什么需要两步
 *
 * session-credential.json 里存的是 Clerk 的 **client token**（payload 只有
 * { id: client_..., rotating_token }），它不是 API 要的凭据。API 要的是
 * **session token**，得拿 client token 去 Clerk 的 Frontend API 换。
 *
 * ## 为什么必须带 Origin + __client cookie
 *
 * 第一次尝试用 'Authorization: Bearer <client token>' 调 FAPI 换出来的 session
 * token 少了 azp 声明，打 api.capy.ai 一律 401 capy/Unauthorized。
 * 服务端校验 JWT 签名是通过的（本地用 JWKS 验过），缺的就是 azp。
 *
 * 把 client token 放进 __client cookie、同时带 Origin: https://capy.ai，
 * Clerk 才会在签发的 token 里写入 azp: https://capy.ai —— 之后 API 就认了。
 *
 * @module src/capy/auth
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { decryptAesKey, decryptV10, capyUserDataDir } from './dpapi.js'

export const CLERK_FAPI = 'https://clerk.capy.ai'
export const CREDENTIAL_FILE = path.join(path.resolve(import.meta.dirname, '..', '..'), 'data', 'credential.json')

/** 浏览器登录保存的凭据（见 src/browser-login.js）。 */
export function readBrowserCredential() {
  try {
    const saved = JSON.parse(fs.readFileSync(CREDENTIAL_FILE, 'utf8'))
    if (typeof saved?.clientToken === 'string' && typeof saved?.sessionId === 'string') {
      return { userId: saved.userId ?? null, sessionId: saved.sessionId, clientToken: saved.clientToken, source: 'browser' }
    }
    return null
  } catch {
    return null
  }
}
export const WEB_ORIGIN = 'https://capy.ai'

/**
 * 读会话凭据，返回 { userId, sessionId, clientToken }。
 *
 * 优先用**浏览器登录**保存的 data/credential.json —— 这是给任意用户用的路径，
 * 不依赖 Capy 桌面端。没有时才回退到本机 Capy 的 DPAPI 凭据。
 */
export function readStoredCredential(userDataDir = capyUserDataDir()) {
  const browserCred = readBrowserCredential()
  if (browserCred !== null) return browserCred
  const file = path.join(userDataDir, 'session-credential.json')
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'))
  const key = decryptAesKey(userDataDir)
  const clientToken = decryptV10(key, stored.ciphertext)
  return { userId: stored.userId, sessionId: stored.sessionId, clientToken }
}

/**
 * 用 client token 换 session token。
 *
 * @param {{ sessionId: string, clientToken: string }} cred
 * @returns {Promise<string>} 带 azp 的 session JWT
 */
export async function mintSessionToken(cred, { origin = WEB_ORIGIN } = {}) {
  const res = await fetch(`${CLERK_FAPI}/v1/client/sessions/${encodeURIComponent(cred.sessionId)}/tokens`, {
    method: 'POST',
    headers: {
      Cookie: `__client=${cred.clientToken}`,
      Origin: origin,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: '{}',
  })
  if (!res.ok) {
    throw new Error(`Clerk 换 token 失败: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
  }
  const body = await res.json()
  const jwt = body?.jwt ?? body?.token
  if (typeof jwt !== 'string' || jwt.length === 0) throw new Error('Clerk 没有返回 jwt')
  return jwt
}

/** 一步到位：读凭据 + 换 token。 */
export async function getSessionToken(userDataDir) {
  const cred = readStoredCredential(userDataDir)
  const jwt = await mintSessionToken(cred)
  return { jwt, userId: cred.userId, sessionId: cred.sessionId }
}
