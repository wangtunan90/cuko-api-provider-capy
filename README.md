# cuko-provider-capy

本项目 需要配合cuckoo code 使用 , cuckoo code 仓库地址 : https://github.com/wangyongpeng90/cuckoo-code

把 [Capy](https://capy.ai) 的云端 agent 接成 **Cuko API** 的本地 Provider。

**不需要启动 Capy 桌面客户端。** 模型在 Capy 云端跑，本地只做协议转接。

\`\`\`
Cuko 客户端 ──HTTP/SSE──▶ 本服务 ──HTTPS──▶ api.capy.ai
\`\`\`

## 特性

- **一个 Capy 账号 → 三个模型**：DeepSeek V4.1 Flash、GLM-5.3-Flash、Particle-1
- 每个模型可单独启停、单独设置**思考强度**（low / medium / high / max）
- 实现 Cuko API 契约：\`GET /v1/models\`、\`POST /v1/responses\`（SSE）
- **拦截 Capy 的工具调用**并回话术，引导模型改用 Cuko 侧的工具
- 5 步图形化引导：登录 → 注册设备 → 选模型 → 装 Cuckoo → 接入配置

## 使用

### 方式一：单文件 exe（推荐给最终用户）

下载 Release 里的 \`cuko-provider-capy.exe\`，放到**有写权限**的目录（不要放 Program Files），双击运行。

- 浏览器会自动打开管理页 \`http://127.0.0.1:3100/\`
- 首次运行会提示「Windows 已保护你的电脑」，这是未签名程序的默认提示，
  点**更多信息 → 仍要运行**即可

### 方式二：源码运行（开发）

\`\`\`bash
git clone https://github.com/wangtunan90/cuko-api-provider-capy.git
cd cuko-api-provider-capy
node index.js          # 需要 Node.js >= 22
\`\`\`

## 数据目录

所有状态都在 exe / 源码旁边的 \`cuko-api-provider-capy-data/\`：

| 文件 | 内容 |
|---|---|
| \`config.json\` | 端口、模型与思考强度、拦截话术、引导完成标记 |
| \`credential.json\` | Capy 登录凭据（浏览器登录流程写入） |
| \`device.json\` | 无头设备凭据 |
| \`sessions.json\` | Cuko 会话 → Capy 线程映射 |
| \`logs/\` | 运行日志，排查问题就看这里 |

可用环境变量覆盖：

- \`CUKO_DATA_DIR\`：数据目录
- \`CUKO_PORT\` / \`CUKO_HTTP_PORT\`：监听端口
- \`CAPY_NO_OPEN=1\`：启动时不自动打开浏览器（CI 用）

## 接口

\`\`\`bash
curl http://127.0.0.1:3100/v1/models

curl -N http://127.0.0.1:3100/v1/responses \\
  -H "Content-Type: application/json" \\
  -d '{"cuckSessionId":"c1","requestId":"r1","model":"particle/particle-1","input":[{"type":"text","text":"你好"}]}'
\`\`\`

SSE 帧格式：

\`\`\`text
event: message
data: {"output":["正文增量"],"think":"思考增量"}

event: done
data: {"finishReason":"stop","usage":{...}}
\`\`\`

## 构建

\`\`\`bash
npm run build:exe     # 生成 dist/cuko-provider-capy.exe（约 99 MB，自带 Node 运行时）
npm run smoke         # 冒烟测试：启动 exe 并请求接口
\`\`\`

打 \`v*\` tag 会触发 GitHub Actions：构建 → 冒烟测试 → 发布 Release。

## 已知限制

- exe 未签名，首次运行会有 SmartScreen 提示
- 无头设备无法真正执行 Capy 的工具调用，因此本服务会拦截并回话术
- 目前只在 Windows 上验证过

## 免责声明

本项目通过非官方协议与 Capy 通信，与 Capy 官方无任何关联。
请仅在你拥有或获得明确授权的账号上使用，并遵守相关服务条款。
