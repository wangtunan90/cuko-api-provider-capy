import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient } from '../src/capy/client.js'
import { readDevice } from '../src/device.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const c = new CapyClient({ token: async () => jwt, orgId: org.id })
const mine = readDevice()
console.log('本地 device.json: ' + (mine?.deviceId ?? '(无)'))
for (const d of await c.listDevices()) {
  console.log('  ' + d.name.padEnd(18) + d.id + '  connected=' + d.connected)
}
const capyRunning = (await import('node:child_process')).execSync('tasklist /FI "IMAGENAME eq Capy.exe" /NH').toString()
console.log('Capy.exe 在运行: ' + /Capy\.exe/i.test(capyRunning))
