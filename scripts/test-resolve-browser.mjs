import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const readReg = (key, valueName) => {
  try {
    const args = ['query', key]
    args.push(valueName === null ? '/ve' : '/v', ...(valueName === null ? [] : [valueName]))
    const out = execFileSync('reg', args, { encoding: 'utf8', windowsHide: true, timeout: 5000 })
    const m = out.match(/REG_SZ\s+(.+?)\s*$/m)
    return m?.[1]?.trim() ?? null
  } catch { return null }
}
const progId = readReg('HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice', 'ProgId')
console.log('ProgId =', progId)
const cmd = readReg('HKCR\\' + progId + '\\shell\\open\\command', null)
console.log('command =', cmd)
const exe = cmd?.match(/^"([^"]+)"|^([^\s]+)/)
const path = (exe?.[1] ?? exe?.[2] ?? '').trim()
console.log('exe =', path, '| 存在:', fs.existsSync(path))
