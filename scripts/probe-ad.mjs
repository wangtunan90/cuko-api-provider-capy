import { getSessionToken } from '../src/capy/auth.js'
import { CapyClient, buildHeaders, API_ORIGIN, APP_BASE } from '../src/capy/client.js'
const { jwt } = await getSessionToken()
const org = (await new CapyClient({ token: async () => jwt, orgId: '' }).listOrganizations())[0]
const list = await new CapyClient({ token: async () => jwt, orgId: org.id }).listJams({ limit: 5 })
for (const jam of list.items.slice(0, 3)) {
  const res = await fetch(API_ORIGIN + APP_BASE + `/orgs/${org.id}/jams/${jam.id}/ad`, { headers: buildHeaders(jwt) })
  const t = await res.text()
  console.log(jam.id.slice(0, 22), '->', res.status, t.slice(0, 400))
}
