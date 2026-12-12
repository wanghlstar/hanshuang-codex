"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

const installer = path.join(__dirname, "install", "agent-config.cjs");

function fixture(t, target) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "寒霜 mac test "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, "home");
  const xdg = path.join(root, "custom config");
  const config = target === "opencode" ? path.join(xdg, "opencode") : path.join(home, ".dsh");
  const source = path.join(root, "source skills");
  const prompt = path.join(root, "用户记忆.md");
  fs.mkdirSync(config, { recursive: true });
  fs.writeFileSync(prompt, "中文测试提示词\n");
  writeSkill(source, "sample", "随包技能", true);
  return {
    root, config, source, prompt,
    run(action = "install", options = []) {
      return spawnSync(process.execPath, [installer, target, action,
        "--source-prompt", prompt, "--skills-source", source, ...options], {
        encoding: "utf8",
        env: { ...process.env, HOME: home, XDG_CONFIG_HOME: xdg },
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

for (const target of ["opencode", "dsh"]) {
  test(`${target}: install twice, restore memory, reinstall and uninstall preserve original data`, (t) => {
    const f = fixture(t, target);
    const original = Buffer.from("\uFEFF# 我的规则\r\n原始记忆  \r\n\r\n");
    const agents = path.join(f.config, "AGENTS.md");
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
    if (target === "dsh") assert.ok(installedSkill.startsWith("---\n"));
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
    const agents = path.join(f.config, "AGENTS.md");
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
    assert.ok(!fs.existsSync(path.join(f.config, "AGENTS.md")));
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
    const agents = path.join(f.config, "AGENTS.md");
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
    const option = target === "opencode" ? "--config-dir" : "--dsh-home";
    success(f.run("install", [option, alternate]));
    assert.ok(fs.existsSync(path.join(alternate, "AGENTS.md")));
    assert.ok(!fs.existsSync(path.join(f.config, "AGENTS.md")));
    success(f.run("uninstall", [option, alternate]));
  });
}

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
