# cuko-provider-capy

把 [Capy](https://capy.ai) 云端 agent 接成 **Cuko API** 的本地 Provider。

**不用启动 capy.exe。** 模型在 Capy 云端跑，本地只是一个转接器。

```
Cuko 客户端 ──HTTP/SSE──▶ 本服务 ──HTTPS──▶ api.capy.ai
```

## 快速开始

```bash
# 1. 首次：建模板会话（这一步需要 capy.exe 在线，因为要在你设备上建目录）
npm run bootstrap

# 2. 启动
npm start
# -> http://127.0.0.1:3100
```

之后就可以关掉 capy.exe 了。

## 管理页

浏览器打开 `http://127.0.0.1:3100/`：

![管理台](_analysis/admin4.png)

- 账号状态、设备在线情况、模板会话
- **一个账号三个模型**，每个可单独启停、单独设思考强度
- 一键「启动 Capy 登录」（仅首次登录与重建模板时需要）

## 流式与思考

SSE 的 `message` 帧同时支持两个增量字段：

```text
event: message
data: {"output":["正文增量"],"think":"思考增量"}
```

思考内容走 `think`，和参考项目 `cuko-api-quick` 的约定一致。

## 端点

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/v1/models` | 模型列表 |
| POST | `/v1/responses` | Cuko 流式对话（SSE） |
| GET | `/api/health` | 健康检查 |

## 客户端配置

- API 地址：`http://127.0.0.1:3100`
- API 协议：`Cuko API (SSE)`
- API 密钥：留空

## 前提条件

- 这台机器上的 Capy 桌面端**登录过一次**（登录态存在 `%APPDATA%\Capy`，用 Windows DPAPI 加密，只有同一个 Windows 用户能解）
- Node.js >= 22

## 已知限制

- 模型是 Capy 的 agent，不是裸模型：它有自己的系统提示词、会调工具、回复走 `message_user`
- 流式取决于模型走哪条通道：普通文本回答是逐 token；走 `message_user` 工具时正文整块下发。
  在会话开头要求"直接用文本回答"可稳定拿到逐 token。
- 文件/图片输入暂未支持
- 免费模型有账号级限流

## 文档

- [CUCKOO.md](CUCKOO.md) — 项目说明与踩坑清单
- [docs/capy-protocol.md](docs/capy-protocol.md) — Capy 接口实测结论
