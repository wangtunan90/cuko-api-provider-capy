/**
 * 轻量文件日志：控制台 + 落盘 data/logs/app-YYYYMMDD.log。
 *
 * 目的是**事后可查**——用户自己跑服务时，出问题只需要把日志文件给我，
 * 不用他们复述现象。
 *
 * @module src/log
 */
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR } from './config.js'

const LOG_DIR = path.join(DATA_DIR, 'logs')
let stream = null

function ensure() {
  if (stream !== null) return stream
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })
    const day = new Date().toISOString().slice(0, 10)
    stream = fs.createWriteStream(path.join(LOG_DIR, 'app-' + day + '.log'), { flags: 'a' })
  } catch {
    stream = { write: () => {} }
  }
  return stream
}

const stamp = () => new Date().toISOString().replace('T', ' ').slice(0, 23)

/**
 * @param {string} level info|warn|error|debug
 * @param {string} scope 模块名
 * @param {string} message
 * @param {any} [data]
 */
export function log(level, scope, message, data) {
  const line = stamp() + ' [' + level + '] [' + scope + '] ' + message
    + (data === undefined ? '' : ' ' + safeJson(data))
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
  try { ensure().write(line + '\n') } catch {}
}

function safeJson(v) {
  try { return JSON.stringify(v).slice(0, 2000) } catch { return '[unserializable]' }
}

export const info = (scope, message, data) => log('info', scope, message, data)
export const warn = (scope, message, data) => log('warn', scope, message, data)
export const error = (scope, message, data) => log('error', scope, message, data)

export const logDir = LOG_DIR
