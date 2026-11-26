# cuko-provider-capy 项目说明

> 做任何改动前先读它。

## 一、这是什么

把 **Capy 云端 agent**（capy.ai）暴露成符合 **Cuko API v1** 的本地 HTTP/SSE 服务。

**核心卖点：不需要启动 capy.exe。** 模型跑在 Capy 云端，本地只在首次建模板会话时需要客户端在线。

## 二、技术栈

| 项 | 说明 |
|---|---|
| 运行时 | Node.js >= 22（用全局 fetch / WebSocket） |
| 语言 | 纯 ESM JavaScript |
| 依赖 | **零依赖** |
| 存储 | `data/config.json` + `data/sessions.json` |

## 三、和参考项目 cuko-api-quick 的三处关键差异

| 维度 | cuko-api-quick | 本项目 |
|---|---|---|
| 账号与模型 | **一个账号 = 一个模型**（每个账号一个 Chrome、一个模型 ID） | **一个 Capy 账号对外提供 3 个模型**：模型与思考强度都在**每条消息**上覆盖 |
| 思考强度 | 无此概念 | 管理页按模型自身档位配置，随请求下发到 Capy 的 `reasoningMode` |
| 登录 | 每个账号一个独立 Chrome，手动登录 | 只有一个账号：管理页辅助启动 capy.exe 登录，之后可关闭 |

> 「一个账号多模型」之所以成立：`POST /jams/{jam}/message` 的 body 支持
> `model: { modelId, reasoningMode }`，实测三条消息分别下发 deepseek/glm/particle
> 三个模型 + 三档强度，服务端都如实采用。所以不需要为每个模型各建模板会话。

## 四、目录

```
index.js              HTTP 服务 + Cuko 路由 + SSE
src/capy/dpapi.js     DPAPI + Electron safeStorage 解密
src/capy/auth.js      client token -> 带 azp 的 session JWT
src/capy/client.js    Capy API 客户端 + 正文归并
src/turn.js           一轮对话：发消息 -> 轮询事件 -> 吐增量
src/config.js         运行时配置
src/store.js          cuckSessionId -> jamId 映射 + 幂等表
scripts/bootstrap.mjs 一次性建模板会话（需 capy.exe 在线）
scripts/test-cuko.mjs Cuko 契约测试
docs/capy-protocol.md Capy 接口实测结论（改协议前必读）
```

### 管理页

浏览 `http://127.0.0.1:<port>/`：

- **账号**：登录态、用户、组织、设备在线状态、模板会话；「启动 Capy 登录」「刷新状态」「重建模板会话」
- **模型与思考强度**：每个模型独立的启用开关与档位下拉（档位来自 Capy 模型目录的 `efforts`）
- **调用方式**：端点与可直接粘贴的 curl

管理 API：`GET /api/info`、`GET /api/account`、`POST /api/account/launch`、
`POST /api/template`、`PUT /api/models`。

## 五、无头设备（关键机制）

Capy 免费额度的线程必须跑在「设备」上。官方只有桌面端这个实现，但设备协议是开放 JSON 控制帧，
于是我们自己扮演一台设备，**用户无需安装任何东西**。

完整流程（全部实测）：

```
POST /app/devices/code {hostname, os, arch}          -> userCode
POST /app/orgs/{org}/devices/code/approve {userCode} -> approved   （用网页会话代批）
POST /app/devices/code/poll {deviceCode}             -> token "capyd_..."
WSS /tunnel  Bearer <token>                          -> {"type":"ping"}
发 {type:'hello', contractVersion:2, ..., worktreeBase}
                                                     -> {"type":"session-config",...}
发 {"type":"ready"}                                  -> 设备 connected=true
```

**两个必须守住的细节**：

1. 只发 hello 不算上线，必须收到 `session-config` 后再发 `ready`
2. hello 必须带 `worktreeBase`，否则报 *"This device's session predates worktrees"*

纯文本对话**不需要**响应任何 `invoke` 帧——隧道里只有 ping / session-config / preference-changed。

关闭码语义：`1012` 立即重连、`4003` 拒绝、`4001` 需升级客户端、`4002` 超能力。

## 六、必须知道的坑

| 坑 | 结论 |
|---|---|
| `azp` 缺失 | 换 token 必须用 `__client` cookie + `Origin`，否则永远 401 |
| 免费模型 | 要带 `x-capy-client-features: ads-models`，否则 model_unavailable |
| 侧线程继承历史 | 模板会话一旦被写脏，**所有新对话**都被污染，模板必须冻结 |
| 侧线程不能当父节点 | 只能从根会话派生，否则 JamNotFound |
| 侧线程不在列表里 | 只能靠 id 引用；批量删除仍然可用 |
| 回复位置 | 在 `message_user` 的 `args.text`，不在 text 块 |
| 结束判定 | 等 `Message delivered.`，别信 `end_turn` |
| `model` 参数 | 建会话时是对象 `{modelId}`；发消息时没有这个字段 |
| workspace | 必须 `{kind:'worktree'}` 且不带 root |

## 六、流式的两条路径

Capy 的 agent 有两种交付正文的方式，我们的 `src/realtime.js` 都会处理：

| 通道 | 事件 | 能否逐 token | 处理 |
|---|---|---|---|
| 普通文本 | `text-delta` ×N | ✅ 可以 | 直接吐增量 |
| `message_user` 工具 | `tool-input-delta` ×1 | ❌ 一次性 | 解析 JSON 参数取 text |

**默认是第二条**：模型按 agent 约定用 `message_user` 投递，参数整块下发，
实测 752 字的正文也是 +14.75s 一次到齐。想稳定拿到第一类，需要在会话开头
明确要求"直接用普通助手文本回答，不要调用 message_user"。

两条路径同时出现时以 `text-delta` 为准，否则会重复输出同一段话。

## 七、思考内容（think）

Cuko 的 `message` 帧除了 `output`（正文增量数组）还有一个 `think` 字段（字符串增量），
两者可以同时出现在一帧里 —— 参考实现 `cuko-api-quick/bridge/chat.js` 就是这么发的。

Capy 的思考走 realtime 的 `reasoning-delta`，我们直接映射到 `think`：

```json
{"cuckSessionId":"...","providerSessionId":"jam_...","think":"The user asks"}
```

实测一轮：190 帧，正文 863 字，思考 1126 字。**思考量经常超过正文**，这是 agent 的常态。
客户端若不认识 `think` 字段会忽略它，不影响正文。

## 八、开发

```bash
npm run bootstrap   # 首次：建模板会话（需 capy.exe 在线一次）
npm start           # 启动，默认 http://127.0.0.1:3100
npm test            # Cuko 契约测试（需服务已启动）
```

## 九、验收

- [x] `GET /v1/models` 返回免费模型列表
- [x] `POST /v1/responses` 新对话，首帧带 `providerSessionId`
- [x] 续接保持上下文
- [x] `type:"compress"` 回传新 session，且新 session 能继续用
- [x] `requestId` 幂等返回 409
- [x] 同会话并发返回 429
- [x] 一个账号三个模型，逐条消息切换，实测服务端如实采用
- [x] 思考强度在管理页配置，实测 reasoningMode 按配置下发
- [x] 全程不需要 capy.exe
- [ ] 文件/图片输入
- [x] 真流式（realtime WS，实测 50+ 帧逐 token）
- [x] 思考内容经 `think` 字段回传（实测 1126 字逐 token）
- [ ] 让"逐 token"成为默认（当前取决于模型是否走文本通道，见下）
