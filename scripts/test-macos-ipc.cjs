"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

test("macOS IPC uses Node for all supported targets and blocks unsupported actions", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hs-ipc-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const handlers = new Map();
  const invocations = [];
  const env = { ...process.env, HOME: root, XDG_CONFIG_HOME: path.join(root, "xdg") };
  for (const key of ["CODEX_HOME", "CLAUDE_CONFIG_DIR", "OMP_PROFILE", "PI_PROFILE", "PI_CODING_AGENT_DIR", "PI_CONFIG_DIR"]) delete env[key];
  const electron = {
    app: {
      isPackaged: false,
      getPath: () => path.join(root, "app-data"),
      getVersion: () => "4.5.0",
      requestSingleInstanceLock: () => true,
      on() {},
      whenReady: () => ({ then: (cb) => { cb(); } }),
    },
    BrowserWindow: class {
      constructor() {
        this.webContents = { once() {}, on() {}, send() {} };
      }
      once() {}
      on() {}
      loadFile() {}
      isDestroyed() { return false; }
      isVisible() { return true; }
    },
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    shell: { openPath: async () => "" },
    Menu: { buildFromTemplate: () => ({}), setApplicationMenu() {} },
    nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
  };
  const childProcess = {
    ...require("node:child_process"),
    spawn(command, args, options) {
      invocations.push({ command, args, options });
      return require("node:child_process").spawn(command, args, options);
    },
  };
  const mainFile = path.join(__dirname, "..", "electron", "main.cjs");
  const sandbox = {
    require(id) {
      if (id === "electron") return electron;
      if (id === "node:child_process") return childProcess;
      if (id === "node:os") return { ...os, homedir: () => root };
      if (id.startsWith(".")) return require(path.resolve(path.dirname(mainFile), id));
      return require(id);
    },
    process: {
      platform: "darwin", execPath: process.execPath, resourcesPath: "",
      env,
    },
    __dirname: path.dirname(mainFile), console, Buffer, TextDecoder,
    setTimeout: (cb, ms) => ms === 1200 ? undefined : setTimeout(cb, ms),
    clearTimeout,
  };
  vm.runInNewContext(fs.readFileSync(mainFile, "utf8"), sandbox, { filename: mainFile });
  const configs = {
    codex: ".codex", opencode: "xdg/opencode", claude: ".claude", workbuddy: ".workbuddy-ai",
    "workbuddy-cn": ".workbuddy", dsh: ".dsh", omp: ".omp/agent",
  };
  for (const [target, dir] of Object.entries(configs)) {
    const install = await handlers.get("tool:install")(null, target);
    assert.equal(install.ok, true, install.out || install.error);
    assert.ok(install.installed[target]);
    assert.equal(install.restored[target], undefined);
    const config = path.join(root, dir);
    const memory = path.join(config, target === "claude" ? "CLAUDE.md" : target.startsWith("workbuddy") ? "MEMORY.md" : "AGENTS.md");
    assert.ok(fs.existsSync(memory));
    const restore = await handlers.get("tool:restoreMemory")(null, target);
    assert.equal(restore.ok, true, restore.out || restore.error);
    assert.ok(restore.installed[target]);
    assert.equal(restore.restored[target], true);
    assert.equal((await handlers.get("tool:state")()).restored[target], true);
    const reinstall = await handlers.get("tool:install")(null, target);
    assert.equal(reinstall.ok, true, reinstall.out || reinstall.error);
    assert.equal(reinstall.restored[target], undefined);
    const uninstall = await handlers.get("tool:uninstall")(null, target);
    assert.equal(uninstall.ok, true, uninstall.out || uninstall.error);
    assert.equal(uninstall.installed[target], undefined);
    assert.equal(uninstall.restored[target], undefined);
    assert.ok(!fs.existsSync(memory));
  }
  const presets = await handlers.get("tool:presets")(null, "opencode");
  assert.ok(presets.some((entry) => entry.id === "legacy-v4"));
  const legacy = await handlers.get("tool:install")(null, "opencode", "legacy-v4");
  assert.equal(legacy.ok, true, legacy.out || legacy.error);
  const legacyMemory = fs.readFileSync(path.join(root, "xdg", "opencode", "AGENTS.md"), "utf8");
  assert.ok(legacyMemory.includes(fs.readFileSync(path.join(__dirname, "..", "legacy", "v1.1", "prompts", "寒霜v4.md"), "utf8").trimEnd()));
  assert.match(legacy.installed.opencode, /1\.1/);
  assert.equal((await handlers.get("tool:uninstall")(null, "opencode")).ok, true);
  assert.equal((await handlers.get("tool:install")(null, "opencode", "../../secret")).ok, false);
  const count = invocations.length;
  for (const action of ["tool:install", "tool:uninstall", "tool:restoreMemory"]) {
    for (const target of ["zcode", "unknown"]) {
      const result = await handlers.get(action)(null, target);
      assert.equal(result.ok, false);
    }
  }
  for (const action of ["seep:install", "seep:uninstall", "seep:verify", "tool:restartCodex", "tool:skills:save"]) {
    assert.equal((await handlers.get(action)()).ok, false);
  }
  assert.equal(invocations.length, count);
  assert.equal(count, 30);
  for (const invocation of invocations) {
    assert.equal(invocation.command, process.execPath);
    assert.equal(invocation.options.env.ELECTRON_RUN_AS_NODE, "1");
    assert.equal(invocation.options.detached, true);
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, "app-data", "fj_desktop_state.json"), "utf8")), { installed: {} });
  assert.equal(fs.existsSync(path.join(root, ".codex", "fj_desktop_state.json")), false);
});
