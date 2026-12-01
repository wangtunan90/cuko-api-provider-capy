/**
 * 会话映射：Cuko 的 providerSessionId 就是 Capy 的 jamId。
 *
 * 只需要记 cuckSessionId -> jamId，以及 requestId 幂等表。
 *
 * @module src/store
 */
import fs from 'node:fs'
import { SESSIONS_FILE } from './config.js'

let cache = null

function read() {
  if (cache !== null) return cache
  try {
    cache = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'))
  } catch {
    cache = { sessions: {}, requests: {} }
  }
  cache.sessions ??= {}
  cache.requests ??= {}
  return cache
}

function flush() {
  try {
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(cache, null, 2), 'utf8')
  } catch (e) {
    console.warn('[capy] 会话映射写入失败：' + String(e?.message ?? e))
  }
}

export function getSession(cuckSessionId) {
  return read().sessions[cuckSessionId]
}

export function setSession(cuckSessionId, value) {
  read().sessions[cuckSessionId] = { ...value, updatedAt: new Date().toISOString() }
  flush()
}

export function forgetRequest(requestId) { const c = read(); if (!Object.hasOwn(c.requests, requestId)) { return }; delete c.requests[requestId]; flush() }

export function forgetRequest(requestId) { const c = read(); if (!Object.hasOwn(c.requests, requestId)) { return }; delete c.requests[requestId]; flush() }

export function seenRequest(requestId) {
  return Object.hasOwn(read().requests, requestId)
}

export function markRequest(requestId, value) {
  read().requests[requestId] = { ...value, at: new Date().toISOString() }
  flush()
}
