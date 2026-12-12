"use strict";

const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { promisify } = require("node:util");
const vm = require("node:vm");
const exec = promisify(execFile);

// 真正的本地 HTTP / WebSocket 边界；只在页面 fetch 层模拟云端接口。
async function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hs-doubao-"));
  const config = path.join(root, "doubao backup");
  const prompt = path.join(root, "prompt.md");
  fs.writeFileSync(prompt, "沙箱提示词\n");
  const cloud = { content: "我的原始记忆\r\n", mode: "ok", writes: 0, gets: 0, target: "doubao://doubao-chat/chat" };
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    assert.equal(req.url, "/json/list");
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify([
      { type: "page", url: "https://example.com", webSocketDebuggerUrl: `ws://127.0.0.1:${server.address().port}/wrong` },
      { type: "page", url: "doubao://doubao-background", webSocketDebuggerUrl: `ws://127.0.0.1:${server.address().port}/wrong` },
      { type: "page", url: cloud.target, webSocketDebuggerUrl: `ws://127.0.0.1:${server.address().port}/doubao` },
    ]));
  });
  server.on("upgrade", (req, socket) => {
    assert.equal(req.url, "/doubao");
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    const accept = createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    let buffer = Buffer.alloc(0);
    socket.on("data", async (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 2) {
        let length = buffer[1] & 127;
        let offset = 2;
        if (length === 126) {
          if (buffer.length < 4) return;
          length = buffer.readUInt16BE(2); offset = 4;
        } else if (length === 127) {
          if (buffer.length < 10) return;
          length = Number(buffer.readBigUInt64BE(2)); offset = 10;
        }
        const masked = Boolean(buffer[1] & 128);
        const maskSize = masked ? 4 : 0;
        if (buffer.length < offset + maskSize + length) return;
        const opcode = buffer[0] & 15;
        const mask = buffer.subarray(offset, offset + maskSize);
        const data = Buffer.from(buffer.subarray(offset + maskSize, offset + maskSize + length));
        buffer = buffer.subarray(offset + maskSize + length);
        if (opcode === 8) { socket.end(Buffer.from([0x88, 0])); return; }
        if (opcode !== 1) continue;
        for (let i = 0; masked && i < data.length; i++) data[i] ^= mask[i % 4];
        const message = JSON.parse(data.toString());
        assert.equal(message.method, "Runtime.evaluate");
        const value = await vm.runInNewContext(message.params.expression, {
          TextDecoder, Uint8Array, atob,
          fetch: async (url, options) => {
            assert.equal(options.credentials, "include");
            if (url.endsWith("get_agentsmd")) {
              cloud.gets++;
              const body = cloud.mode === "get-error" ? { code: 401, msg: "login required" }
                : { code: 0, data: { content: cloud.content, uid: "sandbox-user" } };
              return { status: 200, text: async () => JSON.stringify(body) };
            }
            assert.ok(url.endsWith("set_agentsmd"));
            cloud.writes++;
            const content = JSON.parse(options.body).content;
            if (!["set-error", "mismatch"].includes(cloud.mode)) cloud.content = content;
            const body = cloud.mode === "set-error" ? { code: 671010000, msg: "params invalid" } : { code: 0, data: {} };
            return { status: 200, text: async () => JSON.stringify(body) };
          },
        });
        const text = Buffer.from(JSON.stringify({ id: message.id, result: { result: { value } } }));
        const header = Buffer.alloc(text.length < 126 ? 2 : 4);
        header[0] = 0x81;
        if (header.length === 2) header[1] = text.length;
        else { header[1] = 126; header.writeUInt16BE(text.length, 2); }
        socket.write(Buffer.concat([header, text]));
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  });
  return {
    root, config, prompt, cloud,
    async run(action = "install", options = []) {
      try {
        const result = await exec(process.execPath, ["--experimental-websocket", path.join(__dirname, "install", "agent-config.cjs"),
          "doubao", action, "--no-launch", "--cdp-port", String(server.address().port),
          "--config-dir", config, "--source-prompt", prompt, ...options], {
          env: { ...process.env, HOME: root }, timeout: 15000,
        });
        return { status: 0, ...result };
      } catch (error) { return { status: error.code, stdout: error.stdout, stderr: error.stderr }; }
    },
  };
}

test("doubao: install twice and restore retain original cloud memory and later edits", async (t) => {
  const f = await fixture(t);
  const original = f.cloud.content;
  assert.equal((await f.run()).status, 0);
  const installed = f.cloud.content;
  assert.ok(installed.includes("沙箱提示词"));
  assert.equal((await f.run()).status, 0);
  assert.equal(f.cloud.content, installed);
  assert.equal((await f.run("restore-memory")).status, 0);
  assert.equal(f.cloud.content, original);
  assert.equal((await f.run()).status, 0);
  f.cloud.content += "\n我新增的规则\n";
  assert.equal((await f.run("uninstall")).status, 0);
  assert.ok(f.cloud.content.includes("我的原始记忆"));
  assert.ok(f.cloud.content.includes("我新增的规则"));
  assert.ok(!f.cloud.content.includes("HANSHUANG-INJECT"));
  const writes = f.cloud.writes;
  assert.equal((await f.run("uninstall")).status, 0);
  assert.equal(f.cloud.writes, writes);
});

for (const mode of ["get-error", "set-error", "mismatch"]) {
  test(`doubao: ${mode} never reports success or loses recovery data`, async (t) => {
    const f = await fixture(t);
    const original = f.cloud.content;
    f.cloud.mode = mode;
    const result = await f.run();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, mode === "get-error" ? /401|读取/ : mode === "set-error" ? /671010000/ : /回读|不一致/);
    assert.equal(f.cloud.content, original);
    if (mode === "get-error") assert.equal(f.cloud.writes, 0);
    else assert.ok(fs.existsSync(path.join(f.config, "agentsmd-backup.md")));
    f.cloud.mode = "ok";
    assert.equal((await f.run()).status, 0);
    assert.equal((await f.run("uninstall")).status, 0);
    assert.equal(f.cloud.content, original);
  });
}

test("doubao: uninstall without an installation record never clears account memory", async (t) => {
  const f = await fixture(t);
  const original = f.cloud.content;
  assert.equal((await f.run("uninstall")).status, 0);
  assert.equal(f.cloud.content, original);
  assert.equal(f.cloud.writes, 0);
});

test("doubao: failed restore retains backup and can be retried", async (t) => {
  const f = await fixture(t);
  const original = f.cloud.content;
  assert.equal((await f.run()).status, 0);
  const injected = f.cloud.content;
  f.cloud.mode = "set-error";
  assert.notEqual((await f.run("uninstall")).status, 0);
  assert.equal(f.cloud.content, injected);
  assert.ok(fs.existsSync(path.join(f.config, "agentsmd-backup.md")));
  f.cloud.mode = "ok";
  assert.equal((await f.run("uninstall")).status, 0);
  assert.equal(f.cloud.content, original);
});

test("doubao: rejects unrelated debugging pages and invalid ports", async (t) => {
  const f = await fixture(t);
  f.cloud.target = "https://www.doubao.com.evil.example/chat";
  const result = await f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /豆包对话页面/);
  assert.equal(f.cloud.gets, 0);
  assert.notEqual((await f.run("install", ["--cdp-port", "0"])).status, 0);
});

test("doubao: Browser bundle selection excludes the link router", (t) => {
  const { browserExecutable } = require("./install/doubao-config.cjs");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hs-doubao-bundle-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const app = path.join(root, "DoubaoWork.app");
  for (const [name, id] of [["豆包", "com.work.pc.doubao.linkrouter"], ["DoubaoWork Browser", "com.work.pc.doubao.browser"]]) {
    const bundle = path.join(app, "Contents", "Helpers", name + ".app");
    fs.mkdirSync(path.join(bundle, "Contents", "MacOS"), { recursive: true });
    fs.writeFileSync(path.join(bundle, "Contents", "Info.plist"), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleExecutable</key><string>${name}</string></dict></plist>`);
    fs.writeFileSync(path.join(bundle, "Contents", "MacOS", name), "", { mode: 0o755 });
  }
  assert.equal(browserExecutable(app), path.join(app, "Contents/Helpers/DoubaoWork Browser.app/Contents/MacOS/DoubaoWork Browser"));
});
