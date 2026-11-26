import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createDecipheriv } from 'node:crypto'

const local = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local')
const base = path.join(local, 'Google', 'Chrome', 'User Data')
const prof = path.join(base, 'Default')
const cookies = path.join(prof, 'Network', 'Cookies')
const tmp = path.join(os.tmpdir(), 'ck-probe.db')
fs.copyFileSync(cookies, tmp)
console.log('已复制 cookie 库:', fs.statSync(tmp).size, 'bytes')

const { DatabaseSync } = await import('node:sqlite')
const db = new DatabaseSync(tmp, { readOnly: true })
const rows = db.prepare("SELECT host_key, name, encrypted_value FROM cookies WHERE length(encrypted_value) > 0 LIMIT 8").all()
db.close()
console.log('可解密样本数:', rows.length)

// 从 Local State 取 DPAPI 保护的 AES 密钥
const ls = JSON.parse(fs.readFileSync(path.join(base, 'Local State'), 'utf8'))
const blob = Buffer.from(ls.os_crypt.encrypted_key, 'base64')
const ps = `
Add-Type -AssemblyName System.Security
$b = [Convert]::FromBase64String($env:BLOB)
$p = New-Object byte[] ($b.Length - 5)
[Array]::Copy($b, 5, $p, 0, $b.Length - 5)
$k = [System.Security.Cryptography.ProtectedData]::Unprotect($p, $null, 'CurrentUser')
[Convert]::ToBase64String($k)
`
const key = Buffer.from(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
  encoding: 'utf8', windowsHide: true, env: { ...process.env, BLOB: blob.toString('base64') },
}).trim(), 'base64')
console.log('AES 密钥长度:', key.length)

const dec = (raw) => {
  if (raw.subarray(0, 3).toString('latin1') !== 'v10') return '<非 v10>'
  const d = createDecipheriv('aes-256-gcm', key, raw.subarray(3, 15))
  d.setAuthTag(raw.subarray(raw.length - 16))
  return Buffer.concat([d.update(raw.subarray(15, raw.length - 16)), d.final()]).toString('utf8')
}
let ok = 0
for (const r of rows) {
  try {
    const v = dec(Buffer.from(r.encrypted_value))
    ok += 1
    if (ok <= 3) console.log('  ' + r.host_key + ' | ' + r.name + ' -> ' + v.slice(0, 40))
  } catch {}
}
console.log('成功解密:', ok, '/', rows.length)
