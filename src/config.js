/**
 * 运行时配置。
 *
 * templateJamId 是整个方案的地基：Capy 的侧线程会继承父会话的全部历史，
 * 所以必须有一个**冻结的模板根会话**当父节点。一旦往模板里追加内容，
 * 之后所有新对话都会带上它。
 *
 * @module src/config
 */
import fs from 'node:fs'
import path from 'node:path'

/**
 * 应用根目录。
 *
 * 打包成 exe 后 `process.execPath` 就是 exe 本身，数据跟着 exe 走；
 * 用 node 直接跑时则是项目根目录。可用 CUKO_ROOT 覆盖。
 */
export const ROOT = (() => {
  if (process.env.CUKO_ROOT) return path.resolve(process.env.CUKO_ROOT)
  const exeDir = path.dirname(process.execPath)
  const bundled = !/^node(\.exe)?$/i.test(path.basename(process.execPath))
  // 单文件 exe 里 import.meta.dirname 是 undefined（代码是从 data: URL 加载的）
  if (bundled || import.meta.dirname === undefined) return exeDir
  return path.resolve(import.meta.dirname, '..')
})()

/**
 * 数据目录。
 *
 * 名字带上前缀，避免和用户电脑上其它程序的 `data` 目录撞车；
 * 打包后它就在 exe 旁边，整体可拷贝、可搬移。可用 CUKO_DATA_DIR 覆盖。
 */
export const DATA_DIR = process.env.CUKO_DATA_DIR
  ? path.resolve(process.env.CUKO_DATA_DIR)
  : path.join(ROOT, 'cuko-api-provider-capy-data')

/**
 * 老版本的目录叫 data/，首次运行新版本时把里面的东西搬过来，
 * 免得用户升级后"登录态没了"。
 */
function migrateLegacyData() {
  const legacy = path.join(ROOT, 'data')
  try {
    if (fs.existsSync(DATA_DIR) || !fs.existsSync(legacy)) return
    fs.mkdirSync(DATA_DIR, { recursive: true })
    for (const name of fs.readdirSync(legacy)) {
      const from = path.join(legacy, name)
      const to = path.join(DATA_DIR, name)
      const st = fs.statSync(from)
      if (st.isFile()) fs.copyFileSync(from, to)
      else if (name === 'logs') fs.cpSync(from, to, { recursive: true })
      // chrome-profile 体积大且可重建，不搬；用户重新登录一次即可
    }
    console.log('[capy] 已把旧的 data/ 迁移到 ' + path.basename(DATA_DIR))
  } catch (e) {
    console.warn('[capy] 迁移旧数据目录失败：' + String(e?.message ?? e))
  }
}

migrateLegacyData()
export const CONFIG_FILE = path.join(DATA_DIR, 'config.json')
export const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json')

export const DEFAULT_CONFIG = Object.freeze({
  port: 3100,
  /** Capy 组织 id；留空则启动时取第一个 */
  orgId: null,
  /** 设备 id；留空则启动时取第一个 */
  deviceId: null,
  /** 模板根会话 id（侧线程的父节点）。必须由 bootstrap 生成 */
  templateJamId: null,
  /** 对外广播的模型；-ads 后缀是 Capy 的隐藏免费变体 */
  /**
   * 一个 Capy 账号对外暴露的模型。参考项目是「一个账号 = 一个模型」，
   * 这里不是：模型和思考强度都能在**每条消息**上覆盖，所以一个账号能同时供 3 个模型。
   * effort 为空表示用模型自己的默认档。
   */
  models: [
    { id: 'deepseek/deepseek-v4.1-flash-ads', name: 'DeepSeek V4.1 Flash', enabled: true, effort: 'max' },
    { id: 'zai/glm-5.3-flash-ads', name: 'GLM-5.3-Flash', enabled: true, effort: 'max' },
    { id: 'particle/particle-1', name: 'Particle-1', enabled: true, effort: 'high' },
  ],
  /** 出站代理，例如 http://127.0.0.1:7890；空字符串表示直连。 */
  proxy: '',
  /** 引导是否已完成。存服务端，换浏览器/换端口都不会丢。 */
  onboarded: false,
  /**
   * 拦截到 Capy 的工具调用时，回给模型的那句话。
   * 模型会原样复述它，所以措辞直接决定它接下来怎么干活。
   */
  invokeNotice: '请使用 cuckoo 提供的工具，并通过 cuckoo 代码块发起调用；不要在本机执行命令或读写文件。',
  /** 事件轮询间隔（毫秒）。Capy 按消息提交，不是逐 token */
  pollIntervalMs: 800,
  /** 单轮总超时 */
  turnTimeoutMs: 600000,
})

export function loadConfig() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(CONFIG_FILE)) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf8')
    return { ...DEFAULT_CONFIG }
  }
  // 记事本保存会带 BOM，直接 JSON.parse 会抛 Unexpected token；
  // 配置坏了不该让整个程序起不来，退化成默认值并警告。
  let stored
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '')
    stored = JSON.parse(raw)
  } catch (e) {
    console.warn('[capy] config.json 解析失败，改用默认配置：' + String(e?.message ?? e).slice(0, 100))
    stored = {}
  }
  const merged = { ...DEFAULT_CONFIG, ...stored }
  // 按 id 合并模型配置，保留用户改过的 effort / enabled，同时吃到新默认值
  if (Array.isArray(stored.models) && stored.models.length > 0) {
    merged.models = stored.models.map((m) => {
      const base = DEFAULT_CONFIG.models.find((d) => d.id === m.id) ?? m
      return { ...base, ...m, enabled: m.enabled !== false }
    })
  }
  return merged
}

export function saveConfig(patch) {
  const next = { ...loadConfig(), ...patch }
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), 'utf8')
  return next
}
