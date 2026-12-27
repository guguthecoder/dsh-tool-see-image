// 进程外回归测试：用真实的 @deepseek-ai/dsh-tools + @deepseek-ai/schemastery
// 验证插件能被加载、注册 see_image 工具并完成一次端到端执行。
// 用法：
//   DSH_CHECKOUT=<含 node_modules/@deepseek-ai 的 checkout 目录> node test/mount-test.mjs
// 准备 checkout（任意空目录）：
//   mkdir -p /tmp/dsh-checkout && npm install --prefix /tmp/dsh-checkout @deepseek-ai/dsh-tools @deepseek-ai/schemastery
import { pathToFileURL, fileURLToPath } from "node:url";
import { rmSync, cpSync, existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pluginRoot = dirname(__dirname); // 插件根目录（test/ 的上一级）
const checkout = process.env.DSH_CHECKOUT;
if (!checkout) {
  console.error("请设置环境变量 DSH_CHECKOUT 指向含 node_modules/@deepseek-ai 的 checkout 目录");
  process.exit(1);
}
const dshScope = join(checkout, "node_modules", "@deepseek-ai");
for (const pkg of ["dsh-tools", "schemastery"]) {
  if (!existsSync(join(dshScope, pkg))) {
    console.error(`checkout 缺少 @deepseek-ai/${pkg}：${join(dshScope, pkg)}`);
    process.exit(1);
  }
}

// ── 1. 把本插件复制进 checkout 的 node_modules（让插件从 checkout 解析 @deepseek-ai/*）──
const pkgLink = join(dshScope, "dsh-tool-see-image");
rmSync(pkgLink, { recursive: true, force: true });
cpSync(pluginRoot, pkgLink, {
  recursive: true,
  force: true,
  filter: (src) => !src.includes("node_modules") && !src.includes(".git"),
});

try {
  // ── 2. 包清单：0.3+ 插件管理器要求的 bundle 声明与兼容范围 ──
  const manifest = JSON.parse(readFileSync(join(pluginRoot, "package.json"), "utf8"));
  const patchPath = manifest.dsh?.bundle?.patch;
  if (typeof patchPath !== "string") throw new Error("package.json 缺少 dsh.bundle.patch");
  if (!existsSync(join(pluginRoot, patchPath))) throw new Error(`dsh.bundle.patch 指向的文件不存在：${patchPath}`);
  if (typeof manifest.engines?.dsh !== "string") throw new Error("package.json 缺少 engines.dsh");
  const patchText = readFileSync(join(pluginRoot, patchPath), "utf8");
  if (!patchText.includes("dsh-tool-see-image")) throw new Error("cordis.patch.yml 里没有注册 dsh-tool-see-image 行");
  const files = manifest.files ?? [];
  if (!files.some((f) => f === "cordis.patch.yml" || f === patchPath.replace(/^\.\//, ""))) {
    throw new Error("package.json files 未包含 cordis.patch.yml（npm 包会缺补丁文件）");
  }
  console.log("manifest:", { version: manifest.version, engines: manifest.engines.dsh, patch: patchPath });

  // ── 3. 加载插件并挂载到桩 ctx ──
  const mod = await import(pathToFileURL(join(pkgLink, "lib", "index.js")).href);
  const { name, inject, Config, apply } = mod;
  if (!name || !Array.isArray(inject) || !inject.includes("tools") || !inject.includes("fs")) {
    throw new Error("插件导出缺少 name / inject[tools,fs]");
  }
  if (typeof apply !== "function" || !Config) throw new Error("插件导出缺少 apply / Config");
  const config = Config({});
  console.log("default model:", config.model, "fallbacks:", config.fallbackModels);
  if (config.model !== "glm-4.6v-flash") throw new Error("默认 model 不符：" + config.model);
  if (!Array.isArray(config.fallbackModels) || config.fallbackModels.length === 0) {
    throw new Error("默认 fallbackModels 为空");
  }

  const registered = [];
  const events = [];
  const ctx = {
    tools: { register: (tool) => { registered.push(tool); return () => {}; } },
    fs: {
      resolve: async (path, opts) => ({ displayPath: path, targetKey: "k", opts }),
      stat: async () => ({ type: "file", size: 8, version: "v1" }),
      readBytes: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    },
    emit: (...args) => events.push(args),
    logger: { info: () => {}, error: () => {} },
  };
  await apply(ctx, config);

  if (registered.length !== 1) throw new Error("期望注册 1 个工具，实际 " + registered.length);
  const tool = registered[0];
  console.log("tool:", tool.name);
  if (tool.name !== "see_image") throw new Error("工具名不是 see_image");
  const schema = tool.parameters;
  if (schema?.required?.includes("path") !== true) throw new Error("parameters 缺少必填 path");
  if (schema?.properties?.path?.type !== "string") throw new Error("path 参数类型不是 string");
  if (tool.output?.schema?.type !== "string") throw new Error("output.schema 不是 string");

  // ── 4. 一次完整 execute（stub fetch，不发真实网络请求）──
  process.env.ZHIPU_API_KEY = "test-key";
  globalThis.fetch = async () => new Response(
    JSON.stringify({ choices: [{ message: { content: "一张测试图片" } }] }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
  const exec = { signal: new AbortController().signal, agent: { session: { header: { cwd: checkout } } } };
  const value = await tool.execute({ path: "pic.png" }, exec);
  if (typeof value !== "string" || !value.includes("一张测试图片")) {
    throw new Error("execute 返回值不符：" + value);
  }
  const rendered = tool.output.render({ path: "pic.png" }, value);
  if (!Array.isArray(rendered) || rendered[0]?.type !== "text" || !rendered[0]?.text?.includes("一张测试图片")) {
    throw new Error("output.render 输出不符");
  }
  if (tool.presentCall({ path: "pic.png" })?.card !== "generic") throw new Error("presentCall 不符");
  if (typeof tool.isConcurrencySafe === "function" && tool.isConcurrencySafe({ path: "pic.png" }) !== true) {
    throw new Error("isConcurrencySafe 应为 true");
  }
  if (events.length !== 1 || events[0][0] !== "fs/observed") throw new Error("未发出 fs/observed 事件");

  console.log("=== MOUNT TEST PASS ===");
} finally {
  try {
    rmSync(pkgLink, { recursive: true, force: true });
  } catch {
    // 清理失败不影响测试结果
  }
}
