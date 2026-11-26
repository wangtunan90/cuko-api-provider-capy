/**
 * Windows DPAPI + Electron safeStorage 解密。
 *
 * Capy 用 Electron 的 safeStorage 存会话凭据：'Local State' 里的 os_crypt.encrypted_key
 * 是 [\"DPAPI\" 前缀 + DPAPI 密文]，解出来是一把 AES-256 密钥；
 * session-credential.json 的 ciphertext 是 \"v10\" + 12B nonce + 密文 + 16B tag 的 AES-GCM 块。
 *
 * DPAPI 只能由同一个 Windows 用户调用，Node 没有原生绑定，所以借一次 PowerShell。
 * 解出的密钥缓存在本地，避免每次请求都起进程。
 *
 * @module src/capy/dpapi
 */
import { execFileSync } from 'node:child_process'
import { createDecipheriv } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const PS_SCRIPT = `
Add-Type -AssemblyName System.Security
$b = [Convert]::FromBase64String($env:CAPY_DPAPI_BLOB)
$p = New-Object byte[] ($b.Length - 5)
[Array]::Copy($b, 5, $p, 0, $b.Length - 5)
$k = [System.Security.Cryptography.ProtectedData]::Unprotect($p, $null, 'CurrentUser')
[Convert]::ToBase64String($k)
`

/**
 * 从 Chrome/Electron 风格的 'Local State' 里解出 AES 密钥。
 *
 * @param {string} userDataDir Electron 的 userData 目录（Capy 是 %APPDATA%\\Capy）
 * @returns {Buffer}
 */
export function decryptAesKey(userDataDir) {
  const localState = JSON.parse(fs.readFileSync(path.join(userDataDir, 'Local State'), 'utf8'))
  const blob = localState?.os_crypt?.encrypted_key
  if (typeof blob !== 'string' || blob.length === 0) {
    throw new Error('Local State 里没有 os_crypt.encrypted_key')
  }
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS_SCRIPT], {
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, CAPY_DPAPI_BLOB: blob },
  })
  const key = Buffer.from(out.trim(), 'base64')
  if (key.length !== 32) throw new Error('解出的 AES 密钥长度不是 32 字节: ' + key.length)
  return key
}

/**
 * 解 'v10' 前缀的 AES-256-GCM 块。
 *
 * @param {Buffer} key 32 字节密钥
 * @param {string} ciphertextB64 'v10' 前缀块的 base64
 * @returns {string} 明文
 */
export function decryptV10(key, ciphertextB64) {
  const raw = Buffer.from(ciphertextB64, 'base64')
  if (raw.subarray(0, 3).toString('latin1') !== 'v10') {
    throw new Error('不是 v10 密文块')
  }
  const iv = raw.subarray(3, 15)
  const tag = raw.subarray(raw.length - 16)
  const body = raw.subarray(15, raw.length - 16)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')
}

/** Capy 桌面端的 userData 目录。 */
export function capyUserDataDir() {
  const appData = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming')
  return path.join(appData, 'Capy')
}
