<div align="center">

# 👁️ dsh-tool-see-image

**Give your text-only model eyes.**  
`see_image` routes an image to a configurable vision model (default: Zhipu GLM-4.6V-Flash, free) and relays its description back to your DeepSeek Harness session.

[![npm version](https://img.shields.io/npm/v/dsh-tool-see-image)](https://www.npmjs.com/package/dsh-tool-see-image)
[![npm downloads](https://img.shields.io/npm/dm/dsh-tool-see-image)](https://www.npmjs.com/package/dsh-tool-see-image)
[![npm license](https://img.shields.io/npm/l/dsh-tool-see-image)](https://www.npmjs.com/package/dsh-tool-see-image)
[![CI](https://github.com/guguthecoder/dsh-tool-see-image/actions/workflows/test.yml/badge.svg)](https://github.com/guguthecoder/dsh-tool-see-image/actions/workflows/test.yml)
[![Awesome](https://img.shields.io/badge/awesome--deepseek--harness--plugins-Featured-brightgreen)](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)

> ### 🎖️ Featured in the community **awesome-deepseek-harness-plugins** list.

</div>

---

## ✨ Why

DSH's default text-only model (e.g. `deepseek-v4-flash`) **can't see images**. This plugin gives it eyes via a small, free vision model — no local GPU, no image-editing, no changes to your model.

## 🚀 Features

- **`see_image` tool** — pass any image path + a question; get a text description back.
- **Vision-model-agnostic with automatic fallback** — any OpenAI-compatible `/chat/completions` endpoint (Zhipu GLM-4.6V-Flash by default, or SiliconFlow / Qwen2.5-VL, …); falls back to the next model on rate limits / 5xx (`fallbackModels`).
- **Sandbox-aware** — reads through `ctx.fs`, respecting DSH's sandbox / observation policy.
- **Ready for current DSH** — uses the 0.3+ bundle manifest (`dsh.bundle.patch`) and `engines.dsh` compatibility declaration; installable from the plugin manager or `dsh plugin add`.
- **Bonus paste-to-text (legacy DSH only)** — a patch script that lets you paste an image straight into the chat and auto-convert it to text (only for old DSH versions that still ship `dsh-host-apiproxy`; see the last section).

## 📚 Contents

- [How it works](#how-it-works)
- [Install (DSH 0.3+)](#install-dsh-03)
- [Configuration](#configuration)
- [Uninstall / rollback](#uninstall--rollback)
- [Implementation notes](#implementation-notes-for-plugin-developers)
- [Regression test](#regression-test)
- [Field notes](#field-notes)
- [Paste-to-text relay (legacy DSH)](#paste-to-text-relay-legacy-dsh)
- [License](#license)

---

## 🔍 How it works

```
You: "Look at this image" ──►  Text-only model (no vision)
                                  │ calls see_image(path, question)
                                  ▼
                             This plugin (Host plane)
                                  │ 1. ctx.fs resolves & reads the image (sandbox/observation policy aware)
                                  │ 2. encodes it as a base64 data URL
                                  │ 3. POST {baseURL}/chat/completions (OpenAI-compatible)
                                  ▼
                             Vision model (GLM-4.6V-Flash)
                                  │ text description (falls back on rate limit)
                                  ▼
                             Text-only model ──► reports to you
```

---

## 📦 Install (DSH 0.3+)

Requires **DSH ≥ 0.3.0-rc.2** (tested on 0.3.0-rc.2 and 0.4.0-rc.1). Older 0.1.x / 0.2.x installs do not understand the new bundle format — upgrade DSH or stay on plugin ≤ 0.1.2.

### Option A — plugin manager (recommended)

In the desktop app: **Settings → Plugins → search `dsh-tool-see-image` → Install**, then restart DSH as prompted.

### Option B — command line

```powershell
dsh plugin --profile desktop add dsh-tool-see-image
```

`desktop` is the desktop app's profile; use `web` / `tui` etc. for other hosts. The command adds
`dsh-tool-see-image` to the profile's `dsh.profile.bundles` automatically — no manual config edits needed.

### Set your API key

Create a key at the [Zhipu (bigmodel) console](https://bigmodel.cn) (format `id.secret`), then set the environment variable (Windows example):

```powershell
setx ZHIPU_API_KEY "your-key"
```

**Fully quit and restart DSH** (environment variables are read once at startup).

### Verify

In a new session the `see_image` tool should appear. Try it:

```
Use see_image to look at path/to/your/image.png
```

### Custom configuration (optional — defaults work out of the box)

To change model / endpoint / limits, append an id-targeted override to the profile's `cordis.patch.yml`
(`~/.dsh/profiles/desktop/cordis.patch.yml` on the desktop app):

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

Only the keys you want to change need to be listed; the rest keep their defaults.

---

## ⚙️ Configuration

| Key | Default | Description |
| --- | --- | --- |
| `baseURL` | `https://open.bigmodel.cn/api/paas/v4` | OpenAI-compatible endpoint; the plugin appends `/chat/completions` |
| `apiKeyEnv` | `ZHIPU_API_KEY` | Env var name that holds the API key |
| `model` | `glm-4.6v-flash` | Primary vision model id (free on Zhipu) |
| `fallbackModels` | `["glm-4.1v-thinking-flash", "glm-4v-flash"]` | Fallbacks tried in order when the primary is rate-limited / 5xx |
| `maxTokens` | `1024` | Max output tokens. **Note: glm-4v-flash caps at 1024** (higher returns 400 `max_tokens参数非法`; the plugin halves and retries once); raise it if you switch to a bigger model |
| `timeoutMs` | `60000` | Request timeout; also the total time budget of the whole fallback chain |
| `maxBytes` | `15728640` (15MB) | Per-image size limit |
| `prompt` | (Chinese detailed-description instruction) | Default question; the `question` argument takes precedence |

To use a different vision API, change these keys, e.g. SiliconFlow:

```yaml
- id: tool-see-image
  name: dsh-tool-see-image
  config:
    baseURL: https://api.siliconflow.cn/v1
    apiKeyEnv: SILICONFLOW_API_KEY
    model: Qwen/Qwen2.5-VL-32B-Instruct
```

---

## 🗑️ Uninstall / rollback

Uninstall from the plugin manager, or:

```powershell
dsh plugin --profile desktop remove dsh-tool-see-image
```

Then restart DSH.

---

## 🧠 Implementation notes (for plugin developers)

- Exports `{ name, inject, Config, apply }`, same shape as every DSH tool plugin;
- The package declares `dsh.bundle.patch` (pointing at `cordis.patch.yml`) — required for the 0.3+ plugin manager to recognize and install it;
- `engines.dsh` declares the compatible DSH range (the 0.3+ compatibility check reads it first; otherwise falls back to `@deepseek-ai/dsh*` peerDependencies);
- `inject: ["tools", "fs"]` — the tool registry and the sandboxed file service are both Host-global services;
- Registered at the global layer, so every session sees it;
- Reads files through `ctx.fs` (sandbox/observation policy applied) and emits `ctx.emit("fs/observed", ...)`, never raw `node:fs`;
- Parameter schema uses the DSH-specific format: `required: true` for required, **omit the `required` key** for optional (`required: false` is rejected by `defineTool`);
- `Config` is defined with `@deepseek-ai/schemastery` and the tool with `defineTool` from `@deepseek-ai/dsh-tools`; the host provides both through the profile resolution layer — no need to install them yourself;
- Network request carries a timeout and `exec.signal` cancellation; errors are model-readable.

---

## 🧪 Regression test

`test/mount-test.mjs` copies the plugin into a temporary checkout that has real `@deepseek-ai/dsh-tools` +
`@deepseek-ai/schemastery`, then verifies the package manifest, `Config` defaults, `see_image` registration,
parameter/output schemas, `execute` and `render` end to end. Run:

```powershell
$env:DSH_CHECKOUT="<your dsh dependency checkout root, containing node_modules/@deepseek-ai>"
node test/mount-test.mjs
```

Prepare the checkout (any empty directory):

```bash
mkdir -p /tmp/dsh-checkout && npm install --prefix /tmp/dsh-checkout @deepseek-ai/dsh-tools @deepseek-ai/schemastery
```

Expected output: `=== MOUNT TEST PASS ===`.

---

## 📝 Field notes

- 2026-08-13: real key + `triz-workflow.png` (a DSH Web GUI screenshot) → HTTP 200 in ~6.8s,
  correctly read the UI text (search box / MCP settings / Fetch / Filesystem / Sequential-Thinking).
- Pitfall: glm-4v-flash's `max_tokens` cap is 1024 (the default of 2048 caused a 400; the default has been fixed).
- 2026-12-28: updated for DSH 0.3+ (0.3.0-rc.2 / 0.4.0-rc.1): added `engines.dsh`, shipped `cordis.patch.yml` in the npm
  tarball, refreshed `peerDependencies` ranges; `dsh plugin add` installs cleanly and an isolated instance boots without warnings.

---

## 📋 Paste-to-text relay (legacy DSH)

> ⚠️ Only for **old DSH** (0.1.x / 0.2.x, which still ships `dsh-host-apiproxy`).
> DSH 0.3+ removed `dsh-host-apiproxy` and reworked the image pipeline, so this patch script no longer applies;
> on 0.3+ just use the `see_image` tool above.

Beyond the `see_image` tool (which reads an image *by path*), this repo ships a
**patch script** that lets you **paste images straight into the chat box** and
have them auto-converted to text (old DSH):

```powershell
$env:DSH_CHECKOUT="<your dsh install root, containing node_modules/@deepseek-ai>"
node scripts/patch-dsh-image-relay.mjs          # apply (idempotent, auto-backup)
node scripts/patch-dsh-image-relay.mjs --check  # status
node scripts/patch-dsh-image-relay.mjs --revert # rollback
pm2 restart dsh-web                              # then hard-refresh the browser
```

It patches three DSH packages (host-apiproxy, llm-deepseek, client-ui) so that:
- the UI shows the pasted image (the hidden text block is filtered out);
- DeepSeek receives a `【图片：...】` description from the vision model instead of raw pixels;
- repeated images hit a local cache (`~/.dsh/cache/image-relay/`), and failures
  degrade gracefully within 8s.

Requires `ZHIPU_API_KEY`. The image cache itself is portable and stays under
`~/.dsh/cache/image-relay/`; only the DSH checkout must be supplied explicitly.
**Re-run the script after any `npx` dsh upgrade** —
the patch is lost when the npm cache is refreshed.

---

## 📄 License

[MIT](LICENSE)
