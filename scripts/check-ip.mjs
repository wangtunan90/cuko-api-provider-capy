/**
 * 查本机出口 IP 与地理位置。
 *
 * 为什么要查：Capy 可能按 IP 归属地限制可用性。本服务访问 api.capy.ai
 * 用的是**运行它的这台机器**的出口 IP，不是 Capy 云端沙箱的出口。
 */
const endpoints = [
  ['ipinfo.io', 'https://ipinfo.io/json'],
  ['ip-api.com', 'http://ip-api.com/json/?fields=status,country,regionName,city,isp,query'],
  ['cloudflare trace', 'https://www.cloudflare.com/cdn-cgi/trace'],
]

for (const [name, url] of endpoints) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
    const text = await res.text()
    if (name === 'cloudflare trace') {
      const loc = /loc=(\w+)/.exec(text)?.[1]
      const ip = /ip=([0-9a-f.:]+)/.exec(text)?.[1]
      console.log(name.padEnd(18), '→ loc=' + loc + ' ip=' + ip)
    } else {
      const j = JSON.parse(text)
      const country = j.country ?? j.countryCode
      const region = j.regionName ?? j.region
      const city = j.city
      const ip = j.ip ?? j.query
      const org = j.org ?? j.isp
      console.log(name.padEnd(18), '→ ' + [country, region, city].filter(Boolean).join(' / ') + ' | ip=' + ip + ' | ' + org)
    }
  } catch (e) {
    console.log(name.padEnd(18), '→ 失败: ' + String(e?.message ?? e).slice(0, 60))
  }
}
