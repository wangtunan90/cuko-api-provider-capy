# Capy 云端 API 实测笔记

> 抓取时间：2026-11-26，Capy 桌面端 0.10.0（Electron 45），Windows。
> 本文所有结论来自真实请求验证，不是推测。

## 一、结论速览

| 问题 | 结论 |
|---|---|
| API 基址 | `https://api.capy.ai/app`（`/api/v1` 一律 RouteNotFound） |
| 鉴权 | Clerk session JWT，**必须带 `azp` 声明** |
| 会话单位 | jam（`jam_` + 26 位 Crockford Base32） |
| 发消息 | `POST /app/orgs/{org}/jams/{jam}/message`，body 就是 `{"text":"..."}` |
| 读回复 | `GET /app/orgs/{org}/jams/{jam}/events`，或 realtime WS 的 delta |
| 回复在哪 | **不在 text 块里**，在 `message_user` 工具的 `args.text` |
| 结束信号 | `tool_result` 的正文等于 `Message delivered.` |

## 二、鉴权链

```
Local State (DPAPI)  →  AES-256 key
        ↓
session-credential.json (v10 = AES-256-GCM)  →  Clerk **client token**
        ↓  POST https://clerk.capy.ai/v1/client/sessions/{sid}/tokens
        ↓  必须：Cookie: __client=<client token>  +  Origin: https://capy.ai
session token（带 azp）
```

### 为什么必须是 cookie + Origin

用 `Authorization: Bearer <client token>` 换出来的 session token **没有 `azp`**，
打 API 一律 `401 capy/Unauthorized`；本地拿 Clerk JWKS 验签是通过的，所以缺的就是声明。

Clerk 的规则很明确：`Origin` 与 `Authorization` 互斥。放 cookie 里再带 Origin，
签发结果就带上了 `"azp":"https://capy.ai"`。

### 请求头

```
Authorization: Bearer <session token>
Origin: https://capy.ai
x-capy-client-features: message-edit,visual,ads-models
x-capy-client-surface: web
x-capy-client-id: <任意>
x-capy-client-timezone: Asia/Shanghai
```

`ads-models` 是「Free with ads」免费模型的**放行开关**。不带就是：

> DeepSeek V4.1 Flash 1017 (Free with ads) is free because it shows ads ...
> it runs only in threads you message from there.

## 三、会话（jam）

### 建根会话：需要设备在线

```json
POST /app/orgs/{org}/jams
{
  "jamId": "jam_<ULID>", "requestId": "<ULID>",
  "message": "...", "model": { "modelId": "particle/particle-1" },
  "mentions": [], "files": [],
  "device": { "deviceId": "device_...", "workspace": { "kind": "worktree" } }
}
```

- `model` 是对象 `{modelId}`，不是字符串
- `workspace.kind` 必须是 `worktree` 且**不带 root**（带 root 会报「该设备没有这个 Capy worktree」）
- 设备离线时返回 `This device is offline`
- 云端机器（`machineSize`）需要付费：`402 PaidFeatureUnavailable`

### 派生侧线程：不需要设备在线

```json
POST /app/orgs/{org}/jams/{rootJamId}/side-threads
{ "requestId": "<任意>" }
```

- 返回新 jam，**400ms 左右**
- 只能从**根会话**派生；用侧线程当父节点会 `404 capy/JamNotFound`
- 侧线程**不出现在** `GET /jams` 列表里，只能靠 id 引用
- 可以批量删除：`POST /app/orgs/{org}/jams/delete` `{jamIds:[...]}`

### 侧线程会继承父会话全部历史 ⚠️

事件日志里只有一条 `context`，看起来 `messages: []` 是空的，
但**模型实际收到了父会话的完整对话**。实测让新线程复述父会话内容，它能原样引用。

推论：侧线程的「干净程度」完全由父会话决定 —— 这就是模板必须冻结的原因。

## 四、一轮对话

1. `POST .../message` `{"text":"..."}` → `{"id":"<eventId>","deduped":false}`
2. 轮询 `GET .../events?limit=200`，事件 `kind` 依次是
   `message`（用户）→ `assistant`（thinking / tool_use）→ `tool_result`
3. 正文提取：
   - `assistant` 事件里 `block.type === 'tool_use'` 且 `toolName === 'message_user'`
     → 正文是 `block.args.text`（`args.state === 'final'`）
   - 少数情况下也会落在 `text` 块里
4. 终止：`tool_result` 的 `blocks[0].text === 'Message delivered.'`
   - `stopReason === 'end_turn'` **不可靠**，多步任务里会中途出现

## 五、离线行为

capy.exe 关闭时实测：

| 操作 | 结果 |
|---|---|
| 给已有会话发消息 | ✅ 正常出字（含思考） |
| 新建根会话 | ❌ `This device is offline` |
| 派生侧线程 | ✅ 正常 |
| agent 想调工具 | ✅ 优雅说明「设备已离线」，不报错不中断 |

## 六、模型

- 目录：`GET /app/models` 返回 64 个，含 pricing / limits / efforts
- 免费且**公开列出**的只有 `particle/particle-1`（pricing 全 0）
- 「Free with ads」的两个是**隐藏变体**，不在目录里，id 带 `-ads` 后缀
- 免费模型的成本是 0，但受账号级限流影响
