"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const hash = (text) => createHash("sha256").update(text).digest("hex");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function bundleValue(app, key) {
  try {
    return execFileSync("/usr/libexec/PlistBuddy", ["-c", "Print :" + key, path.join(app, "Contents", "Info.plist")],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch { return ""; }
}

function bundleExecutable(app) {
  const name = bundleValue(app, "CFBundleExecutable");
  const bin = path.join(app, "Contents", "MacOS", name);
  try { if (name) { fs.accessSync(bin, fs.constants.X_OK); return bin; } } catch { /* 尝试其它候选 */ }
  return null;
}

function browserExecutable(app) {
  const dir = path.join(app, "Contents", "Helpers");
  const candidates = [];
  for (const entry of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (!entry.endsWith(".app")) continue;
    const child = path.join(dir, entry);
    const id = bundleValue(child, "CFBundleIdentifier");
    if (/linkrouter|helper|updater|relaunch|crashpad/i.test(entry + id)) continue;
    const bin = bundleExecutable(child);
    if (bin && /browser/i.test(entry + id)) candidates.push({ bin, score: /\.browser$/i.test(id) ? 2 : 1 });
  }
  return candidates.sort((a, b) => b.score - a.score)[0]?.bin || bundleExecutable(app);
}

function findApp(explicit) {
  if (explicit) {
    if (fs.existsSync(explicit)) return explicit;
    throw new Error("指定的豆包应用不存在: " + explicit);
  }
  for (const dir of ["/Applications", path.join(os.homedir(), "Applications")]) {
    for (const name of ["DoubaoWork.app", "豆包.app", "Doubao.app", "Doubao Work.app"]) {
      const file = path.join(dir, name);
      if (fs.existsSync(file)) return file;
    }
  }
  throw new Error("未找到豆包 Mac 客户端。请安装并登录 DoubaoWork / 豆包；非常规目录可用 --doubao-app 指定。");
}

async function targetAt(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
  if (!response.ok) throw new Error("调试端口返回 HTTP " + response.status);
  const list = await response.json();
  if (!Array.isArray(list)) throw new Error("调试端口未返回目标列表。");
  const candidates = list.filter((target) => {
    try {
      const page = new URL(target.url);
      const ws = new URL(target.webSocketDebuggerUrl);
      return ["127.0.0.1", "localhost", "[::1]"].includes(ws.hostname) && Number(ws.port) === port && ws.protocol === "ws:"
        && ((page.protocol === "doubao:" && ["doubao-chat", "doubao-launcher"].includes(page.hostname) && page.pathname.startsWith("/chat"))
          || (page.protocol === "https:" && page.hostname === "www.doubao.com"));
    } catch { return false; }
  });
  const target = candidates.find((entry) => entry.url.startsWith("doubao://doubao-chat/chat")) || candidates[0];
  if (!target) throw new Error("未找到豆包对话页面。请先登录客户端并打开主界面。");
  return target.webSocketDebuggerUrl;
}

async function connectTarget(values) {
  const port = Number(values["cdp-port"] || process.env.HS_DOUBAO_PORT || "9222");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("豆包调试端口无效。");
  try { return await targetAt(port); } catch (error) {
    if (values["no-launch"]) throw error;
  }
  const app = findApp(values["doubao-app"] || process.env.HS_DOUBAO_APP);
  const bin = browserExecutable(app);
  if (!bin) throw new Error("无法定位豆包的 Browser 可执行文件: " + app);
  console.log("启动豆包调试模式；如果客户端已运行，请先完全退出再重试。");
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(bin, [`--remote-debugging-port=${port}`, "--remote-debugging-address=127.0.0.1"],
    { detached: true, stdio: "ignore", env });
  let launchError;
  child.on("error", (error) => { launchError = error; });
  child.unref();
  for (let i = 0; i < 40; i++) {
    await pause(500);
    if (launchError) throw new Error("豆包启动失败: " + launchError.message);
    try { return await targetAt(port); } catch { /* 等待 Chromium 建立对话页 */ }
  }
  throw new Error("豆包调试端口尚未就绪。请完全退出豆包后重试，或先登录并打开主界面。端口: " + port);
}

function evaluate(url, expression) {
  if (typeof WebSocket !== "function") throw new Error("当前 Node 需要 --experimental-websocket；请通过 install-doubao.sh 运行。");
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => finish(new Error("豆包 CDP 响应超时。")), 20000);
    let done = false;
    function finish(error, value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      ws.close();
      if (error) reject(error); else resolve(value);
    }
    ws.addEventListener("open", () => ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: {
      expression, awaitPromise: true, returnByValue: true, timeout: 15000,
    } })));
    ws.addEventListener("error", () => finish(new Error("无法连接豆包调试页面。")));
    ws.addEventListener("close", () => { if (!done) finish(new Error("豆包调试连接提前关闭。")); });
    ws.addEventListener("message", (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message.id !== 1) return;
        if (message.error || message.result?.exceptionDetails) throw new Error("豆包页面执行失败，请确认已登录。");
        finish(null, message.result?.result?.value);
      } catch (error) { finish(error); }
    });
  });
}

async function request(ws, action, content) {
  const body = action === "get" ? {} : { content };
  const expression = `(async()=>{
    const r = await fetch("https://www.doubao.com/alice/generaltask/memory/${action}_agentsmd", {
      method:"POST", credentials:"include", headers:{"content-type":"application/json"},
      body:${JSON.stringify(JSON.stringify(body))}
    });
    return {status:r.status, body:await r.text()};
  })()`;
  const response = await evaluate(ws, expression);
  let data;
  try { data = JSON.parse(response.body); } catch { throw new Error("豆包接口未返回 JSON，请检查登录状态。"); }
  if (response.status !== 200 || !data || ![0, "0"].includes(data.code)) {
    throw new Error(`豆包${action === "get" ? "读取" : "写入"}失败：HTTP ${response.status}，业务码 ${data?.code ?? "缺失"}，${String(data?.msg || data?.message || "请确认客户端与账号支持全局记忆").slice(0, 160)}`);
  }
  if (action === "get" && typeof data.data?.content !== "string") throw new Error("豆包读取结果缺少记忆正文，当前记忆已保留。");
  return action === "get" ? data.data.content : undefined;
}

async function run(ctx) {
  const stateFile = path.join(ctx.config, "hanshuang-state.json");
  const backup = path.join(ctx.config, "agentsmd-backup.md");
  const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, "utf8")) : null;
  if (ctx.action !== "install" && !state) {
    console.log("没有本工具的豆包安装记录，保留云端记忆。");
    return;
  }
  const ws = await connectTarget(ctx.values);
  const current = await request(ws, "get");
  let expected;
  if (ctx.action === "install") {
    expected = ctx.injectText(current, ctx.prompt);
    fs.mkdirSync(ctx.config, { recursive: true, mode: 0o700 });
    if (!state) {
      // 先写恢复记录，再发送网络请求；未知网络结果也可通过卸载恢复。
      if (fs.existsSync(backup)) throw new Error("存在未处理的豆包备份，请先保留并检查: " + backup);
      fs.writeFileSync(backup, current, { mode: 0o600 });
    } else if (!fs.existsSync(backup)) throw new Error("豆包原记忆备份丢失，已停止覆盖云端内容。");
    const pending = { ...state, pending: true, expectedHash: hash(expected) };
    fs.writeFileSync(stateFile, JSON.stringify(pending, null, 2), { mode: 0o600 });
  } else {
    if (!fs.existsSync(backup)) throw new Error("缺少豆包原记忆备份，当前云端内容已保留。");
    const original = fs.readFileSync(backup, "utf8");
    const outside = current.replace(ctx.blockPattern, "");
    if (current === outside) {
      console.log("云端未找到本工具注入块，保留当前记忆与恢复备份。");
      return;
    }
    expected = ctx.normalize(outside) === ctx.normalize(original) ? original : outside;
  }
  if (current !== expected) await request(ws, "set", expected);
  const actual = await request(ws, "get");
  if (actual !== expected) throw new Error(`豆包回读不一致：期望 ${expected.length} 字符，实际 ${actual.length} 字符。原记忆备份已保留。`);
  if (ctx.action === "install") {
    fs.writeFileSync(stateFile, JSON.stringify({ pending: false, installedHash: hash(expected) }, null, 2), { mode: 0o600 });
    console.log(`豆包云端记忆已写入并逐字验证（${actual.length} 字符）；请新建对话。豆包不安装本地技能。`);
  } else {
    fs.rmSync(stateFile);
    fs.rmSync(backup);
    console.log("豆包原始记忆已还原，安装后新增的用户内容已保留。");
  }
  console.log("豆包调试模式仍在运行；使用完可退出豆包，再正常打开。");
}

module.exports = { run, browserExecutable };
