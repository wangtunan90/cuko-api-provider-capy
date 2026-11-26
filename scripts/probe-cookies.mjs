/** 验证：直接读用户 Chrome 的 cookie 库，能不能拿到 capy.ai 的 __client。 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const local = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local')
const profiles = [
  path.join(local, 'Google', 'Chrome', 'User Data'),
  path.join(local, 'Google', 'Chrome Beta', 'User Data'),
]
for (const base of profiles) {
  if (!fs.existsSync(base)) continue
  console.log('profile 根:', base)
  const entries = fs.readdirSync(base, { withFileTypes: true }).filter(d => d.isDirectory())
  console.log('  子目录:', entries.map(d => d.name).join(', ').slice(0, 200))
  const cookieFiles = entries
    .map(d => path.join(base, d.name, 'Network', 'Cookies'))
    .filter(p => fs.existsSync(p))
  console.log('  cookie 库:', cookieFiles.length)
  for (const f of cookieFiles) {
    try {
      const { DatabaseSync } = await import('node:sqlite')
      const db = new DatabaseSync(f, { readOnly: true })
      const rows = db.prepare("SELECT host_key, name, length(encrypted_value) AS len FROM cookies WHERE host_key LIKE '%capy.ai%'").all()
      console.log('   ', path.basename(path.dirname(path.dirname(f))), '-> capy cookie 数:', rows.length, JSON.stringify(rows.slice(0, 5)))
      db.close()
    } catch (e) { console.log('    读取失败:', e.message.slice(0, 120)) }
  }
}
