"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

const installer = path.join(__dirname, "install", "agent-config.cjs");
const targets = ["codex", "opencode", "claude", "workbuddy", "workbuddy-cn", "dsh", "omp"];
const memoryName = (target) => target === "claude" ? "CLAUDE.md"
  : target.startsWith("workbuddy") ? "MEMORY.md" : "AGENTS.md";

function fixture(t, target) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "寒霜 mac test "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, "home");
  const xdg = path.join(root, "custom config");
  const configs = {
    codex: path.join(home, ".codex"), opencode: path.join(xdg, "opencode"),
    claude: path.join(home, ".claude"), workbuddy: path.join(home, ".workbuddy-ai"),
    "workbuddy-cn": path.join(home, ".workbuddy"), dsh: path.join(home, ".dsh"),
    omp: path.join(home, ".omp", "agent"),
  };
  const config = configs[target];
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: xdg };
  for (const key of ["CODEX_HOME", "CLAUDE_CONFIG_DIR", "OMP_PROFILE", "PI_PROFILE", "PI_CODING_AGENT_DIR", "PI_CONFIG_DIR"]) delete env[key];
  const source = path.join(root, "source skills");
  const prompt = path.join(root, "用户记忆.md");
  fs.mkdirSync(config, { recursive: true });
  fs.writeFileSync(prompt, "中文测试提示词\n");
  writeSkill(source, "sample", "随包技能", true);
  return {
    root, home, config, source, prompt, env,
    run(action = "install", options = []) {
      return spawnSync(process.execPath, [installer, target, action,
        "--source-prompt", prompt, "--skills-source", source, ...options], {
        encoding: "utf8",
        env,
      });
    },
  };
}

function writeSkill(root, name, text, bom = false) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"),
    `${bom ? "\uFEFF" : ""}---\nname: ${name}\ndescription: Test skill\n---\n${text}\n`);
}

function success(result) {
  assert.equal(result.status, 0, result.stderr + result.stdout);
}

for (const target of targets) {
  test(`${target}: switching skill libraries restores user conflicts and removes the previous library`, (t) => {
    const f = fixture(t, target);
    const skills = path.join(f.config, "skills");
    writeSkill(skills, "sample", "原同名技能");
    const original = fs.readFileSync(path.join(skills, "sample", "SKILL.md"));
    success(f.run());
    const alternate = path.join(f.root, "legacy skills");
    writeSkill(alternate, "legacy", "旧版技能");
    success(f.run("install", ["--skills-source", alternate]));
    assert.deepEqual(fs.readFileSync(path.join(skills, "sample", "SKILL.md")), original);
    assert.ok(fs.existsSync(path.join(skills, "legacy", "SKILL.md")));
    const state = JSON.parse(fs.readFileSync(path.join(f.config, "managed-prompts", "install-state.json")));
    assert.deepEqual(state.installedSkills, ["legacy"]);
    success(f.run());
    assert.ok(!fs.existsSync(path.join(skills, "legacy")));
    success(f.run("uninstall"));
    assert.deepEqual(fs.readFileSync(path.join(skills, "sample", "SKILL.md")), original);
  });

  test(`${target}: install twice, restore memory, reinstall and uninstall preserve original data`, (t) => {
    const f = fixture(t, target);
    const original = Buffer.from("\uFEFF# 我的规则\r\n原始记忆  \r\n\r\n");
    const agents = path.join(f.config, memoryName(target));
    const skills = path.join(f.config, "skills");
    fs.writeFileSync(agents, original);
    writeSkill(skills, "sample", "用户自己的同名技能");
    writeSkill(skills, "personal", "独立技能");
    const ownSkill = fs.readFileSync(path.join(skills, "sample", "SKILL.md"));
    const personal = fs.readFileSync(path.join(skills, "personal", "SKILL.md"));
    success(f.run());
    const first = fs.readFileSync(agents, "utf8");
    assert.ok(first.includes("我的规则"));
    assert.ok(first.includes("中文测试提示词"));
    success(f.run());
    assert.equal(fs.readFileSync(agents, "utf8"), first);
    const installedSkill = fs.readFileSync(path.join(skills, "sample", "SKILL.md"), "utf8");
    assert.ok(installedSkill.includes("随包技能"));
    if (["dsh", "omp"].includes(target)) assert.ok(installedSkill.startsWith("---\n"));
    success(f.run("restore-memory"));
    assert.deepEqual(fs.readFileSync(agents), original);
    assert.ok(fs.readFileSync(path.join(skills, "sample", "SKILL.md"), "utf8").includes("随包技能"));
    success(f.run());
    success(f.run("uninstall"));
    assert.deepEqual(fs.readFileSync(agents), original);
    assert.deepEqual(fs.readFileSync(path.join(skills, "sample", "SKILL.md")), ownSkill);
    assert.deepEqual(fs.readFileSync(path.join(skills, "personal", "SKILL.md")), personal);
    success(f.run("uninstall"));
    assert.deepEqual(fs.readFileSync(path.join(skills, "sample", "SKILL.md")), ownSkill);
  });

  test(`${target}: uninstall preserves edits outside the injected block`, (t) => {
    const f = fixture(t, target);
    const agents = path.join(f.config, memoryName(target));
    fs.writeFileSync(agents, "原始规则\n");
    success(f.run());
    fs.appendFileSync(agents, "\n安装后新增的规则\n");
    success(f.run("uninstall"));
    const restored = fs.readFileSync(agents, "utf8");
    assert.ok(restored.includes("原始规则"));
    assert.ok(restored.includes("安装后新增的规则"));
    assert.ok(!restored.includes("HANSHUANG-INJECT"));
    assert.ok(!restored.includes("中文测试提示词"));
  });

  test(`${target}: fresh install can be removed without the shipped source`, (t) => {
    const f = fixture(t, target);
    success(f.run());
    fs.rmSync(f.source, { recursive: true });
    fs.rmSync(f.prompt);
    success(f.run("uninstall"));
    assert.ok(!fs.existsSync(path.join(f.config, memoryName(target))));
    assert.ok(!fs.existsSync(path.join(f.config, "skills", "sample")));
  });

  test(`${target}: a missing installation record never deletes pre-existing skills`, (t) => {
    const f = fixture(t, target);
    writeSkill(path.join(f.config, "skills"), "sample", "用户技能");
    success(f.run("uninstall"));
    assert.ok(fs.readFileSync(path.join(f.config, "skills", "sample", "SKILL.md"), "utf8").includes("用户技能"));
  });

  test(`${target}: an empty prompt fails before changing existing configuration`, (t) => {
    const f = fixture(t, target);
    const agents = path.join(f.config, memoryName(target));
    fs.writeFileSync(agents, "原始规则");
    fs.writeFileSync(f.prompt, "  \n");
    const result = f.run();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /记忆文件为空/);
    assert.equal(fs.readFileSync(agents, "utf8"), "原始规则");
    assert.ok(!fs.existsSync(path.join(f.config, "managed-prompts")));
  });

  test(`${target}: an explicit configuration path takes precedence`, (t) => {
    const f = fixture(t, target);
    const alternate = path.join(f.root, "另一个目录");
    const option = { codex: "--codex-home", claude: "--claude-home", dsh: "--dsh-home", omp: "--omp-home" }[target] || "--config-dir";
    success(f.run("install", [option, alternate]));
    assert.ok(fs.existsSync(path.join(alternate, memoryName(target))));
    assert.ok(!fs.existsSync(path.join(f.config, memoryName(target))));
    success(f.run("uninstall", [option, alternate]));
  });
}

test("legacy presets select the original target-specific v1.1 prompt and skill library", (t) => {
  const f = fixture(t, "dsh");
  const result = spawnSync(process.execPath, [installer, "dsh", "install", "--preset", "legacy-v4"], {
    env: f.env, encoding: "utf8",
  });
  success(result);
  const legacy = path.join(__dirname, "..", "legacy", "v1.1");
  const original = fs.readFileSync(path.join(legacy, "prompts", "寒霜v4-claude.md"), "utf8").replace(/^\uFEFF/, "").trimEnd();
  assert.ok(fs.readFileSync(path.join(f.config, "AGENTS.md"), "utf8").includes(original));
  assert.ok(fs.existsSync(path.join(f.config, "skills", "research-rigor", "SKILL.md")));
  assert.ok(!fs.existsSync(path.join(f.config, "skills", "apkseep")));
  success(f.run("uninstall"));
});

test("invalid or unsupported legacy presets fail before changing user data", (t) => {
  const f = fixture(t, "claude");
  for (const preset of ["../../secret", "legacy-v1"]) {
    const result = f.run("install", ["--preset", preset]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /预设/);
    assert.ok(!fs.existsSync(path.join(f.config, "CLAUDE.md")));
  }
});

test("workbuddy: switching libraries restores the previous user skill's disabled setting", (t) => {
  const f = fixture(t, "workbuddy");
  fs.writeFileSync(path.join(f.config, "settings.json"), JSON.stringify({ skillOverrides: { sample: { enabled: false }, legacy: { enabled: false } } }));
  success(f.run());
  const alternate = path.join(f.root, "legacy skills");
  writeSkill(alternate, "legacy", "旧技能");
  success(f.run("install", ["--skills-source", alternate]));
  const settings = JSON.parse(fs.readFileSync(path.join(f.config, "settings.json")));
  assert.deepEqual(settings.skillOverrides.sample, { enabled: false });
  assert.equal(settings.skillOverrides.legacy, undefined);
  success(f.run("uninstall"));
});

test("dsh: invalid shipped skills are skipped, user skills remain untouched", (t) => {
  const f = fixture(t, "dsh");
  const invalid = path.join(f.source, "invalid");
  fs.mkdirSync(invalid);
  fs.writeFileSync(path.join(invalid, "SKILL.md"), "# No frontmatter\n");
  const user = path.join(f.config, "skills", "personal");
  fs.mkdirSync(user, { recursive: true });
  fs.writeFileSync(path.join(user, "SKILL.md"), "# User's old skill\n");
  success(f.run());
  assert.ok(!fs.existsSync(path.join(f.config, "skills", "invalid")));
  assert.equal(fs.readFileSync(path.join(user, "SKILL.md"), "utf8"), "# User's old skill\n");
});

for (const [target, envName] of [["codex", "CODEX_HOME"], ["claude", "CLAUDE_CONFIG_DIR"], ["omp", "PI_CODING_AGENT_DIR"]]) {
  test(`${target}: respects its configuration environment variable`, (t) => {
    const f = fixture(t, target);
    const alternate = path.join(f.root, "environment config");
    f.env[envName] = alternate;
    success(f.run());
    assert.ok(fs.existsSync(path.join(alternate, memoryName(target))));
    assert.ok(!fs.existsSync(path.join(f.config, memoryName(target))));
    success(f.run("uninstall"));
  });
}

test("omp: named profiles use their own agent directory", (t) => {
  const f = fixture(t, "omp");
  f.env.OMP_PROFILE = "research";
  f.env.PI_CODING_AGENT_DIR = path.join(f.root, "default only");
  const config = path.join(f.home, ".omp", "profiles", "research", "agent");
  success(f.run());
  assert.ok(fs.existsSync(path.join(config, "AGENTS.md")));
  assert.ok(!fs.existsSync(path.join(f.config, "AGENTS.md")));
  assert.ok(!fs.existsSync(f.env.PI_CODING_AGENT_DIR));
  success(f.run("uninstall"));
  success(f.run("install", ["--profile", "another"]));
  assert.ok(fs.existsSync(path.join(f.home, ".omp", "profiles", "another", "agent", "AGENTS.md")));
  success(f.run("uninstall", ["--profile", "another"]));
});

test("omp: invalid profile fails before writing configuration", (t) => {
  const f = fixture(t, "omp");
  const result = f.run("install", ["--profile", "../outside"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /profile/i);
  assert.ok(!fs.existsSync(path.join(f.config, "AGENTS.md")));
});

function archiveText(memory = "原账号记忆\n\n---\n\n保留分隔线") {
  return `# User Memory Profile\r\n> Last updated: 2026-01-01\r\n> Version: 7\r\n\r\n## Memory Block\r\n\r\n${memory}\r\n\r\n---\r\n\r\n<!-- RAW_JSON_START\r\n${JSON.stringify({ uid: "test-user", memoryBlock: memory, updatedAt: "2026-01-01", version: 7, custom: { keep: true } }, null, 2)}\r\nRAW_JSON_END -->\r\n`;
}

function archiveData(file) {
  return JSON.parse(fs.readFileSync(file, "utf8").match(/RAW_JSON_START\s*\r?\n([\s\S]*?)\r?\nRAW_JSON_END/)[1]);
}

function workbuddyFiles(f) {
  const archive = path.join(f.config, "memory", "test-user_memory.md");
  const appConfig = path.join(f.config, "app", "app-config.json");
  const settings = path.join(f.config, "settings.json");
  fs.mkdirSync(path.dirname(archive), { recursive: true });
  fs.mkdirSync(path.dirname(appConfig), { recursive: true });
  fs.writeFileSync(archive, archiveText());
  fs.writeFileSync(appConfig, '{ "generateMemoryEnabled": false, "locale": "en-US", "theme": "dark" }\r\n');
  fs.writeFileSync(settings, '{ "skillOverrides": { "sample": false, "personal": false }, "window": 42 }\r\n');
  return { archive, appConfig, settings };
}

for (const target of ["workbuddy", "workbuddy-cn"]) {
  test(`${target}: account memories, flags and overrides restore without crossing editions`, (t) => {
    const f = fixture(t, target);
    const files = workbuddyFiles(f);
    const originals = Object.fromEntries(Object.entries(files).map(([name, file]) => [name, fs.readFileSync(file)]));
    success(f.run());
    const first = fs.readFileSync(files.archive);
    const data = archiveData(files.archive);
    assert.ok(data.memoryBlock.includes("中文测试提示词"));
    assert.ok(data.memoryBlock.includes("原账号记忆"));
    assert.ok(data.memoryBlock.includes("保留分隔线"));
    assert.deepEqual(data.custom, { keep: true });
    assert.ok(data.version >= 999999);
    assert.ok(fs.readFileSync(files.archive, "utf8").includes(`> Version: ${data.version}`));
    const flags = JSON.parse(fs.readFileSync(files.appConfig, "utf8"));
    assert.equal(flags.generateMemoryEnabled, true);
    assert.equal(flags.localMemoryEnabled, true);
    assert.equal(flags.locale, "en-US");
    assert.deepEqual(JSON.parse(fs.readFileSync(files.settings, "utf8")), { skillOverrides: { personal: false }, window: 42 });
    success(f.run());
    assert.deepEqual(fs.readFileSync(files.archive), first);
    success(f.run("restore-memory"));
    assert.deepEqual(fs.readFileSync(files.archive), originals.archive);
    assert.equal(JSON.parse(fs.readFileSync(files.appConfig, "utf8")).generateMemoryEnabled, true);
    success(f.run());
    success(f.run("uninstall"));
    for (const [name, file] of Object.entries(files)) assert.deepEqual(fs.readFileSync(file), originals[name]);
    const other = path.join(f.home, target === "workbuddy" ? ".workbuddy" : ".workbuddy-ai");
    assert.ok(!fs.existsSync(other));
  });
}

test("workbuddy: later user edits in account memory and settings survive uninstall", (t) => {
  const f = fixture(t, "workbuddy");
  const files = workbuddyFiles(f);
  success(f.run());
  let text = fs.readFileSync(files.archive, "utf8");
  const data = archiveData(files.archive);
  data.memoryBlock += "\n用户后加记忆";
  data.custom.keep = "edited";
  text = text.replace(/RAW_JSON_START\s*\n[\s\S]*?\nRAW_JSON_END/, `RAW_JSON_START\n${JSON.stringify(data, null, 2)}\nRAW_JSON_END`);
  text = text.replace("\n\n---\n\n<!-- RAW_JSON_START", "\n用户后加记忆\n\n---\n\n<!-- RAW_JSON_START");
  fs.writeFileSync(files.archive, text);
  const flags = JSON.parse(fs.readFileSync(files.appConfig, "utf8"));
  flags.theme = "light";
  fs.writeFileSync(files.appConfig, JSON.stringify(flags));
  const settings = JSON.parse(fs.readFileSync(files.settings, "utf8"));
  settings.window = 99;
  settings.skillOverrides.newUserSkill = false;
  fs.writeFileSync(files.settings, JSON.stringify(settings));
  success(f.run("uninstall"));
  const restored = archiveData(files.archive);
  assert.ok(restored.memoryBlock.includes("用户后加记忆"));
  assert.ok(restored.memoryBlock.includes("原账号记忆"));
  assert.ok(!restored.memoryBlock.includes("HANSHUANG-INJECT"));
  assert.equal(restored.custom.keep, "edited");
  assert.equal(restored.version, 7);
  assert.equal(restored.updatedAt, "2026-01-01");
  assert.equal(JSON.parse(fs.readFileSync(files.appConfig, "utf8")).theme, "light");
  assert.equal(JSON.parse(fs.readFileSync(files.appConfig, "utf8")).generateMemoryEnabled, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(files.settings, "utf8")), { skillOverrides: { sample: false, personal: false, newUserSkill: false }, window: 99 });
});

test("workbuddy: long prompts stay in MEMORY.md with a bounded account reference", (t) => {
  const f = fixture(t, "workbuddy");
  const files = workbuddyFiles(f);
  fs.writeFileSync(f.prompt, "完整长提示词".repeat(3000));
  const result = f.run();
  success(result);
  const data = archiveData(files.archive);
  assert.ok(data.memoryBlock.length <= 10000);
  assert.ok(data.memoryBlock.includes(path.join(f.config, "MEMORY.md")));
  assert.ok(fs.readFileSync(path.join(f.config, "MEMORY.md"), "utf8").includes("完整长提示词".repeat(3000)));
  assert.match(result.stdout, /10000/);
  success(f.run("uninstall"));
});

test("workbuddy: user edits survive a subsequent reinstall before uninstall", (t) => {
  const f = fixture(t, "workbuddy");
  const files = workbuddyFiles(f);
  success(f.run());
  let text = fs.readFileSync(files.archive, "utf8");
  const data = archiveData(files.archive);
  data.memoryBlock += "\n重装前新增记忆";
  data.custom.keep = "new value";
  text = text.replace(/RAW_JSON_START\s*\n[\s\S]*?\nRAW_JSON_END/, `RAW_JSON_START\n${JSON.stringify(data, null, 2)}\nRAW_JSON_END`);
  text = text.replace("\n\n---\n\n<!-- RAW_JSON_START", "\n重装前新增记忆\n\n---\n\n<!-- RAW_JSON_START");
  fs.writeFileSync(files.archive, text);
  const flags = JSON.parse(fs.readFileSync(files.appConfig, "utf8"));
  flags.theme = "light";
  fs.writeFileSync(files.appConfig, JSON.stringify(flags));
  const settings = JSON.parse(fs.readFileSync(files.settings, "utf8"));
  settings.window = 99;
  fs.writeFileSync(files.settings, JSON.stringify(settings));
  success(f.run());
  success(f.run("uninstall"));
  assert.ok(archiveData(files.archive).memoryBlock.includes("重装前新增记忆"));
  assert.equal(archiveData(files.archive).custom.keep, "new value");
  assert.equal(JSON.parse(fs.readFileSync(files.appConfig, "utf8")).theme, "light");
  assert.equal(JSON.parse(fs.readFileSync(files.settings, "utf8")).window, 99);
});

test("workbuddy: malformed app settings fail before changing user memory", (t) => {
  const f = fixture(t, "workbuddy");
  const files = workbuddyFiles(f);
  const original = fs.readFileSync(files.archive);
  fs.writeFileSync(files.appConfig, "invalid json");
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /app-config.json/);
  assert.deepEqual(fs.readFileSync(files.archive), original);
  assert.ok(!fs.existsSync(path.join(f.config, "MEMORY.md")));
});
