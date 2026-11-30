/** 看 Capy 响应里有没有暴露地区判断（Cloudflare 头等）。 */
import { getSessionToken } from '../src/capy/auth.js'
import { buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'

const { jwt } = await getSessionToken()
const res = await fetch(API_ORIGIN + APP_BASE + '/organizations', {
  headers: { ...buildHeaders(jwt), Accept: 'application/json' },
})
console.log('HTTP', res.status)
const interesting = ['cf-ipcountry', 'cf-ray', 'x-country', 'x-region', 'x-geo', 'server', 'vary']
for (const [k, v] of res.headers) {
  if (interesting.includes(k.toLowerCase()) || k.toLowerCase().startsWith('cf-')) console.log('  ' + k + ': ' + v)
}
const body = await res.text()
console.log('body 前 120:', body.slice(0, 120))
