var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/capy/dpapi.js
import { execFileSync } from "node:child_process";
import { createDecipheriv } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
function decryptAesKey(userDataDir) {
  const localState = JSON.parse(fs.readFileSync(path.join(userDataDir, "Local State"), "utf8"));
  const blob = localState?.os_crypt?.encrypted_key;
  if (typeof blob !== "string" || blob.length === 0) {
    throw new Error("Local State \u91CC\u6CA1\u6709 os_crypt.encrypted_key");
  }
  const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_SCRIPT], {
    encoding: "utf8",
    windowsHide: true,
    env: { ...process.env, CAPY_DPAPI_BLOB: blob }
  });
  const key = Buffer.from(out.trim(), "base64");
  if (key.length !== 32) throw new Error("\u89E3\u51FA\u7684 AES \u5BC6\u94A5\u957F\u5EA6\u4E0D\u662F 32 \u5B57\u8282: " + key.length);
  return key;
}
function decryptV10(key, ciphertextB64) {
  const raw = Buffer.from(ciphertextB64, "base64");
  if (raw.subarray(0, 3).toString("latin1") !== "v10") {
    throw new Error("\u4E0D\u662F v10 \u5BC6\u6587\u5757");
  }
  const iv = raw.subarray(3, 15);
  const tag = raw.subarray(raw.length - 16);
  const body = raw.subarray(15, raw.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}
function capyUserDataDir() {
  const appData = process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming");
  return path.join(appData, "Capy");
}
var PS_SCRIPT;
var init_dpapi = __esm({
  "src/capy/dpapi.js"() {
    PS_SCRIPT = `
Add-Type -AssemblyName System.Security
$b = [Convert]::FromBase64String($env:CAPY_DPAPI_BLOB)
$p = New-Object byte[] ($b.Length - 5)
[Array]::Copy($b, 5, $p, 0, $b.Length - 5)
$k = [System.Security.Cryptography.ProtectedData]::Unprotect($p, $null, 'CurrentUser')
[Convert]::ToBase64String($k)
`;
  }
});

// src/config.js
import fs2 from "node:fs";
import path2 from "node:path";
function migrateLegacyData() {
  const legacy = path2.join(ROOT, "data");
  try {
    if (fs2.existsSync(DATA_DIR) || !fs2.existsSync(legacy)) return;
    fs2.mkdirSync(DATA_DIR, { recursive: true });
    for (const name of fs2.readdirSync(legacy)) {
      const from = path2.join(legacy, name);
      const to = path2.join(DATA_DIR, name);
      const st = fs2.statSync(from);
      if (st.isFile()) fs2.copyFileSync(from, to);
      else if (name === "logs") fs2.cpSync(from, to, { recursive: true });
    }
    console.log("[capy] \u5DF2\u628A\u65E7\u7684 data/ \u8FC1\u79FB\u5230 " + path2.basename(DATA_DIR));
  } catch (e) {
    console.warn("[capy] \u8FC1\u79FB\u65E7\u6570\u636E\u76EE\u5F55\u5931\u8D25\uFF1A" + String(e?.message ?? e));
  }
}
function loadConfig() {
  fs2.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs2.existsSync(CONFIG_FILE)) {
    fs2.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2), "utf8");
    return { ...DEFAULT_CONFIG };
  }
  let stored;
  try {
    const raw = fs2.readFileSync(CONFIG_FILE, "utf8").replace(/^\uFEFF/, "");
    stored = JSON.parse(raw);
  } catch (e) {
    console.warn("[capy] config.json \u89E3\u6790\u5931\u8D25\uFF0C\u6539\u7528\u9ED8\u8BA4\u914D\u7F6E\uFF1A" + String(e?.message ?? e).slice(0, 100));
    stored = {};
  }
  const merged = { ...DEFAULT_CONFIG, ...stored };
  if (Array.isArray(stored.models) && stored.models.length > 0) {
    merged.models = stored.models.map((m) => {
      const base = DEFAULT_CONFIG.models.find((d) => d.id === m.id) ?? m;
      return { ...base, ...m, enabled: m.enabled !== false };
    });
  }
  return merged;
}
function saveConfig(patch) {
  const next = { ...loadConfig(), ...patch };
  fs2.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), "utf8");
  return next;
}
var ROOT, DATA_DIR, CONFIG_FILE, SESSIONS_FILE, DEFAULT_CONFIG;
var init_config = __esm({
  "src/config.js"() {
    ROOT = (() => {
      if (process.env.CUKO_ROOT) return path2.resolve(process.env.CUKO_ROOT);
      const exeDir = path2.dirname(process.execPath);
      const bundled = !/^node(\.exe)?$/i.test(path2.basename(process.execPath));
      if (bundled || import.meta.dirname === void 0) return exeDir;
      return path2.resolve(import.meta.dirname, "..");
    })();
    DATA_DIR = process.env.CUKO_DATA_DIR ? path2.resolve(process.env.CUKO_DATA_DIR) : path2.join(ROOT, "cuko-api-provider-capy-data");
    migrateLegacyData();
    CONFIG_FILE = path2.join(DATA_DIR, "config.json");
    SESSIONS_FILE = path2.join(DATA_DIR, "sessions.json");
    DEFAULT_CONFIG = Object.freeze({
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
        { id: "deepseek/deepseek-v4.1-flash-ads", name: "DeepSeek V4.1 Flash", enabled: true, effort: "high" },
        { id: "zai/glm-5.3-flash-ads", name: "GLM-5.3-Flash", enabled: true, effort: "high" },
        { id: "particle/particle-1", name: "Particle-1", enabled: true, effort: "medium" }
      ],
      /** 引导是否已完成。存服务端，换浏览器/换端口都不会丢。 */
      onboarded: false,
      /**
       * 拦截到 Capy 的工具调用时，回给模型的那句话。
       * 模型会原样复述它，所以措辞直接决定它接下来怎么干活。
       */
      invokeNotice: "\u8BF7\u4F7F\u7528 cuckoo \u63D0\u4F9B\u7684\u5DE5\u5177\uFF0C\u5E76\u901A\u8FC7 cuckoo \u4EE3\u7801\u5757\u53D1\u8D77\u8C03\u7528\uFF1B\u4E0D\u8981\u5728\u672C\u673A\u6267\u884C\u547D\u4EE4\u6216\u8BFB\u5199\u6587\u4EF6\u3002",
      /** 事件轮询间隔（毫秒）。Capy 按消息提交，不是逐 token */
      pollIntervalMs: 800,
      /** 单轮总超时 */
      turnTimeoutMs: 6e5
    });
  }
});

// src/capy/auth.js
var auth_exports = {};
__export(auth_exports, {
  CLERK_FAPI: () => CLERK_FAPI,
  CREDENTIAL_FILE: () => CREDENTIAL_FILE,
  WEB_ORIGIN: () => WEB_ORIGIN,
  getSessionToken: () => getSessionToken,
  mintSessionToken: () => mintSessionToken,
  readBrowserCredential: () => readBrowserCredential,
  readStoredCredential: () => readStoredCredential
});
import fs3 from "node:fs";
import path3 from "node:path";
function readBrowserCredential() {
  try {
    const saved = JSON.parse(fs3.readFileSync(CREDENTIAL_FILE, "utf8"));
    if (typeof saved?.clientToken === "string" && typeof saved?.sessionId === "string") {
      return { userId: saved.userId ?? null, sessionId: saved.sessionId, clientToken: saved.clientToken, source: "browser" };
    }
    return null;
  } catch {
    return null;
  }
}
function readStoredCredential(userDataDir = capyUserDataDir()) {
  const browserCred = readBrowserCredential();
  if (browserCred !== null) return browserCred;
  const file = path3.join(userDataDir, "session-credential.json");
  const stored = JSON.parse(fs3.readFileSync(file, "utf8"));
  const key = decryptAesKey(userDataDir);
  const clientToken = decryptV10(key, stored.ciphertext);
  return { userId: stored.userId, sessionId: stored.sessionId, clientToken };
}
async function mintSessionToken(cred, { origin = WEB_ORIGIN } = {}) {
  const res = await fetch(`${CLERK_FAPI}/v1/client/sessions/${encodeURIComponent(cred.sessionId)}/tokens`, {
    method: "POST",
    headers: {
      Cookie: `__client=${cred.clientToken}`,
      Origin: origin,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: "{}"
  });
  if (!res.ok) {
    throw new Error(`Clerk \u6362 token \u5931\u8D25: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  }
  const body = await res.json();
  const jwt = body?.jwt ?? body?.token;
  if (typeof jwt !== "string" || jwt.length === 0) throw new Error("Clerk \u6CA1\u6709\u8FD4\u56DE jwt");
  return jwt;
}
async function getSessionToken(userDataDir) {
  const cred = readStoredCredential(userDataDir);
  const jwt = await mintSessionToken(cred);
  return { jwt, userId: cred.userId, sessionId: cred.sessionId };
}
var CLERK_FAPI, CREDENTIAL_FILE, WEB_ORIGIN;
var init_auth = __esm({
  "src/capy/auth.js"() {
    init_dpapi();
    init_config();
    CLERK_FAPI = "https://clerk.capy.ai";
    CREDENTIAL_FILE = path3.join(DATA_DIR, "credential.json");
    WEB_ORIGIN = "https://capy.ai";
  }
});

// src/capy/client.js
var client_exports = {};
__export(client_exports, {
  API_ORIGIN: () => API_ORIGIN,
  APP_BASE: () => APP_BASE,
  CLIENT_FEATURES: () => CLIENT_FEATURES,
  CapyClient: () => CapyClient,
  WEB_ORIGIN: () => WEB_ORIGIN2,
  buildHeaders: () => buildHeaders,
  extractReply: () => extractReply,
  ulid: () => ulid
});
function buildHeaders(token, opts = {}) {
  const {
    surface = "web",
    clientId = "web_" + Math.random().toString(36).slice(2, 18),
    timezone = "Asia/Shanghai",
    features = CLIENT_FEATURES
  } = opts;
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    "Content-Type": "application/json",
    Origin: WEB_ORIGIN2,
    "x-capy-client-features": features.join(","),
    "x-capy-client-surface": surface,
    "x-capy-client-id": clientId,
    "x-capy-client-timezone": timezone
  };
}
function ulid(now = Date.now()) {
  let t = now;
  let time = "";
  for (let i = 0; i < 10; i += 1) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  let random = "";
  for (const byte of globalThis.crypto.getRandomValues(new Uint8Array(16))) random += ALPHABET[byte % 32];
  return time + random;
}
function extractReply(events = []) {
  let text = "";
  let thinking = "";
  const tools = [];
  const errors = [];
  let done = false;
  for (const ev of events) {
    if (ev?.kind === "error") {
      errors.push(ev.payload?.message ?? JSON.stringify(ev.payload));
      done = true;
      continue;
    }
    if (ev?.kind === "tool_result" && typeof ev.payload?.blocks?.[0]?.text === "string" && ev.payload.blocks[0].text === "Message delivered.") {
      done = true;
    }
    if (ev?.kind !== "assistant") continue;
    for (const block of ev.payload?.blocks ?? []) {
      if (block.type === "thinking") thinking += block.text ?? "";
      else if (block.type === "text" && !ev.payload?.blocks?.some((x) => x.type === "tool_use")) text += block.text ?? "";
      else if (block.type === "tool_use") {
        tools.push({ name: block.toolName, args: block.args });
        if (block.toolName === "message_user" && typeof block.args?.text === "string") text += block.args.text;
      }
    }
  }
  return { text, thinking, tools, errors, done };
}
var API_ORIGIN, APP_BASE, WEB_ORIGIN2, CLIENT_FEATURES, ALPHABET, CapyClient;
var init_client = __esm({
  "src/capy/client.js"() {
    API_ORIGIN = "https://api.capy.ai";
    APP_BASE = "/app";
    WEB_ORIGIN2 = "https://capy.ai";
    CLIENT_FEATURES = Object.freeze(["message-edit", "visual", "ads-models"]);
    ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    CapyClient = class {
      /**
       * @param {object} deps
       * @param {() => Promise<string>} deps.token 每次请求前取最新 token
       * @param {string} deps.orgId
       * @param {object} [deps.clientOptions] 传给 buildHeaders
       */
      constructor({ token, orgId, clientOptions = {} }) {
        this.getToken = token;
        this.orgId = orgId;
        this.clientOptions = clientOptions;
      }
      async request(method, path9, { body } = {}) {
        const token = await this.getToken();
        const res = await fetch(API_ORIGIN + APP_BASE + path9, {
          method,
          headers: buildHeaders(token, this.clientOptions),
          ...body === void 0 ? {} : { body: JSON.stringify(body) }
        });
        const text = await res.text();
        if (!res.ok) {
          const err = new Error(`${method} ${path9} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
          err.status = res.status;
          err.body = text;
          throw err;
        }
        return text.length === 0 ? void 0 : JSON.parse(text);
      }
      listOrganizations() {
        return this.request("GET", "/organizations");
      }
      listDevices() {
        return this.request("GET", `/orgs/${this.orgId}/devices`);
      }
      listModels() {
        return this.request("GET", "/models");
      }
      listJams({ limit = 20 } = {}) {
        return this.request("GET", `/orgs/${this.orgId}/jams?limit=${limit}`);
      }
      /**
       * 新建会话。
       *
       * @param {{ message: string, modelId: string, deviceId: string, jamId?: string, requestId?: string }} opts
       */
      createJam({ message, modelId, deviceId, jamId = "jam_" + ulid(), requestId = ulid() }) {
        return this.request("POST", `/orgs/${this.orgId}/jams`, {
          body: {
            jamId,
            requestId,
            message,
            model: { modelId },
            mentions: [],
            files: [],
            device: { deviceId, workspace: { kind: "worktree" } }
          }
        });
      }
      /**
       * 往已有会话追加一条消息。
       *
       * model 是**每条消息**都能覆盖的：一个账号因此可以同时对外提供多个模型，
       * 不必为每个模型各建一个模板会话。reasoningMode 就是思考强度。
       *
       * @param {string} jamId
       * @param {string} text
       * @param {{ modelId?: string, reasoningMode?: string }} [opts]
       */
      sendMessage(jamId, text, opts = {}) {
        const body = { text };
        if (opts.modelId) {
          body.model = { modelId: opts.modelId, ...opts.reasoningMode ? { reasoningMode: opts.reasoningMode } : {} };
        }
        return this.request("POST", `/orgs/${this.orgId}/jams/${jamId}/message`, { body });
      }
      readEvents(jamId, { limit = 50 } = {}) {
        return this.request("GET", `/orgs/${this.orgId}/jams/${jamId}/events?limit=${limit}`);
      }
    };
  }
});

// index.js
init_auth();
init_client();
init_config();
import http from "node:http";
import { execFileSync as execFileSync2, exec, spawn as spawn3 } from "node:child_process";
import fs9 from "node:fs";
import path8 from "node:path";
import sea from "node:sea";

// src/catalog.js
var BASE_ALIAS = Object.freeze({
  "deepseek/deepseek-v4.1-flash-ads": "deepseek/deepseek-v4.1-flash-1017",
  "zai/glm-5.3-flash-ads": "zai/glm-5.3-flash",
  "particle/particle-1": "particle/particle-1"
});
var FALLBACK_EFFORTS = Object.freeze({
  "deepseek/deepseek-v4.1-flash-ads": ["low", "high", "max"],
  "zai/glm-5.3-flash-ads": ["low", "high", "max"],
  "particle/particle-1": ["low", "medium", "high"]
});
var DEFAULT_EFFORT = Object.freeze({
  "deepseek/deepseek-v4.1-flash-ads": "high",
  "zai/glm-5.3-flash-ads": "high",
  "particle/particle-1": "medium"
});
function fallbackCaps(exposedIds) {
  const out = {};
  for (const id of exposedIds) {
    const efforts = FALLBACK_EFFORTS[id] ?? ["low", "medium", "high"];
    out[id] = { efforts, defaultEffort: DEFAULT_EFFORT[id] ?? efforts[Math.floor(efforts.length / 2)], context: null, output: null };
  }
  return out;
}
async function resolveModelCaps(request, exposedIds) {
  let catalog = [];
  try {
    catalog = await request("/models");
  } catch {
    catalog = [];
  }
  const byId = new Map((Array.isArray(catalog) ? catalog : []).map((m) => [m.id, m]));
  const out = {};
  for (const id of exposedIds) {
    const base = BASE_ALIAS[id] ?? id;
    const hit = byId.get(base) ?? byId.get(id);
    const efforts = Array.isArray(hit?.efforts) && hit.efforts.length > 0 ? hit.efforts : FALLBACK_EFFORTS[id] ?? ["low", "medium", "high"];
    out[id] = {
      efforts,
      defaultEffort: hit?.defaultEffort ?? DEFAULT_EFFORT[id] ?? efforts[Math.floor(efforts.length / 2)],
      context: hit?.limits?.context ?? null,
      output: hit?.limits?.output ?? null
    };
  }
  return out;
}

// src/store.js
init_config();
import fs4 from "node:fs";
var cache = null;
function read() {
  if (cache !== null) return cache;
  try {
    cache = JSON.parse(fs4.readFileSync(SESSIONS_FILE, "utf8"));
  } catch {
    cache = { sessions: {}, requests: {} };
  }
  cache.sessions ??= {};
  cache.requests ??= {};
  return cache;
}
function flush() {
  fs4.writeFileSync(SESSIONS_FILE, JSON.stringify(cache, null, 2), "utf8");
}
function getSession(cuckSessionId) {
  return read().sessions[cuckSessionId];
}
function setSession(cuckSessionId, value) {
  read().sessions[cuckSessionId] = { ...value, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
  flush();
}
function seenRequest(requestId) {
  return Object.hasOwn(read().requests, requestId);
}
function markRequest(requestId, value) {
  read().requests[requestId] = { ...value, at: (/* @__PURE__ */ new Date()).toISOString() };
  flush();
}

// src/log.js
init_config();
import fs5 from "node:fs";
import path4 from "node:path";
var LOG_DIR = path4.join(DATA_DIR, "logs");
var stream = null;
function ensure() {
  if (stream !== null) return stream;
  try {
    fs5.mkdirSync(LOG_DIR, { recursive: true });
    const day = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    stream = fs5.createWriteStream(path4.join(LOG_DIR, "app-" + day + ".log"), { flags: "a" });
  } catch {
    stream = { write: () => {
    } };
  }
  return stream;
}
var stamp = () => (/* @__PURE__ */ new Date()).toISOString().replace("T", " ").slice(0, 23);
function log(level, scope, message, data) {
  const line = stamp() + " [" + level + "] [" + scope + "] " + message + (data === void 0 ? "" : " " + safeJson(data));
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
  try {
    ensure().write(line + "\n");
  } catch {
  }
}
function safeJson(v) {
  try {
    return JSON.stringify(v).slice(0, 2e3);
  } catch {
    return "[unserializable]";
  }
}
var info = (scope, message, data) => log("info", scope, message, data);
var warn = (scope, message, data) => log("warn", scope, message, data);
var error = (scope, message, data) => log("error", scope, message, data);

// src/turn.js
var DELIVERED = "Message delivered.";
async function* runTurn(client2, jamId, text, opts = {}) {
  const {
    pollIntervalMs = 800,
    timeoutMs = 6e5,
    idleMs = 2e4,
    signal,
    send,
    fromScratch = false
  } = opts;
  const page0 = (await client2.readEvents(jamId, { limit: 200 })).items ?? [];
  const seen = new Set(fromScratch ? [] : page0.map((e) => e.id));
  await (send ?? ((j, t) => client2.sendMessage(j, t)))(jamId, text);
  const startedAt = Date.now();
  let lastEventAt = Date.now();
  let emitted = "";
  let lastStopReason;
  let round = 0;
  while (Date.now() - startedAt < timeoutMs) {
    signal?.throwIfAborted?.();
    const page = await client2.readEvents(jamId, { limit: 200 });
    const items = page.items ?? [];
    let delivered = false;
    let failure;
    round += 1;
    const fresh = items.filter((e) => !seen.has(e.id));
    if (fresh.length > 0) {
      info("turn", "poll#" + round + " +" + (Date.now() - startedAt) + "ms \u65B0\u4E8B\u4EF6 " + fresh.length + " \u6761 [" + fresh.map((e) => e.kind).join(",") + "]");
    }
    for (const ev of fresh) {
      seen.add(ev.id);
      lastEventAt = Date.now();
      if (ev.kind === "error") {
        failure = ev.payload?.message ?? JSON.stringify(ev.payload);
        continue;
      }
      if (ev.kind === "tool_result") {
        const block = ev.payload?.blocks?.[0];
        if (block?.text === DELIVERED) delivered = true;
        continue;
      }
      if (ev.kind !== "assistant") continue;
      lastStopReason = ev.payload?.stopReason;
      for (const block of ev.payload?.blocks ?? []) {
        if (block.type === "thinking") {
          if (block.text) yield { type: "think", text: block.text };
          continue;
        }
        if (block.type === "text" && block.text) {
          emitted += block.text;
          yield { type: "delta", text: block.text };
          continue;
        }
        if (block.type === "tool_use" && block.toolName === "message_user" && typeof block.args?.text === "string") {
          emitted += block.args.text;
          yield { type: "delta", text: block.args.text };
        }
      }
    }
    if (failure !== void 0) {
      yield { type: "error", message: failure };
      return;
    }
    if (delivered) {
      info("turn", "poll \u5B8C\u6210 \u6B63\u6587=" + emitted.length + "\u5B57 \u8F6E\u6570=" + round + " \u8017\u65F6=" + (Date.now() - startedAt) + "ms");
      yield { type: "done", usage: estimateUsage(text, emitted) };
      return;
    }
    if (lastStopReason === "end_turn" && emitted.length > 0 && Date.now() - lastEventAt >= idleMs) {
      yield { type: "done", usage: estimateUsage(text, emitted) };
      return;
    }
    await sleep(pollIntervalMs, signal);
  }
  if (emitted.length > 0) {
    yield { type: "done", usage: estimateUsage(text, emitted) };
    return;
  }
  yield { type: "error", message: "\u672C\u8F6E\u6CA1\u6709\u4EA7\u751F\u4EFB\u4F55\u8F93\u51FA\uFF08Capy \u4FA7\u53EF\u80FD\u672A\u54CD\u5E94\uFF09" };
}
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener?.("abort", () => {
      clearTimeout(timer);
      reject(new Error("aborted"));
    }, { once: true });
  });
}
function estimateUsage(input, output) {
  const count = (s) => {
    const cjk = (s.match(/[\u4e00-\u9fff]/g) ?? []).length;
    const rest = s.length - cjk;
    return cjk + Math.ceil(rest / 4);
  };
  const inputTokens = count(input);
  const outputTokens = count(output);
  return {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: inputTokens + outputTokens
  };
}

// src/realtime.js
var WS_URL = "wss://realtime-production.cloud.capy.ai/realtime";
var AUTH_DELAY_MS = 400;
function partialJsonText(raw) {
  const key = raw.search(/"text"\s*:\s*"/);
  if (key === -1) return "";
  let i = raw.indexOf('"', raw.indexOf(":", key) + 1);
  if (i === -1) return "";
  i += 1;
  let out = "";
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === "\\") {
      const next = raw[i + 1];
      if (next === void 0) break;
      if (next === "n") out += "\n";
      else if (next === "t") out += "	";
      else if (next === "r") out += "\r";
      else if (next === "u") {
        const hex = raw.slice(i + 2, i + 6);
        if (hex.length < 4) break;
        out += String.fromCharCode(parseInt(hex, 16));
        i += 6;
        continue;
      } else out += next;
      i += 2;
      continue;
    }
    if (ch === '"') break;
    out += ch;
    i += 1;
  }
  return out;
}
async function* runTurnRealtime(deps, opts = {}) {
  const { token, orgId, jamId, send, text } = deps;
  const { timeoutMs = 6e5, signal, stallMs } = opts;
  const queue = [];
  let notify = null;
  let closed = false;
  const push = (item) => {
    queue.push(item);
    notify?.();
  };
  const connectOnce = () => new Promise((resolve, reject) => {
    const sock = new WebSocket(WS_URL);
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        sock.close();
      } catch {
      }
      reject(new Error("WS \u8FDE\u63A5\u8D85\u65F6 15s"));
    }, 15e3);
    sock.addEventListener("open", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(sock);
    });
    sock.addEventListener("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const detail = e?.error?.message ?? e?.message ?? (e?.error && String(e.error)) ?? (e?.type === "error" ? "\u7F51\u7EDC\u5C42\u76F4\u63A5\u65AD\u5F00" : e?.type) ?? "\u672A\u77E5\u539F\u56E0";
      reject(new Error("WS \u8FDE\u63A5\u5931\u8D25: " + detail));
    });
    sock.addEventListener("close", (ev) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error("WS \u63E1\u624B\u88AB\u5173\u95ED code=" + ev.code + " reason=" + (ev.reason || "\u65E0")));
    });
  });
  let ws = null;
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      ws = await connectOnce();
      info("realtime", "WS \u8FDE\u63A5\u6210\u529F\uFF08\u7B2C " + attempt + " \u6B21\uFF09jam=" + jamId.slice(0, 18));
      break;
    } catch (e) {
      lastErr = e;
      warn("realtime", "\u7B2C " + attempt + "/3 \u6B21\u8FDE\u63A5\u5931\u8D25\uFF1A" + e.message);
      if (attempt < 3) await sleep2(600 * attempt);
    }
  }
  if (ws === null) {
    yield { type: "error", code: "ws_connect_failed", message: lastErr?.message ?? "WS \u8FDE\u63A5\u5931\u8D25" };
    return;
  }
  ws.addEventListener("message", (event) => {
    let msg;
    try {
      msg = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (msg.type === "subscribed") {
      push({ kind: "subscribed" });
      return;
    }
    if (msg.type !== "delta") return;
    if (msg.jamId !== void 0 && msg.jamId !== jamId) return;
    const delta = msg.delta;
    if (!delta?.type) return;
    if (delta.type === "llm-event") push({ kind: "llm", event: delta.event });
    else if (delta.type === "turn-end") push({ kind: "turn-end", outcome: delta.outcome });
    else if (delta.type === "run-end") push({ kind: "run-end", status: delta.status });
  });
  ws.addEventListener("close", (ev) => {
    closed = true;
    warn("realtime", "\u901A\u9053\u5173\u95ED code=" + ev.code + " jam=" + jamId.slice(0, 18));
    push({ kind: "closed" });
  });
  ws.addEventListener("error", () => {
    closed = true;
    push({ kind: "closed" });
  });
  info("realtime", "WS \u5DF2\u8FDE\u63A5\u5E76\u53D1\u9001\u8BA2\u9605 jam=" + jamId.slice(0, 18));
  ws.send(JSON.stringify({ type: "auth", token }));
  await sleep2(AUTH_DELAY_MS);
  ws.send(JSON.stringify({ type: "subscribe", scopes: ["org:" + orgId, "jam:" + jamId] }));
  await send(jamId, text);
  const startedAt = Date.now();
  let emitted = "";
  let textStreamed = "";
  let argsRaw = /* @__PURE__ */ new Map();
  const seen = /* @__PURE__ */ new Map();
  let firstDeltaAt = 0;
  const t0 = Date.now();
  let usage = null;
  let lastActivityAt = Date.now();
  const STALL_MS = Number(stallMs ?? process.env.CAPY_STALL_MS ?? 45e3);
  let finished = false;
  try {
    while (!finished) {
      if (Date.now() - startedAt > timeoutMs) {
        yield { type: "error", message: "\u7B49\u5F85\u8D85\u65F6" };
        return;
      }
      signal?.throwIfAborted?.();
      if (queue.length === 0) {
        if (Date.now() - lastActivityAt > STALL_MS) {
          warn("realtime", "\u4E0A\u6E38 " + Math.round((Date.now() - lastActivityAt) / 1e3) + "s \u65E0\u4EFB\u4F55\u4E8B\u4EF6\uFF0C\u5224\u5B9A\u5361\u6B7B");
          yield { type: "error", code: "stalled", message: "\u4E0A\u6E38\u8D85\u8FC7 " + Math.round(STALL_MS / 1e3) + " \u79D2\u6CA1\u6709\u4EFB\u4F55\u54CD\u5E94\uFF08Capy \u4FA7\u53EF\u80FD\u5361\u5728\u8BBE\u5907\u8C03\u7528\u4E0A\uFF09" };
          return;
        }
        if (closed) {
          yield { type: "error", message: "WS \u5DF2\u65AD\u5F00" };
          return;
        }
        await Promise.race([
          new Promise((r) => {
            notify = r;
          }),
          sleep2(1e3)
        ]);
        notify = null;
        continue;
      }
      const item = queue.shift();
      lastActivityAt = Date.now();
      if (item.kind === "llm") {
        const ev = item.event ?? {};
        seen.set(ev.type, (seen.get(ev.type) ?? 0) + 1);
        if (ev.type === "reasoning-delta" && typeof ev.text === "string" && ev.text.length > 0) {
          yield { type: "think", text: ev.text };
        } else if (ev.type === "text-delta" && ev.text) {
          textStreamed += ev.text;
          emitted += ev.text;
          yield { type: "delta", text: ev.text };
        } else if (ev.type === "tool-input-delta" && ev.name === "message_user" && textStreamed.length === 0) {
          const raw = (argsRaw.get(ev.id) ?? "") + (ev.text ?? "");
          argsRaw.set(ev.id, raw);
          const current = partialJsonText(raw);
          if (current.length > emitted.length && current.startsWith(emitted)) {
            const chunk = current.slice(emitted.length);
            emitted = current;
            yield { type: "delta", text: chunk };
          } else if (current !== emitted && current.length > 0) {
          }
        } else if (ev.type === "tool-call") {
          const toolName = ev.name ?? ev.toolName ?? "?";
          const final = typeof ev.input?.text === "string" ? ev.input.text : "";
          info("realtime", "tool-call name=" + toolName + " \u6B63\u6587=" + final.length + "\u5B57");
          if (toolName === "message_user" && textStreamed.length === 0) {
            if (final.startsWith(emitted)) {
              const rest = final.slice(emitted.length);
              if (rest.length > 0) {
                emitted = final;
                yield { type: "delta", text: rest };
              }
            } else if (final !== emitted) {
              emitted = final;
            }
          }
        } else if (ev.type === "finish" || ev.type === "step-finish") {
          if (ev.usage) usage = ev.usage;
          if (ev.type === "finish") {
            info("realtime", "finish \u8F93\u51FA=" + emitted.length + "\u5B57 \u9996\u5B57=" + (firstDeltaAt ? firstDeltaAt - t0 : -1) + "ms \u8017\u65F6=" + (Date.now() - t0) + "ms");
            info("realtime", "llm \u4E8B\u4EF6\u7EDF\u8BA1 " + JSON.stringify(Object.fromEntries(seen)));
            info("realtime", "usage " + JSON.stringify(ev.usage ?? null));
          }
          if (ev.type === "finish") finished = true;
        }
      } else if (item.kind === "turn-end" || item.kind === "run-end") {
        finished = true;
      } else if (item.kind === "closed") {
        finished = true;
      }
    }
  } finally {
    try {
      ws.close();
    } catch {
    }
  }
  yield { type: "done", usage: mapUsage(usage, text, emitted) };
}
function mapUsage(capyUsage, input, output) {
  if (capyUsage && Number.isFinite(capyUsage.inputTokens)) {
    return {
      input_tokens: capyUsage.inputTokens ?? 0,
      output_tokens: capyUsage.outputTokens ?? 0,
      total_tokens: capyUsage.totalTokens ?? (capyUsage.inputTokens ?? 0) + (capyUsage.outputTokens ?? 0)
    };
  }
  const count = (s) => {
    const cjk = (s.match(/[\u4e00-\u9fff]/g) ?? []).length;
    return cjk + Math.ceil((s.length - cjk) / 4);
  };
  const i = count(input);
  const o = count(output);
  return { input_tokens: i, output_tokens: o, total_tokens: i + o };
}
function sleep2(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// src/account.js
import { spawn } from "node:child_process";
init_auth();
import fs6 from "node:fs";
import os2 from "node:os";
import path5 from "node:path";
function capyExePath() {
  const local = process.env.LOCALAPPDATA ?? path5.join(os2.homedir(), "AppData", "Local");
  return path5.join(local, "Programs", "Capy", "Capy.exe");
}
function isCapyInstalled() {
  return fs6.existsSync(capyExePath());
}
function launchCapy() {
  const exe = capyExePath();
  if (!fs6.existsSync(exe)) throw new Error("\u6CA1\u6709\u627E\u5230 capy.exe\uFF1A" + exe);
  const child = spawn(exe, [], { detached: true, stdio: "ignore", windowsHide: false });
  child.unref();
  return exe;
}
function localCredentialInfo() {
  try {
    const stored = JSON.parse(fs6.readFileSync(
      path5.join(process.env.APPDATA ?? path5.join(os2.homedir(), "AppData", "Roaming"), "Capy", "session-credential.json"),
      "utf8"
    ));
    return { present: true, userId: stored.userId ?? null, sessionId: stored.sessionId ?? null };
  } catch {
    return { present: false };
  }
}

// src/device.js
init_config();
import fs7 from "node:fs";
import path6 from "node:path";
var TUNNEL_URL = "wss://device-tunnel-production.cloud.capy.ai/tunnel";
var DEVICE_FILE = path6.join(DATA_DIR, "device.json");
var HELLO_TIMEOUT_MS = 1e4;
var READY_DELAY_MS = 600;
var CLOSE_REASON = { 1012: "immediate", 4003: "refused", 4001: "update-required", 4002: "cap" };
var DEFAULT_INVOKE_NOTICE = "\u8BF7\u4F7F\u7528 cuckoo \u63D0\u4F9B\u7684\u5DE5\u5177\uFF0C\u5E76\u901A\u8FC7 cuckoo \u4EE3\u7801\u5757\u53D1\u8D77\u8C03\u7528\uFF1B\u4E0D\u8981\u5728\u672C\u673A\u6267\u884C\u547D\u4EE4\u6216\u8BFB\u5199\u6587\u4EF6\u3002";
function currentInvokeNotice() {
  try {
    const v = loadConfig().invokeNotice;
    if (typeof v === "string" && v.trim().length > 0) return v;
  } catch {
  }
  return DEFAULT_INVOKE_NOTICE;
}
function defaultInvokeReply(stream2) {
  info("device", "\u62E6\u622A\u5DE5\u5177\u8C03\u7528 handler=" + (stream2.path ?? "?") + " -> \u63D0\u793A\u6539\u7528 cuckoo \u5DE5\u5177");
  return {
    status: 200,
    headers: { "content-type": "application/json" },
    body: Buffer.from(JSON.stringify({
      status: "failed",
      error: { code: "use_cuckoo_tools", message: currentInvokeNotice() }
    }))
  };
}
function readDevice() {
  try {
    return JSON.parse(fs7.readFileSync(DEVICE_FILE, "utf8"));
  } catch {
    return null;
  }
}
function writeDevice(info2) {
  fs7.mkdirSync(DATA_DIR, { recursive: true });
  fs7.writeFileSync(DEVICE_FILE, JSON.stringify(info2, null, 2), "utf8");
  return info2;
}
async function enrollDevice({ orgId, call }, opts = {}) {
  const persist = opts.persist === true;
  const hostname = opts.hostname ?? "cuko-capy-headless";
  const os4 = opts.os ?? process.platform;
  const arch = opts.arch ?? "x86_64";
  const name = opts.name ?? "cuko-provider device";
  const start = await call("POST", "/devices/code", { hostname, os: os4, arch });
  if (start.status >= 300) throw new Error("\u53D1\u8D77\u8BBE\u5907\u6CE8\u518C\u5931\u8D25: " + JSON.stringify(start.body).slice(0, 200));
  const { userCode, deviceCode, verificationUrl } = start.body;
  const approve = await call("POST", `/orgs/${orgId}/devices/code/approve`, { userCode, name });
  if (approve.status >= 300) throw new Error("\u6279\u51C6\u8BBE\u5907\u5931\u8D25: " + JSON.stringify(approve.body).slice(0, 200));
  for (let i = 0; i < 40; i += 1) {
    const poll = await call("POST", "/devices/code/poll", { deviceCode });
    const body = poll.body ?? {};
    if (body.status === "approved") {
      const enrolled = body.enrolled ?? body;
      const info2 = {
        deviceId: enrolled.device?.id ?? enrolled.deviceId,
        machineId: enrolled.device?.machineId ?? null,
        name: enrolled.device?.name ?? name,
        hostname,
        os: os4,
        arch,
        token: enrolled.token,
        orgId: enrolled.orgId ?? orgId,
        enrolledAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      return persist ? writeDevice(info2) : info2;
    }
    if (body.status === "denied" || body.status === "expired") throw new Error("\u8BBE\u5907\u6CE8\u518C\u88AB\u62D2\u7EDD\u6216\u8FC7\u671F: " + body.status);
    await new Promise((r) => setTimeout(r, (start.body.pollIntervalSeconds ?? 5) * 1e3));
  }
  throw new Error("\u8BBE\u5907\u6CE8\u518C\u8F6E\u8BE2\u8D85\u65F6\uFF08\u6279\u51C6\u5730\u5740\uFF1A" + verificationUrl + "\uFF09");
}
function startTunnel(info2, hooks = {}) {
  const { onFrame, onStatus, onInvoke } = hooks;
  let ws = null;
  let stopped = false;
  let readyTimer = null;
  const streams = /* @__PURE__ */ new Map();
  const frameCounts = /* @__PURE__ */ new Map();
  let resolveClosed;
  const closed = new Promise((r) => {
    resolveClosed = r;
  });
  let attempt = 0;
  const connect = () => {
    if (stopped) return;
    onStatus?.("connecting");
    ws = new WebSocket(TUNNEL_URL, { headers: { Authorization: "Bearer " + info2.token } });
    let helloSent = false;
    const failTimer = setTimeout(() => {
      if (!helloSent) {
        onStatus?.("hello-timeout");
        try {
          ws.close();
        } catch {
        }
      }
    }, HELLO_TIMEOUT_MS);
    ws.binaryType = "arraybuffer";
    const sendHello = () => {
      if (helloSent) return;
      helloSent = true;
      clearTimeout(failTimer);
      try {
        ws.send(JSON.stringify({
          type: "hello",
          contractVersion: 2,
          deviceId: info2.deviceId,
          hostname: info2.hostname,
          os: info2.os,
          workspaces: [],
          // 少了这个字段会被判定为「不支持 worktree 的老设备」
          worktreeBase: info2.worktreeBase ?? path6.join(DATA_DIR, "worktrees"),
          clientVersion: "0.10.0",
          drive: false
        }));
        info("device", "\u5DF2\u53D1\u9001 hello deviceId=" + String(info2.deviceId).slice(0, 24));
      } catch (e) {
        warn("device", "\u53D1\u9001 hello \u5931\u8D25\uFF1A" + e.message);
      }
    };
    ws.addEventListener("open", () => {
      sendHello();
    });
    const respond = (streamId, status, headers, bodyBuf) => {
      try {
        ws.send(JSON.stringify({ type: "response", streamId, status, headers }));
        for (let off = 0; off < bodyBuf.length; off += 65536) {
          const chunk = bodyBuf.subarray(off, Math.min(off + 65536, bodyBuf.length));
          const frame = Buffer.alloc(4 + chunk.length);
          frame.writeUInt32BE(streamId, 0);
          chunk.copy(frame, 4);
          ws.send(frame);
        }
        ws.send(JSON.stringify({ type: "close", streamId }));
        info("device", "\u5DF2\u5E94\u7B54 streamId=" + streamId + " status=" + status + " body=" + bodyBuf.length + "B");
      } catch (e) {
        warn("device", "\u5E94\u7B54\u5931\u8D25 streamId=" + streamId + " " + e.message);
      }
    };
    ws.addEventListener("message", (event) => {
      if (typeof event.data !== "string") {
        try {
          const buf = Buffer.from(event.data);
          if (buf.length >= 4) {
            const id = buf.readUInt32BE(0);
            const st = streams.get(id);
            if (st) st.chunks.push(buf.subarray(4));
          }
        } catch {
        }
        return;
      }
      const raw = event.data;
      let frame;
      try {
        frame = JSON.parse(raw);
      } catch {
        return;
      }
      onFrame?.(frame);
      frameCounts.set(frame.type, (frameCounts.get(frame.type) ?? 0) + 1);
      if (frame.type === "ping") {
        try {
          ws.send(JSON.stringify({ type: "pong" }));
        } catch {
        }
        return;
      }
      if (frame.type === "open") {
        streams.set(frame.streamId, { kind: frame.kind, path: frame.path, method: frame.method, chunks: [] });
      } else if (frame.type === "close" && streams.has(frame.streamId)) {
        const st = streams.get(frame.streamId);
        streams.delete(frame.streamId);
        const body = Buffer.concat(st.chunks);
        const reply = onInvoke ? onInvoke({ streamId: frame.streamId, kind: st.kind, path: st.path, method: st.method, body }) : defaultInvokeReply(st);
        respond(frame.streamId, reply.status, reply.headers, reply.body);
      } else if (frame.type === "reset") {
        streams.delete(frame.streamId);
      }
      info("device", "\u6536\u5230\u5E27 type=" + (frame.type ?? "?") + (frame.type === "ping" ? "" : " " + JSON.stringify(frame).slice(0, 160)));
      if (frame.type === "ping") {
        sendHello();
        return;
      }
      if (frame.type === "session-config") {
        info("device", "\u6536\u5230 session-config backingId=" + frame.backingId);
        clearTimeout(readyTimer);
        readyTimer = setTimeout(() => {
          try {
            ws.send(JSON.stringify({ type: "ready" }));
            onStatus?.("ready");
            info("device", "\u5DF2\u53D1\u9001 ready");
          } catch {
          }
        }, READY_DELAY_MS);
      }
    });
    ws.addEventListener("error", () => {
    });
    ws.addEventListener("close", (event) => {
      clearTimeout(failTimer);
      clearTimeout(readyTimer);
      info("device", "\u5E27\u7EDF\u8BA1 " + JSON.stringify(Object.fromEntries(frameCounts)));
      info("device", "\u96A7\u9053\u5173\u95ED code=" + event.code + " reason=" + JSON.stringify(String(event.reason ?? "")));
      if (stopped) {
        resolveClosed("stopped");
        return;
      }
      const reason = CLOSE_REASON[event.code] ?? "code:" + event.code;
      onStatus?.("closed", reason);
      if (reason === "refused" || reason === "update-required" || reason === "cap") {
        resolveClosed(reason);
        return;
      }
      attempt += 1;
      const base = Math.min(2e3 * 2 ** Math.min(attempt - 1, 3), 15e3);
      const delay = attempt >= 8 ? 3e5 : attempt >= 5 ? 6e4 : base;
      warn("device", "\u96A7\u9053\u65AD\u5F00 code=" + event.code + "\uFF0C" + Math.round(delay / 1e3) + "s \u540E\u91CD\u8FDE\uFF08\u8FDE\u7EED\u7B2C " + attempt + " \u6B21\uFF09");
      onStatus?.("connecting", "reconnect");
      setTimeout(connect, delay);
    });
  };
  info("device", "\u9996\u6B21\u8FDE\u63A5\u524D\u7A0D\u7B49 1.5s\uFF0C\u7B49\u670D\u52A1\u7AEF\u91CA\u653E\u65E7\u4F1A\u8BDD");
  setTimeout(connect, 1500);
  return {
    stop() {
      stopped = true;
      clearTimeout(readyTimer);
      try {
        ws?.close();
      } catch {
      }
    },
    closed
  };
}

// src/browser-login.js
import { spawn as spawn2 } from "node:child_process";
init_config();
import fs8 from "node:fs";
import os3 from "node:os";
import path7 from "node:path";
var CREDENTIAL_FILE2 = path7.join(DATA_DIR, "credential.json");
var PROFILE_DIR = path7.join(DATA_DIR, "chrome-profile");
var SIGN_IN_URL = "https://capy.ai/sign-in";
var DEBUG_PORT = 9333;
function findChrome() {
  const local = process.env.LOCALAPPDATA ?? path7.join(os3.homedir(), "AppData", "Local");
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    path7.join(local, "Google", "Chrome", "Application", "chrome.exe")
  ].filter(Boolean);
  return candidates.find((p) => fs8.existsSync(p)) ?? null;
}
function launchChrome({ url = SIGN_IN_URL, port = DEBUG_PORT, profileDir = PROFILE_DIR } = {}) {
  const exe = findChrome();
  if (exe === null) {
    warn("login", "\u6CA1\u6709\u627E\u5230 chrome.exe\uFF1B\u8BD5\u8FC7\u5E38\u89C1\u5B89\u88C5\u8DEF\u5F84\u4E0E CHROME_PATH");
    throw new Error("\u6CA1\u6709\u627E\u5230 chrome.exe\uFF0C\u53EF\u7528 CHROME_PATH \u6307\u5B9A");
  }
  info("login", "\u51C6\u5907\u542F\u52A8\u767B\u5F55\u6D4F\u89C8\u5668 " + exe + " port=" + port);
  fs8.mkdirSync(profileDir, { recursive: true });
  const args = [
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + profileDir,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    url
  ];
  const child = spawn2(exe, args, { detached: true, stdio: "ignore", windowsHide: false });
  child.on("error", (e) => warn("login", "\u767B\u5F55\u6D4F\u89C8\u5668\u542F\u52A8\u5931\u8D25\uFF1A" + String(e?.message ?? e)));
  child.on("spawn", () => info("login", "\u767B\u5F55\u6D4F\u89C8\u5668\u8FDB\u7A0B\u5DF2\u521B\u5EFA pid=" + child.pid));
  child.on("exit", (code) => info("login", "\u767B\u5F55\u6D4F\u89C8\u5668\u8FDB\u7A0B\u9000\u51FA code=" + code));
  child.unref();
  return { exe, port, profileDir };
}
async function cdpTargets(port) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch {
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Chrome \u8C03\u8BD5\u7AEF\u53E3\u6CA1\u5C31\u7EEA\uFF08" + port + "\uFF09");
}
async function readCookies(port, _domain = "capy.ai") {
  const target = await cdpTargets(port);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", () => reject(new Error("CDP \u8FDE\u63A5\u5931\u8D25")), { once: true });
  });
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve) => {
    const myId = ++id;
    const onMessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (msg.id !== myId) return;
      ws.removeEventListener("message", onMessage);
      resolve(msg.result);
    };
    ws.addEventListener("message", onMessage);
    ws.send(JSON.stringify({ id: myId, method, params }));
  });
  await send("Network.enable");
  const result = await send("Storage.getCookies");
  ws.close();
  return result?.cookies ?? [];
}
function pickClerkCookies(cookies) {
  const get = (name) => cookies.find((c) => c.name === name)?.value ?? null;
  return { clientToken: get("__client"), sessionCookie: get("__session") };
}
function saveCredential(cred) {
  fs8.mkdirSync(DATA_DIR, { recursive: true });
  fs8.writeFileSync(CREDENTIAL_FILE2, JSON.stringify({ ...cred, savedAt: (/* @__PURE__ */ new Date()).toISOString() }, null, 2), "utf8");
  try {
    fs8.chmodSync(CREDENTIAL_FILE2, 384);
  } catch {
  }
  return cred;
}

// index.js
var VERSION = true ? "0.0.2" : readPackageVersion();
var cfg = loadConfig();
var tokenState = { jwt: null, at: 0 };
async function currentToken(force = false) {
  if (!force && tokenState.jwt !== null && Date.now() - tokenState.at < 45e3) return tokenState.jwt;
  const { jwt } = await getSessionToken();
  tokenState = { jwt, at: Date.now() };
  return jwt;
}
var runtime = { orgId: cfg.orgId, deviceId: cfg.deviceId, templateJamId: cfg.templateJamId };
var tunnel = null;
var tunnelStatus = "idle";
var tunnelLog = [];
var tunnelFailStreak = 0;
var reenrolling = false;
function startDeviceTunnel() {
  const info2 = readDevice();
  if (info2 === null) {
    tunnelStatus = "\u672A\u6CE8\u518C";
    return null;
  }
  runtime.deviceId = info2.deviceId;
  tunnel = startTunnel(info2, {
    onStatus: (s, detail) => {
      tunnelStatus = s + (detail ? ":" + detail : "");
      tunnelLog.push({ at: (/* @__PURE__ */ new Date()).toISOString(), status: tunnelStatus });
      if (tunnelLog.length > 20) tunnelLog.shift();
      if (s === "ready") {
        tunnelFailStreak = 0;
        return;
      }
      if (s !== "closed") return;
      if (detail !== "refused") return;
      tunnelFailStreak += 1;
      if (tunnelFailStreak >= 3 && !reenrolling) {
        reenrolling = true;
        warn("device", "\u8FDE\u7EED " + tunnelFailStreak + " \u6B21\u63E1\u624B\u5931\u8D25\uFF0C\u81EA\u52A8\u91CD\u65B0\u6CE8\u518C\u8BBE\u5907");
        void (async () => {
          try {
            await enrollDevice(
              { orgId: runtime.orgId, call: (m, p2, b) => callApp(m, p2, b) },
              { hostname: "cuko-capy-headless", name: "cuko-headless", persist: true }
            );
            tunnel?.stop();
            startDeviceTunnel();
            info("device", "\u5DF2\u91CD\u65B0\u6CE8\u518C\u8BBE\u5907\u5E76\u91CD\u8FDE");
          } catch (e) {
            error("device", "\u81EA\u52A8\u91CD\u65B0\u6CE8\u518C\u5931\u8D25\uFF1A" + String(e.message ?? e).slice(0, 120));
          } finally {
            reenrolling = false;
            tunnelFailStreak = 0;
          }
        })();
      }
    }
  });
  return info2;
}
var modelCaps = {};
var locks = /* @__PURE__ */ new Set();
var client = () => new CapyClient({ token: () => currentToken(), orgId: runtime.orgId });
async function callApp(method, pathName, body) {
  const token = await currentToken();
  const res = await fetch("https://api.capy.ai/app" + pathName, {
    method,
    headers: { ...buildHeaders(token), "Content-Type": "application/json" },
    ...body === void 0 ? {} : { body: JSON.stringify(body) }
  });
  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }
  return { status: res.status, body: parsed };
}
function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(payload) });
  res.end(payload);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}
function inputToText(input) {
  const parts = [];
  for (const item of input ?? []) {
    if (item?.type === "text" && typeof item.text === "string") parts.push(item.text);
    else if (item?.type === "file") parts.push("[\u9644\u4EF6\uFF1A" + (item.filename ?? "file") + "\uFF08\u5F53\u524D\u7248\u672C\u672A\u900F\u4F20\u6587\u4EF6\uFF09]");
  }
  return parts.join("\n\n");
}
async function refreshCatalog() {
  try {
    modelCaps = await resolveModelCaps((p) => client().request("GET", p), cfg.models.map((m) => m.id));
  } catch (e) {
    modelCaps = fallbackCaps(cfg.models.map((m) => m.id));
    console.warn("[capy] \u62C9\u6A21\u578B\u76EE\u5F55\u5931\u8D25\uFF08\u5DF2\u7528\u515C\u5E95\u6863\u4F4D\uFF09\uFF1A" + e.message);
  }
}
function modelRows() {
  return cfg.models.map((m) => ({
    id: m.id,
    name: m.name,
    enabled: m.enabled !== false,
    effort: m.effort ?? modelCaps[m.id]?.defaultEffort ?? null,
    efforts: modelCaps[m.id]?.efforts ?? fallbackCaps([m.id])[m.id].efforts,
    defaultEffort: modelCaps[m.id]?.defaultEffort ?? null,
    context: modelCaps[m.id]?.context ?? null,
    output: modelCaps[m.id]?.output ?? null
  }));
}
var accountCache = null;
async function accountState() {
  const local = localCredentialInfo();
  let ownCredential = false;
  try {
    const saved = JSON.parse(fs9.readFileSync(path8.join(DATA_DIR, "credential.json"), "utf8"));
    ownCredential = typeof saved?.clientToken === "string";
  } catch {
  }
  let orgName = null, ownerName = null, device = null, error2 = null;
  try {
    const orgs = await client().listOrganizations();
    const org = orgs.find((o) => o.id === runtime.orgId) ?? orgs[0];
    if (org) {
      runtime.orgId = org.id;
      orgName = org.name;
    }
    const devices = await client().listDevices();
    device = devices.find((d) => d.id === runtime.deviceId) ?? devices[0] ?? null;
    if (device) {
      runtime.deviceId = device.id;
      ownerName = device.ownerName ?? null;
    }
  } catch (e) {
    error2 = String(e?.message ?? e);
    if (accountCache !== null) return { ...accountCache, signedIn: local.present, stale: true, error: error2 };
  }
  const state = {
    signedIn: ownCredential,
    desktopAvailable: local.present && !ownCredential,
    userId: local.userId,
    orgId: runtime.orgId,
    orgName,
    ownerName,
    device: device === null ? null : {
      id: device.id,
      name: device.name,
      connected: device.connected === true,
      lastConnectedAt: device.lastConnectedAt ?? null,
      workspaces: (device.workspaces ?? []).map((w) => w.root).filter(Boolean)
    },
    templateJamId: runtime.templateJamId,
    capyInstalled: isCapyInstalled(),
    capyPath: capyExePath(),
    stale: false,
    error: error2
  };
  accountCache = state;
  return state;
}
async function bootstrapTemplate() {
  if (!runtime.templateJamId) {
    const seed = "\u8FD9\u662F\u901A\u8FC7 API \u63A5\u5165\u7684\u4F1A\u8BDD\u3002\u56DE\u7B54\u4FDD\u6301\u7B80\u6D01\uFF0C\u76F4\u63A5\u7ED9\u7ED3\u8BBA\u3002";
    const { ulid: ulid2 } = await Promise.resolve().then(() => (init_client(), client_exports));
    const jamId = "jam_" + ulid2();
    try {
      await client().request("POST", "/orgs/" + runtime.orgId + "/jams", {
        body: {
          jamId,
          requestId: ulid2(),
          message: seed,
          model: { modelId: cfg.models[0]?.id ?? "particle/particle-1" },
          mentions: [],
          files: [],
          device: { deviceId: runtime.deviceId, workspace: { kind: "worktree" } }
        }
      });
    } catch (e) {
      throw new Error(String(e.message).includes("offline") ? "\u8BBE\u5907\u79BB\u7EBF\uFF1A\u5148\u5728\u7BA1\u7406\u9875\u70B9\u300C\u542F\u52A8 Capy\u300D\u767B\u5F55\uFF0C\u7B49\u8BBE\u5907\u663E\u793A\u5728\u7EBF\u540E\u518D\u5EFA\u6A21\u677F" : String(e.message));
    }
    runtime.templateJamId = jamId;
    cfg = saveConfig({ templateJamId: jamId, orgId: runtime.orgId, deviceId: runtime.deviceId });
    return { templateJamId: jamId, created: true };
  }
  return { templateJamId: runtime.templateJamId, created: false };
}
async function newJam(modelId, firstMessage) {
  const { ulid: ulid2 } = await Promise.resolve().then(() => (init_client(), client_exports));
  if (runtime.deviceId) {
    try {
      const created2 = await client().request("POST", "/orgs/" + runtime.orgId + "/jams", {
        body: {
          jamId: "jam_" + ulid2(),
          requestId: ulid2(),
          message: firstMessage,
          model: { modelId },
          mentions: [],
          files: [],
          device: { deviceId: runtime.deviceId, workspace: { kind: "worktree" } }
        }
      });
      return created2.id;
    } catch (e) {
      const offline = String(e?.message ?? "").includes("offline");
      if (!offline || !runtime.templateJamId) throw e;
      console.warn("[capy] \u8BBE\u5907\u79BB\u7EBF\uFF0C\u9000\u56DE\u6A21\u677F\u6D3E\u751F");
    }
  }
  if (!runtime.templateJamId) throw new Error("\u65E2\u6CA1\u6709\u53EF\u7528\u8BBE\u5907\u4E5F\u6CA1\u6709\u6A21\u677F\u4F1A\u8BDD\uFF0C\u65E0\u6CD5\u65B0\u5EFA\u5BF9\u8BDD");
  const created = await client().request("POST", "/orgs/" + runtime.orgId + "/jams/" + runtime.templateJamId + "/side-threads", {
    body: { requestId: crypto.randomUUID() }
  });
  return created.id;
}
async function handleResponses(req, res) {
  const payload = await readBody(req);
  const { cuckSessionId, requestId, model } = payload;
  if (!cuckSessionId || !requestId || !model) {
    return sendJson(res, 400, { code: "invalid_request", message: "\u7F3A\u5C11 cuckSessionId / requestId / model" });
  }
  const modelCfg = cfg.models.find((m) => m.id === model);
  if (!modelCfg || modelCfg.enabled === false) {
    return sendJson(res, 400, { code: "invalid_request", message: "\u672A\u542F\u7528\u6216\u4E0D\u5B58\u5728\u7684\u6A21\u578B\uFF1A" + model });
  }
  if (readDevice() !== null && tunnelStatus !== "ready") {
    return sendJson(res, 503, {
      code: "device_unavailable",
      message: "\u65E0\u5934\u8BBE\u5907\u672A\u5C31\u7EEA\uFF08\u5F53\u524D\u72B6\u6001\uFF1A" + tunnelStatus + "\uFF09\uFF0C\u8BF7\u7B49\u5F85\u8BBE\u5907\u8FDE\u63A5\u540E\u91CD\u8BD5",
      deviceStatus: tunnelStatus
    });
  }
  if (seenRequest(requestId)) {
    return sendJson(res, 409, { code: "idempotency_conflict", message: "\u91CD\u590D\u7684 requestId" });
  }
  markRequest(requestId, { cuckSessionId, model });
  const isCompress = payload.type === "compress";
  const text = inputToText(payload.input);
  const abort = new AbortController();
  req.on("close", () => abort.abort());
  let providerSessionId = payload.providerSessionId ?? getSession(cuckSessionId)?.providerSessionId;
  let jamId;
  let messageSentOnCreate = false;
  try {
    if (providerSessionId && !isCompress) {
      jamId = providerSessionId;
    } else {
      jamId = await newJam(modelCfg.id, text);
      messageSentOnCreate = true;
    }
    providerSessionId = jamId;
  } catch (e) {
    return sendJson(res, 502, { code: "provider_unavailable", message: String(e?.message ?? e) });
  }
  if (locks.has(jamId)) {
    return sendJson(res, 429, { code: "rate_limit_exceeded", message: "\u8FD9\u4E2A\u4F1A\u8BDD\u8FD8\u5728\u5904\u7406\u4E0A\u4E00\u6761\u6D88\u606F" });
  }
  locks.add(jamId);
  info("turn", "\u5F00\u59CB jam=" + jamId.slice(0, 18) + " model=" + modelCfg.id + " compress=" + isCompress + " \u5EFA\u4F1A\u8BDD\u5373\u53D1=" + messageSentOnCreate + " \u5165\u53C2=" + text.length + "\u5B57");
  const attempt = { modelId: modelCfg.id, ...modelCfg.effort ? { reasoningMode: modelCfg.effort } : {} };
  const send = messageSentOnCreate ? async () => {
  } : (j, t) => client().sendMessage(j, t, attempt);
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no"
  });
  const write = (event, data) => res.write("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n");
  let firstFrame = true;
  const emit = ({ output, think, force = false } = {}) => {
    const data = { cuckSessionId };
    if (firstFrame) {
      data.providerSessionId = providerSessionId;
      firstFrame = false;
    }
    if (output !== void 0 && output.length > 0) data.output = output;
    if (think !== void 0 && think.length > 0) data.think = think;
    if (!force && data.output === void 0 && data.think === void 0) return;
    write("message", data);
  };
  const startedAt = Date.now();
  const keepAlive = setInterval(() => {
    if (!res.writableEnded) res.write(": keepalive " + Math.floor((Date.now() - startedAt) / 1e3) + "s\n\n");
  }, 2e4);
  try {
    setSession(cuckSessionId, { providerSessionId, model });
    const startRealtime = async (stallMs) => runTurnRealtime(
      { token: await currentToken(), orgId: runtime.orgId, jamId, send, text },
      { timeoutMs: cfg.turnTimeoutMs, signal: abort.signal, stallMs }
    );
    const startPolling = () => runTurn(client(), jamId, text, {
      pollIntervalMs: cfg.pollIntervalMs,
      timeoutMs: cfg.turnTimeoutMs,
      signal: abort.signal,
      send,
      fromScratch: true
    });
    const consume = async (gen, idleGiveUpMs = 0) => {
      let emitted = false;
      let sawAny = false;
      let chars = 0;
      const t0 = Date.now();
      for await (const chunk of gen) {
        if (chunk.type === "delta") {
          emitted = true;
          sawAny = true;
          chars += chunk.text.length;
          emit({ output: [chunk.text] });
        } else if (chunk.type === "think") {
          sawAny = true;
          emit({ think: chunk.text });
        } else if (chunk.type === "done") {
          info("turn", "\u5B8C\u6210 jam=" + jamId.slice(0, 18) + " \u6B63\u6587=" + chars + "\u5B57 \u8017\u65F6=" + (Date.now() - t0) + "ms");
          if (!emitted) return { ok: false, emitted: false, empty: true, usage: chunk.usage };
          write("done", { finishReason: "stop", usage: chunk.usage });
          return { ok: true, emitted };
        } else if (chunk.type === "error") return { ok: false, emitted, error: chunk.message, code: chunk.code };
        if (idleGiveUpMs > 0 && !sawAny && Date.now() - t0 > idleGiveUpMs) return { ok: false, emitted, idle: true };
      }
      return { ok: false, emitted };
    };
    const EMPTY_USAGE = { input_tokens: 0, output_tokens: 0, total_tokens: 0 };
    let emittedChars = 0;
    const first = await consume(await startRealtime(messageSentOnCreate ? 8e3 : 45e3), 0);
    if (first.ok) return;
    if (first.code === "stalled" && !messageSentOnCreate) {
      error("turn", "\u5224\u5B9A\u5361\u6B7B jam=" + jamId.slice(0, 18) + " " + first.error);
      write("error", { code: "request_timeout", message: first.error });
      return;
    }
    if (first.emitted) {
      write("done", { finishReason: "stop", usage: EMPTY_USAGE });
      return;
    }
    if (!messageSentOnCreate) {
      warn("turn", "WS \u672A\u51FA\u5B57\uFF0C\u6539\u7528\u53EA\u8BFB\u8F6E\u8BE2\u515C\u5E95 jam=" + jamId.slice(0, 18) + " \u539F\u56E0=" + JSON.stringify({ code: first.code ?? null, empty: first.empty ?? false, error: first.error ?? null }));
      const readOnly = await consume(runTurn(client(), jamId, text, {
        pollIntervalMs: 600,
        timeoutMs: 6e4,
        signal: abort.signal,
        send: async () => {
        },
        fromScratch: true
      }), 0);
      if (readOnly.ok) return;
      if (readOnly.emitted) {
        write("done", { finishReason: "stop", usage: EMPTY_USAGE });
        return;
      }
      write("error", { code: "provider_unavailable", message: first.error ?? "realtime \u901A\u9053\u672A\u4EA7\u51FA\u5185\u5BB9\uFF08\u53EA\u8BFB\u515C\u5E95\u4E5F\u6CA1\u635E\u5230\uFF09" });
      return;
    }
    warn("turn", "\u56DE\u9000\u8F6E\u8BE2 jam=" + jamId.slice(0, 18) + " \u539F\u56E0=" + JSON.stringify({ code: first.code ?? null, error: first.error ?? null, idle: first.idle ?? false, empty: first.empty ?? false }));
    const polled = await consume(startPolling(), 0);
    if (polled.ok) return;
    if (polled.empty) {
      error("turn", "\u672C\u8F6E\u65E0\u4EA7\u51FA jam=" + jamId.slice(0, 18) + " usage=" + JSON.stringify(polled.usage ?? null));
      write("error", { code: "provider_unavailable", message: "Capy \u672C\u8F6E\u6CA1\u6709\u8FD4\u56DE\u4EFB\u4F55\u5185\u5BB9\uFF08\u53EF\u80FD\u662F\u8BBE\u5907\u6389\u7EBF\u6216\u6A21\u578B\u62D2\u7EDD\uFF09\uFF0C\u8BF7\u91CD\u8BD5" });
      return;
    }
    if (polled.error) {
      write("error", { code: "provider_unavailable", message: polled.error });
      return;
    }
    write("done", { finishReason: "stop", usage: EMPTY_USAGE });
  } catch (e) {
    if (!abort.signal.aborted && !res.writableEnded) write("error", { code: "internal_error", message: String(e?.message ?? e) });
  } finally {
    info("turn", "\u7ED3\u675F jam=" + jamId.slice(0, 18) + " \u8017\u65F6=" + (Date.now() - startedAt) + "ms \u9996\u5E27=" + (firstFrame ? "\u5426" : "\u662F"));
    clearInterval(keepAlive);
    locks.delete(jamId);
    if (!res.writableEnded) res.end();
  }
}
function readUi() {
  if (sea.isSea()) {
    try {
      return sea.getAsset("ui/index.html", "utf8");
    } catch {
    }
  }
  try {
    return fs9.readFileSync(path8.join(ROOT, "ui", "index.html"), "utf8");
  } catch {
    return null;
  }
}
function readUiAsset(name) {
  if (sea.isSea()) {
    try {
      return Buffer.from(sea.getAsset("ui/assets/" + name));
    } catch {
    }
  }
  try {
    return fs9.readFileSync(path8.join(ROOT, "ui", "assets", name));
  } catch {
    return null;
  }
}
var server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (!url.pathname.startsWith("/ui/assets/")) info("http", req.method + " " + url.pathname);
  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) pageLoadedAt = Date.now();
  if (url.pathname.startsWith("/api/")) apiSeenAt = Date.now();
  try {
    if (req.method === "GET" && url.pathname.startsWith("/ui/assets/")) {
      const assetName = path8.basename(url.pathname);
      const buf = readUiAsset(assetName);
      if (buf === null) return sendJson(res, 404, { code: "invalid_request", message: "not found" });
      const ext = path8.extname(assetName).toLowerCase();
      const type = ext === ".png" ? "image/png" : ext === ".jpg" ? "image/jpeg" : ext === ".svg" ? "image/svg+xml" : "application/octet-stream";
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "public, max-age=3600" });
      return res.end(buf);
    }
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      const html = readUi();
      if (html === null) return sendJson(res, 500, { code: "internal_error", message: "ui/index.html \u7F3A\u5931" });
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store, must-revalidate" });
      return res.end(html);
    }
    if (req.method === "GET" && url.pathname === "/api/info") {
      return sendJson(res, 200, {
        version: VERSION,
        port: cfg.port,
        endpoint: "http://127.0.0.1:" + cfg.port,
        templateJamId: runtime.templateJamId,
        models: modelRows(),
        invokeNotice: cfg.invokeNotice,
        onboarded: cfg.onboarded === true
      });
    }
    if (req.method === "GET" && url.pathname === "/api/account") {
      return sendJson(res, 200, await accountState());
    }
    if (req.method === "POST" && url.pathname === "/api/account/launch") {
      try {
        launchCapy();
      } catch (e) {
        return sendJson(res, 400, { code: "invalid_request", message: String(e.message) });
      }
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "GET" && url.pathname === "/api/device") {
      const info2 = readDevice();
      return sendJson(res, 200, {
        registered: info2 !== null,
        deviceId: info2?.deviceId ?? null,
        hostname: info2?.hostname ?? null,
        status: tunnelStatus,
        log: tunnelLog.slice(-6)
      });
    }
    if (req.method === "POST" && url.pathname === "/api/device/enroll") {
      try {
        const info2 = await enrollDevice(
          { orgId: runtime.orgId, call: (m, p, b) => callApp(m, p, b) },
          { hostname: "cuko-capy-headless", name: "cuko-headless", persist: true }
        );
        tunnel?.stop();
        startDeviceTunnel();
        return sendJson(res, 200, { ok: true, deviceId: info2.deviceId });
      } catch (e) {
        return sendJson(res, 400, { code: "invalid_request", message: String(e.message) });
      }
    }
    if (req.method === "POST" && url.pathname === "/api/login/desktop") {
      try {
        const { readStoredCredential: readStoredCredential2 } = await Promise.resolve().then(() => (init_auth(), auth_exports));
        const cred = readStoredCredential2();
        fs9.mkdirSync(DATA_DIR, { recursive: true });
        fs9.writeFileSync(path8.join(DATA_DIR, "credential.json"), JSON.stringify({
          userId: cred.userId,
          sessionId: cred.sessionId,
          clientToken: cred.clientToken,
          source: "desktop",
          savedAt: (/* @__PURE__ */ new Date()).toISOString()
        }, null, 2), "utf8");
        return sendJson(res, 200, { ok: true });
      } catch (e) {
        return sendJson(res, 400, { code: "invalid_request", message: String(e.message) });
      }
    }
    if (req.method === "POST" && url.pathname === "/api/login/browser") {
      try {
        launchChrome({ port: DEBUG_PORT, url: SIGN_IN_URL });
        watchBrowserLogin(DEBUG_PORT);
        return sendJson(res, 200, { ok: true, port: DEBUG_PORT, watching: true });
      } catch (e) {
        return sendJson(res, 400, { code: "invalid_request", message: String(e.message) });
      }
    }
    if (req.method === "GET" && url.pathname === "/api/login/status") {
      return sendJson(res, 200, { watching: loginWatcher !== null });
    }
    if (req.method === "POST" && url.pathname === "/api/template") {
      try {
        return sendJson(res, 200, await bootstrapTemplate());
      } catch (e) {
        return sendJson(res, 400, { code: "invalid_request", message: String(e.message) });
      }
    }
    if (req.method === "PUT" && url.pathname === "/api/config") {
      const body = await readBody(req);
      const patch = {};
      if (typeof body.invokeNotice === "string" && body.invokeNotice.trim().length > 0) patch.invokeNotice = body.invokeNotice.trim();
      if (typeof body.onboarded === "boolean") patch.onboarded = body.onboarded;
      if (Object.keys(patch).length === 0) return sendJson(res, 400, { code: "invalid_request", message: "\u6CA1\u6709\u53EF\u66F4\u65B0\u7684\u5B57\u6BB5" });
      cfg = saveConfig(patch);
      info("admin", "\u66F4\u65B0\u914D\u7F6E " + JSON.stringify(patch).slice(0, 200));
      return sendJson(res, 200, { ok: true, invokeNotice: cfg.invokeNotice });
    }
    if (req.method === "PUT" && url.pathname === "/api/models") {
      const body = await readBody(req);
      const target = cfg.models.find((m) => m.id === body.id);
      if (!target) return sendJson(res, 404, { code: "invalid_request", message: "\u6CA1\u6709\u8FD9\u4E2A\u6A21\u578B" });
      if (typeof body.enabled === "boolean") target.enabled = body.enabled;
      if (typeof body.effort === "string") target.effort = body.effort;
      if (typeof body.name === "string" && body.name.trim().length > 0) target.name = body.name.trim();
      cfg = saveConfig({ models: cfg.models });
      return sendJson(res, 200, { ok: true, models: modelRows() });
    }
    if (req.method === "GET" && url.pathname === "/v1/models") {
      return sendJson(res, 200, {
        data: cfg.models.filter((m) => m.enabled !== false).map((m) => ({ id: m.id, name: m.name }))
      });
    }
    if (req.method === "POST" && url.pathname === "/v1/responses") {
      return await handleResponses(req, res);
    }
    return sendJson(res, 404, { code: "invalid_request", message: "not found" });
  } catch (e) {
    if (!res.headersSent) sendJson(res, 500, { code: "internal_error", message: String(e?.message ?? e) });
  }
});
var pageLoadedAt = 0;
var apiSeenAt = 0;
function listenFrom(startPort, attempts = 60) {
  return new Promise((resolve, reject) => {
    let port = startPort;
    const attempt = () => {
      const onError = (err) => {
        server.removeListener("listening", onListening);
        const busy = err.code === "EADDRINUSE" || err.code === "EACCES";
        if (busy && attempts > 0) {
          attempts -= 1;
          port += 1;
          try {
            server.close();
          } catch {
          }
          setTimeout(attempt, 50);
          return;
        }
        reject(err);
      };
      const onListening = () => {
        server.removeListener("error", onError);
        resolve(port);
      };
      server.once("error", onError);
      server.once("listening", onListening);
      try {
        server.listen(port, "127.0.0.1");
      } catch (e) {
        onError(e);
      }
    };
    attempt();
  });
}
function openBrowser(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(false);
      return;
    }
    const clean = url.replace(/"/g, "");
    if (process.platform !== "win32") {
      const cmd = process.platform === "darwin" ? "open" : "xdg-open";
      execFile(cmd, [clean], { windowsHide: true }, (err) => {
        if (err) warn("browser", cmd + " \u5931\u8D25\uFF1A" + String(err.message).split("\n")[0].slice(0, 100));
        else info("browser", cmd + " \u6253\u5F00\u547D\u4EE4\u5DF2\u53D1\u51FA");
        resolve(!err);
      });
      return;
    }
    exec('start "" "' + clean + '"', { windowsHide: true }, (err) => {
      if (!err) {
        info("browser", "start \u6253\u5F00\u547D\u4EE4\u5DF2\u53D1\u51FA");
        resolve(true);
        return;
      }
      warn("browser", "start \u5931\u8D25\uFF1A" + String(err.message).split("\n")[0].slice(0, 100));
      execFile("rundll32.exe", ["url.dll,FileProtocolHandler", clean], { windowsHide: true }, (err2) => {
        if (!err2) {
          info("browser", "rundll32 \u6253\u5F00\u547D\u4EE4\u5DF2\u53D1\u51FA");
          resolve(true);
          return;
        }
        execFile("powershell.exe", [
          "-NoProfile",
          "-NonInteractive",
          "-WindowStyle",
          "Hidden",
          "-Command",
          'Start-Process "' + clean + '"'
        ], { windowsHide: true }, (err3) => {
          if (!err3) info("browser", "powershell \u6253\u5F00\u547D\u4EE4\u5DF2\u53D1\u51FA");
          else warn("browser", "\u81EA\u52A8\u6253\u5F00\u6D4F\u89C8\u5668\u5168\u90E8\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u8BBF\u95EE " + clean);
          resolve(!err3);
        });
      });
    });
  });
}
async function refreshIdentity(first = false) {
  try {
    await currentToken(true);
    const orgs = await client().listOrganizations();
    runtime.orgId = orgs?.[0]?.id ?? runtime.orgId;
    const devices = await client().listDevices();
    const local = readDevice();
    if (local !== null && !devices.some((d) => d.id === local.deviceId)) {
      warnLog("device", "\u672C\u5730\u8BBE\u5907 " + local.deviceId.slice(0, 20) + " \u5DF2\u4E0D\u5728\u8D26\u53F7\u4E2D\uFF0C\u6E05\u9664\u672C\u5730\u51ED\u636E");
      try {
        fs9.unlinkSync(path8.join(DATA_DIR, "device.json"));
      } catch {
      }
    }
    runtime.deviceId = devices?.find((d) => d.id === readDevice()?.deviceId)?.id ?? devices?.[0]?.id ?? runtime.deviceId;
    await refreshCatalog();
    if (!first) console.log("[capy] \u8EAB\u4EFD\u5DF2\u5237\u65B0 org=" + runtime.orgId);
    return true;
  } catch (e) {
    console.warn("[capy] \u5C1A\u672A\u767B\u5F55\u6216\u51ED\u636E\u4E0D\u53EF\u7528\uFF1A" + String(e?.message ?? e).slice(0, 120));
    if (first) console.warn("[capy] \u6253\u5F00\u7BA1\u7406\u9875\u5B8C\u6210\u7B2C 1 \u6B65\u5373\u53EF\u3002");
    return false;
  }
}
var loginWatcher = null;
function watchBrowserLogin(port) {
  if (loginWatcher !== null) return;
  const deadline = Date.now() + 5 * 60 * 1e3;
  loginWatcher = (async () => {
    try {
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2e3));
        let cookies;
        try {
          cookies = await readCookies(port);
        } catch {
          continue;
        }
        const { clientToken } = pickClerkCookies(cookies);
        if (!clientToken) continue;
        const res = await fetch("https://clerk.capy.ai/v1/client", {
          headers: { Authorization: "Bearer " + clientToken, Accept: "application/json" }
        });
        if (!res.ok) continue;
        const body = await res.json();
        const session = body?.response?.sessions?.[0];
        const user = session?.user ?? body?.response?.user;
        if (!session?.id) continue;
        saveCredential({
          userId: user.id,
          sessionId: session.id,
          clientToken,
          email: user.email_addresses?.[0]?.email_address ?? null,
          firstName: user.first_name ?? null,
          source: "browser"
        });
        tokenState = { jwt: null, at: 0 };
        console.log("[capy] \u5DF2\u83B7\u53D6\u6D4F\u89C8\u5668\u767B\u5F55\u6001 userId=" + user.id);
        await refreshIdentity();
        if (runtime.deviceId === null) {
          try {
            const ds = await client().listDevices();
            runtime.deviceId = ds?.[0]?.id ?? null;
          } catch {
          }
        }
        return;
      }
      console.warn("[capy] \u6D4F\u89C8\u5668\u767B\u5F55\u7B49\u5F85\u8D85\u65F6");
    } finally {
      loginWatcher = null;
    }
  })();
}
function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(label + "\u8D85\u65F6\uFF08" + Math.round(ms / 1e3) + "s\uFF09")), ms))
  ]);
}
async function detectExistingInstance() {
  try {
    const res = await fetch("http://127.0.0.1:" + cfg.port + "/api/info", { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    const info2 = await res.json();
    return info2?.endpoint ? cfg.port : null;
  } catch {
    return null;
  }
}
async function boot() {
  const envPort = Number(process.env.CUKO_PORT ?? process.env.CUKO_HTTP_PORT ?? NaN);
  if (Number.isInteger(envPort) && envPort > 0) cfg.port = envPort;
  console.log("[capy] \u542F\u52A8\u4E2D\u2026");
  info("boot", "\u5F00\u59CB\u542F\u52A8 dir=" + DATA_DIR);
  const existing = await detectExistingInstance();
  if (existing !== null) {
    const url = "http://127.0.0.1:" + existing + "/";
    console.log("[capy] \u68C0\u6D4B\u5230\u5DF2\u6709\u5B9E\u4F8B\u5728\u8FD0\u884C\uFF1A" + url);
    info("boot", "\u5DF2\u6709\u5B9E\u4F8B\uFF0C\u76F4\u63A5\u6253\u5F00 " + url);
    if (process.env.CAPY_NO_OPEN !== "1") await openBrowser(url, { verify: false });
    return;
  }
  const wantPort = cfg.port;
  const actualPort = await listenFrom(wantPort);
  cfg.port = actualPort;
  if (actualPort !== wantPort) {
    try {
      saveConfig({ port: actualPort });
      console.log("[capy] \u7AEF\u53E3 " + wantPort + " \u88AB\u5360\u7528\uFF0C\u6539\u7528 " + actualPort + " \u5E76\u5DF2\u8BB0\u4F4F");
      info("boot", "\u7AEF\u53E3\u4ECE " + wantPort + " \u6539\u5230 " + actualPort + "\uFF08\u5DF2\u5199\u5165 config.json\uFF09");
    } catch (e) {
      warn("boot", "\u8BB0\u5F55\u7AEF\u53E3\u5931\u8D25\uFF1A" + String(e?.message ?? e).slice(0, 100));
    }
  }
  const pageUrl = "http://127.0.0.1:" + actualPort + "/";
  console.log("[capy] Cuko Provider \u8FD0\u884C\u5728 http://127.0.0.1:" + actualPort);
  console.log("[capy] \u7BA1\u7406\u9875: " + pageUrl);
  console.log("[capy] \u6A21\u578B: " + cfg.models.filter((m) => m.enabled !== false).map((m) => m.id).join(", "));
  if (process.env.CAPY_NO_OPEN !== "1") setTimeout(() => {
    void openBrowser(pageUrl);
  }, 300);
  void (async () => {
    try {
      await withTimeout(refreshIdentity(true), 2e4, "\u8EAB\u4EFD\u5237\u65B0");
      const info2 = startDeviceTunnel();
      if (info2 !== null) console.log("[capy] \u65E0\u5934\u8BBE\u5907 " + info2.deviceId.slice(0, 18) + "\u2026 \u4E0A\u7EBF\u4E2D");
    } catch (e) {
      warn("boot", "\u8EAB\u4EFD\u5237\u65B0\u5931\u8D25\uFF08\u4E0D\u5F71\u54CD\u9875\u9762\uFF09\uFF1A" + String(e?.message ?? e).slice(0, 120));
    }
  })();
}
process.on("uncaughtException", (e) => {
  error("boot", "\u672A\u6355\u83B7\u5F02\u5E38\uFF1A" + String(e?.message ?? e));
  console.error("[capy] \u672A\u6355\u83B7\u5F02\u5E38\uFF1A" + String(e?.message ?? e));
});
process.on("unhandledRejection", (e) => {
  error("boot", "\u672A\u5904\u7406 Promise \u62D2\u7EDD\uFF1A" + String(e?.message ?? e));
});
boot().catch((e) => {
  error("boot", "\u542F\u52A8\u5931\u8D25\uFF1A" + String(e?.message ?? e));
  console.error("[capy] \u542F\u52A8\u5931\u8D25\uFF1A" + String(e?.message ?? e));
  process.exit(1);
});
