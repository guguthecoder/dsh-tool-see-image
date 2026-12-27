<div align="center">

# 👁️ dsh-tool-see-image

**给你的文本模型装上眼睛。**  
`see_image` 把图片发给一个可配置的视觉模型（默认智谱 GLM-4.6V-Flash，免费），
再把它的文字描述转发回你的 DeepSeek Harness 会话。

[![npm version](https://img.shields.io/npm/v/dsh-tool-see-image)](https://www.npmjs.com/package/dsh-tool-see-image)
[![npm downloads](https://img.shields.io/npm/dm/dsh-tool-see-image)](https://www.npmjs.com/package/dsh-tool-see-image)
[![npm license](https://img.shields.io/npm/l/dsh-tool-see-image)](https://www.npmjs.com/package/dsh-tool-see-image)
[![CI](https://github.com/guguthecoder/dsh-tool-see-image/actions/workflows/test.yml/badge.svg)](https://github.com/guguthecoder/dsh-tool-see-image/actions/workflows/test.yml)
[![Awesome](https://img.shields.io/badge/awesome--deepseek--harness--plugins-Featured-brightgreen)](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)

> ### 🎖️ 已入选社区 **awesome-deepseek-harness-plugins** 列表。

</div>

---

## ✨ 为什么

DSH 默认的**纯文本模型**（如 `deepseek-v4-flash`）**无法看图**。本插件通过一个小而免费的视觉模型给它装上眼睛——
不需要本地 GPU、不需要图片编辑、不需要改动你的模型。

## 🚀 特性

- **`see_image` 工具** —— 传一个图片路径 + 一个问题，得到一段文字描述。
- **视觉模型可切换 + 自动降级** —— 任意 OpenAI 兼容的 `/chat/completions` 端点（默认智谱 GLM-4.6V-Flash，或 SiliconFlow / Qwen2.5-VL 等）；主模型限流 / 5xx 时自动换下一个（`fallbackModels`）。
- **沙箱感知** —— 通过 `ctx.fs` 读取，遵循 DSH 的沙箱 / 观察策略。
- **适配新版 DSH** —— 采用 0.3+ 的 bundle 清单（`dsh.bundle.patch`）与 `engines.dsh` 兼容声明，可从插件管理器 / `dsh plugin add` 直接安装。
- **附赠粘贴转文字（旧版 DSH 专用）** —— 一个补丁脚本，让你在聊天框直接粘贴图片并自动转成文字（仅适用于仍带 `dsh-host-apiproxy` 的旧版 DSH，详见文末）。

## 📚 目录

- [工作原理](#工作原理)
- [安装（DSH 0.3+）](#安装dsh-03)
- [配置项](#配置项)
- [卸载 / 回滚](#卸载--回滚)
- [实现要点](#实现要点供学习插件开发)
- [回归测试](#回归测试)
- [实测记录](#实测记录)
- [粘贴图片自动转文字（旧版 DSH）](#粘贴图片自动转文字旧版-dsh)
- [License](#license)

---

## 🔍 工作原理

```
你: "看看这张图"  ──►  文本模型 (无视觉)
                          │ 调用 see_image(path, question)
                          ▼
                     本插件 (Host 平面)
                          │ 1. ctx.fs 解析并读取图片（遵守沙箱/观察策略）
                          │ 2. 图片转 base64 data URL
                          │ 3. POST {baseURL}/chat/completions（OpenAI 兼容）
                          ▼
                     视觉模型 (GLM-4.6V-Flash)
                          │ 文字描述（失败自动降级到备胎模型）
                          ▼
                     文本模型 ──► 汇报给你
```

---

## 📦 安装（DSH 0.3+）

要求 **DSH ≥ 0.3.0-rc.2**（已在 0.3.0-rc.2 与 0.4.0-rc.1 上验证；旧版 0.1.x / 0.2.x 的 DSH 无法识别新包格式，请改用 0.2.0 之前的版本或升级 DSH）。

### 方式 A：插件管理器（推荐）

桌面版 DSH：**设置 → 插件 → 搜索 `dsh-tool-see-image` → 安装**，按提示重启 DSH。

### 方式 B：命令行

```powershell
dsh plugin --profile desktop add dsh-tool-see-image
```

`desktop` 是桌面版的 profile 名；`web` / `tui` 等换成对应 profile 名。安装命令会自动把
`dsh-tool-see-image` 加进 profile 的 `dsh.profile.bundles`，无需手工改配置文件。

### 设置 API Key

去 [bigmodel.cn](https://bigmodel.cn) 控制台 → API Keys 创建一个 Key（形如 `id.secret`），
然后设置环境变量（Windows 示例）：

```powershell
setx ZHIPU_API_KEY "你的key"
```

**完全退出并重开 DSH**（环境变量只在启动时读取一次）。

### 验证

新会话里工具列表应出现 `see_image`。让它"看"一张图试试：

```
请用 see_image 看一下 path/to/your/image.png
```

### 自定义配置（可选，默认即可用）

要改模型 / 端点 / 上限等，在 profile 的 `cordis.patch.yml`（桌面版是
`~/.dsh/profiles/desktop/cordis.patch.yml`）里追加一段按 id 覆盖的配置：

```yaml
- id: tool-see-image
  name: dsh-tool-see-image
  config:
    baseURL: https://open.bigmodel.cn/api/paas/v4
    apiKeyEnv: ZHIPU_API_KEY
    model: glm-4.6v-flash
    fallbackModels:
      - glm-4.1v-thinking-flash
      - glm-4v-flash
```

只写你想改的键即可，其余沿用默认值。

---

## ⚙️ 配置项

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `baseURL` | `https://open.bigmodel.cn/api/paas/v4` | OpenAI 兼容端点，插件自动拼 `/chat/completions` |
| `apiKeyEnv` | `ZHIPU_API_KEY` | 读取 API Key 的环境变量名 |
| `model` | `glm-4.6v-flash` | 首选视觉模型 id（智谱免费） |
| `fallbackModels` | `["glm-4.1v-thinking-flash", "glm-4v-flash"]` | 降级备胎：主模型被限流 / 5xx 时按顺序自动切换 |
| `maxTokens` | `1024` | 输出上限。**注意：glm-4v-flash 上限为 1024**（实测超限会返回 400 `max_tokens参数非法`，插件会自动减半重试一次）；换更大模型可调大 |
| `timeoutMs` | `60000` | 超时；同时作为整条降级链的**总时间预算**（避免"3 模型 × 2 次 × 60s"的最坏 6 分钟） |
| `maxBytes` | `15728640` (15MB) | 单张图片大小上限 |
| `prompt` | （中文详细描述指令） | 缺省问题；`question` 参数优先 |

换其他视觉 API 只需改这三项，例如 SiliconFlow：

```yaml
- id: tool-see-image
  name: dsh-tool-see-image
  config:
    baseURL: https://api.siliconflow.cn/v1
    apiKeyEnv: SILICONFLOW_API_KEY
    model: Qwen/Qwen2.5-VL-32B-Instruct
```

---

## 🗑️ 卸载 / 回滚

在插件管理器里卸载，或者：

```powershell
dsh plugin --profile desktop remove dsh-tool-see-image
```

然后重启 DSH。

---

## 🧠 实现要点（供学习插件开发）

- 导出 `{ name, inject, Config, apply }`，与所有 DSH 工具插件同构；
- 包声明 `dsh.bundle.patch`（指向 `cordis.patch.yml`）才能被 0.3+ 的插件管理器识别与安装；
- `engines.dsh` 声明兼容的 DSH 版本（0.3+ 的兼容性检查优先读它；没有再回退看 `@deepseek-ai/dsh*` 的 peerDependencies）；
- `inject: ["tools", "fs"]`：工具注册表 + 沙箱化文件服务都是 Host 全局服务；
- 注册进全局层 → 所有会话可见（与 TUI 模式 host 工具行同理）；
- 读文件走 `ctx.fs`（自动应用沙箱/观察策略），并 `ctx.emit("fs/observed", ...)` 记录观察，不用裸 `node:fs`；
- 参数 schema 用 DSH 专用格式：`required: true` 显式必填，可选参数**省略 required 键**
  （`required: false` 会被 defineTool 拒绝）；
- 用 `@deepseek-ai/schemastery` 定义 `Config`，用 `@deepseek-ai/dsh-tools` 的 `defineTool` 注册工具——
  这两个包由宿主通过 profile 解析层提供给插件，无需自行安装；
- 网络请求带超时与 `exec.signal` 取消；错误信息面向模型可读。

---

## 🧪 回归测试

`test/mount-test.mjs`：把插件装进一个带真实 `@deepseek-ai/dsh-tools` + `@deepseek-ai/schemastery`
的临时 checkout，验证包清单、`Config` 默认值、`see_image` 注册、参数/输出 schema、`execute`、`render`
全链路。运行：

```powershell
$env:DSH_CHECKOUT="<你的 dsh 依赖 checkout 根目录，含 node_modules/@deepseek-ai>"
node test/mount-test.mjs
```

准备 checkout（任意空目录）：

```bash
mkdir -p /tmp/dsh-checkout && npm install --prefix /tmp/dsh-checkout @deepseek-ai/dsh-tools @deepseek-ai/schemastery
```

期望输出：`=== MOUNT TEST PASS ===`。

---

## 📝 实测记录

- 2026-08-13：真实 Key + `triz-workflow.png`（DSH Web GUI 截图）→ HTTP 200，约 6.8s，
  准确识别界面文字（搜索框/MCP 设置/Fetch/Filesystem/Sequential-Thinking）。
- 踩坑：glm-4v-flash 的 `max_tokens` 上限 1024（默认 2048 会 400，已修正默认值）。
- 2026-12-28：适配 DSH 0.3+（0.3.0-rc.2 / 0.4.0-rc.1）：补 `engines.dsh`、把 `cordis.patch.yml` 写进 npm 包、
  升级 `peerDependencies` 版本范围；`dsh plugin add` 安装通过，独立实例启动无告警。

---

## 📋 粘贴图片自动转文字（旧版 DSH）

> ⚠️ 仅适用于**旧版 DSH**（带 `dsh-host-apiproxy` 的 0.1.x / 0.2.x）。
> DSH 0.3+ 已移除 `dsh-host-apiproxy` 并重构了图片管线，此补丁脚本不适用；
> 0.3+ 请直接使用上面的 `see_image` 工具。

除了 `see_image` 工具（按**路径**看图），本仓库还附带一个**补丁脚本**，
让你能直接在聊天框**粘贴图片**并自动转成文字（旧版 DSH）：

```powershell
$env:DSH_CHECKOUT="<你的 dsh 安装根目录，含 node_modules/@deepseek-ai>"
node scripts/patch-dsh-image-relay.mjs          # 应用（幂等，自动备份）
node scripts/patch-dsh-image-relay.mjs --check  # 检查状态
node scripts/patch-dsh-image-relay.mjs --revert # 回滚
pm2 restart dsh-web                              # 重启后硬刷新浏览器
```

它补丁三个 DSH 包（host-apiproxy、llm-deepseek、client-ui），实现：
- 界面显示粘贴的图片（hidden 文字块被前端过滤，用户看不到描述）；
- DeepSeek 收到的是视觉模型生成的 `【图片：...】` 描述而非原始像素；
- 相同图片命中本地缓存（`~/.dsh/cache/image-relay/`），失败 8 秒内优雅降级。

需要 `ZHIPU_API_KEY`。图片缓存本身使用可移植的
`~/.dsh/cache/image-relay/`；只有 DSH 安装根目录需要显式设置。
**注意：`npx` 升级 dsh 后需重新运行脚本**——npm 缓存刷新会丢失补丁。

---

## 📄 License

[MIT](LICENSE)
