const res = await fetch('http://127.0.0.1:3100/v1/responses', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ cuckSessionId: 'cuck_peek', requestId: 'req_peek_' + Date.now(), model: 'particle/particle-1', input: [{ type: 'text', text: '只回复ok' }] }),
})
const t = await res.text()
const blocks = t.split('\n\n').filter(Boolean).slice(0, 3)
for (const b of blocks) console.log(b.replace(/\n/g, ' | ').slice(0, 260))
