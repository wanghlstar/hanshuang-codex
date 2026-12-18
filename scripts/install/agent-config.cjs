#!/usr/bin/env node
"use strict";

// macOS 配置部署。只依赖 Node 内置模块，打包后由 Electron 执行。
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { parseArgs } = require("node:util");

const root = path.resolve(__dirname, "../..");
const blockPattern = /<!--[^\r\n]*HANSHUANG-INJECT:BEGIN[^\r\n]*-->[\s\S]*?<!--[^\r\n]*HANSHUANG-INJECT:END[^\r\n]*-->/g;
const normalize = (text) => text.replace(/\r\n/g, "\n").trim();
const readText = (file) => fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
const targets = ["codex", "opencode", "claude", "workbuddy", "workbuddy-cn", "dsh", "omp", "doubao"];

function configDir(target, values, env = process.env, home = os.homedir()) {
  if (values[`${target}-home`] || values["config-dir"]) return values[`${target}-home`] || values["config-dir"];
  switch (target) {
    case "codex": return env.CODEX_HOME || path.join(home, ".codex");
    case "claude": return env.CLAUDE_CONFIG_DIR || path.join(home, ".claude");
    case "opencode": return path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "opencode");
    case "dsh": return path.join(home, ".dsh");
    case "workbuddy": return path.join(home, ".workbuddy-ai");
    case "workbuddy-cn": return path.join(home, ".workbuddy");
    case "doubao": return path.join(home, ".doubao", "managed-prompts");
    case "omp": {
      const profile = (values.profile ?? env.OMP_PROFILE ?? env.PI_PROFILE ?? "default").trim() || "default";
      if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(profile) || profile.endsWith(".") || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(profile)) {
        throw new Error("OMP profile 名称无效: " + profile);
      }
      const base = path.join(home, env.PI_CONFIG_DIR || ".omp");
      if (profile !== "default") return path.join(base, "profiles", profile, "agent");
      return env.PI_CODING_AGENT_DIR || path.join(base, "agent");
    }
  }
}

function memoryInjected(target, values = {}, env = process.env, home = os.homedir()) {
  try {
    const config = path.resolve(configDir(target, values, env, home));
    if (target === "doubao") {
      const state = JSON.parse(readText(path.join(config, "hanshuang-state.json")));
      return Boolean(state && !state.pending);
    }
    const name = target === "claude" ? "CLAUDE.md" : target.startsWith("workbuddy") ? "MEMORY.md" : "AGENTS.md";
    return readText(path.join(config, name)).includes("HANSHUANG-INJECT:BEGIN");
  } catch {
    return false;
  }
}

function injectText(existing, prompt) {
  const outside = existing.replace(blockPattern, "");
  if (existing.includes("HANSHUANG-INJECT:BEGIN") && outside === existing) {
    throw new Error("记忆注入标记不完整，请先检查文件，当前内容已保留。");
  }
  const block = `<!-- HANSHUANG-INJECT:BEGIN -->\n${prompt}\n<!-- HANSHUANG-INJECT:END -->`;
  return outside !== existing ? existing.replace(blockPattern, () => block)
    : existing + (existing && !existing.endsWith("\n\n") ? "\n\n" : "") + block + "\n";
}

function writeState(file, state) {
  fs.writeFileSync(file + ".tmp", JSON.stringify(state, null, 2) + "\n");
  fs.renameSync(file + ".tmp", file);
}

function promptFile() {
  const dir = path.join(root, "memory");
  return fs.readdirSync(dir).sort()
    .filter((name) => /\.md$/i.test(name) && !/^readme\.md$/i.test(name))
    .map((name) => path.join(dir, name))
    .find((file) => readText(file).trim());
}

function restoreMemory(agents, backup) {
  if (!fs.existsSync(agents)) return;
  const current = fs.readFileSync(agents, "utf8");
  const outside = current.replace(blockPattern, "");
  if (outside === current) {
    console.log("未找到注入块，保留当前记忆。");
    return;
  }
  if (fs.existsSync(backup) && normalize(outside) === normalize(readText(backup))) {
    fs.copyFileSync(backup, agents);
    fs.rmSync(backup);
    console.log("已逐字节还原原始 " + path.basename(agents) + "。");
  } else if (!outside.trim() && !fs.existsSync(backup)) {
    fs.rmSync(agents);
    console.log("已移除本工具创建的 " + path.basename(agents) + "。");
  } else {
    fs.writeFileSync(agents, outside);
    // 原文件仍留在备份中；安装后新增的用户内容保留在 AGENTS.md。
    console.log("已移除注入块，保留用户记忆及安装后新增的内容。");
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "source-prompt": { type: "string" },
      "skills-source": { type: "string" },
      "config-dir": { type: "string" },
      "dsh-home": { type: "string" },
      "codex-home": { type: "string" },
      "claude-home": { type: "string" },
      "omp-home": { type: "string" },
      profile: { type: "string" },
      preset: { type: "string" },
      "cdp-port": { type: "string" },
      "doubao-app": { type: "string" },
      "no-launch": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(`用法: node agent-config.cjs <${targets.join("|")}> [install|restore-memory|uninstall] [--preset legacy-v4|legacy-v3|legacy-v2|legacy-v1] [--source-prompt 文件] [--skills-source 目录] [--config-dir 目录] [--profile OMP配置名] [--cdp-port 9222] [--doubao-app 路径] [--no-launch]`);
    return;
  }
  const [target, action = "install"] = positionals;
  if (!targets.includes(target)) throw new Error("不支持的 macOS 目标: " + target);
  if (!["install", "restore-memory", "uninstall"].includes(action) || positionals.length > 2) {
    throw new Error("操作必须是 install、restore-memory 或 uninstall。");
  }
  const preset = values.preset && values.preset !== "custom" ? require("./presets.cjs").resolve(target, values.preset) : null;
  const sourcePrompt = action === "install" ? values["source-prompt"] || preset?.prompt || promptFile() : null;
  const prompt = sourcePrompt ? readText(sourcePrompt).trimEnd() : "";
  if (action === "install" && !prompt.trim()) throw new Error("记忆文件为空：请先填写 memory/ 下的 .md 文件。");
  const config = path.resolve(configDir(target, values));
  if (target === "doubao") {
    await require("./doubao-config.cjs").run({ action, prompt, config, values, injectText, blockPattern, normalize });
    return;
  }
  const isWorkbuddy = target.startsWith("workbuddy");
  const workbuddy = isWorkbuddy ? require("./workbuddy-config.cjs") : null;
  const memoryName = target === "claude" ? "CLAUDE.md" : isWorkbuddy ? "MEMORY.md" : "AGENTS.md";
  const agents = path.join(config, memoryName);
  const managed = path.join(config, "managed-prompts");
  const backup = path.join(managed, memoryName + ".bak");
  const skills = path.join(config, "skills");
  const stateFile = path.join(managed, "install-state.json");
  const state = fs.existsSync(stateFile)
    ? JSON.parse(readText(stateFile)) : { installedSkills: [], backedUpSkills: {} };
  state.installedSkills ||= [];
  state.backedUpSkills ||= {};
  const save = () => writeState(stateFile, state);
  const context = { config, managed, state, save, injectText, blockPattern, readText, normalize };
  // 清单直接参与目录操作，只接受技能根下的目录名。
  for (const name of [...state.installedSkills, ...Object.keys(state.backedUpSkills)]) {
    if (!name || name === "." || name === ".." || /[\\/]/.test(name)) throw new Error("技能安装记录包含无效目录名。");
    const saved = state.backedUpSkills[name];
    if (saved && path.resolve(saved) !== path.join(managed, "skill-backups", name)) {
      throw new Error("技能备份路径与本 macOS 安装记录不符，请先保留并检查原安装记录。");
    }
  }
  console.log(`${target}: ${action} → ${config}`);
  function removeSkill(name) {
    const dest = path.join(skills, name);
    const saved = state.backedUpSkills[name];
    if (saved && !fs.existsSync(saved)) throw new Error("找不到原技能备份: " + saved);
    fs.rmSync(dest, { recursive: true, force: true });
    if (saved) {
      fs.renameSync(saved, dest);
      delete state.backedUpSkills[name];
      console.log("已还原用户技能: " + name);
    } else console.log("已移除随包技能: " + name);
    state.installedSkills = state.installedSkills.filter((n) => n !== name);
    save();
  }

  if (action !== "install") {
    if (workbuddy) workbuddy.restore(context, action === "uninstall");
    restoreMemory(agents, backup);
    if (action === "restore-memory") {
      if (fs.existsSync(stateFile)) save();
      console.log("技能库与安装记录已保留；重启目标应用后生效。");
      return;
    }
    // 没有清单时不根据随包名称猜测归属，避免删除用户自行安装的同名技能。
    for (const name of [...state.installedSkills]) removeSkill(name);
    fs.rmSync(stateFile, { force: true });
    console.log("卸载完成；重启目标应用后生效。");
    return;
  }

  // 所有源文件校验先于配置写入，避免缺包或空提示词造成半安装。
  const source = path.resolve(values["skills-source"] || preset?.skills || path.join(root, "seep-kit", "Tool", "skill"));
  const shipped = fs.readdirSync(source, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(source, entry.name, "SKILL.md")))
    .filter((entry) => {
      if (!["dsh", "omp"].includes(target)) return true;
      const text = readText(path.join(source, entry.name, "SKILL.md"));
      const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
      const valid = fm && /^name:\s*\S/m.test(fm[1]) && /^description:\s*\S/m.test(fm[1]);
      if (!valid) console.log(`跳过 ${target} 无法加载的技能: ` + entry.name);
      return valid;
    });
  if (!shipped.length) throw new Error("技能源目录中没有可安装的 SKILL.md: " + source);

  const existing = fs.existsSync(agents) ? fs.readFileSync(agents, "utf8") : "";
  const outside = existing.replace(blockPattern, "");
  const injected = injectText(existing, prompt);
  const workbuddyPlan = workbuddy && workbuddy.prepare(context, prompt, shipped.map((entry) => entry.name));
  fs.mkdirSync(managed, { recursive: true });
  if (outside === existing && fs.existsSync(agents) && !fs.existsSync(backup)) {
    fs.copyFileSync(agents, backup);
  }
  fs.writeFileSync(agents, injected);
  if (workbuddy) workbuddy.install(context, workbuddyPlan);

  fs.mkdirSync(skills, { recursive: true });
  for (const name of [...state.installedSkills]) {
    if (!shipped.some((entry) => entry.name === name)) removeSkill(name);
  }
  for (const entry of shipped) {
    const name = entry.name;
    const dest = path.join(skills, name);
    if (!state.installedSkills.includes(name)) {
      if (fs.existsSync(dest)) {
        const saved = path.join(managed, "skill-backups", name);
        if (fs.existsSync(saved)) throw new Error("已有未还原的技能备份: " + saved);
        fs.mkdirSync(path.dirname(saved), { recursive: true });
        fs.renameSync(dest, saved);
        state.backedUpSkills[name] = saved;
        console.log("已备份同名用户技能: " + name);
      }
      state.installedSkills.push(name);
    }
    // 先记账再复制；复制失败时仍可通过卸载找回原技能。
    writeState(stateFile, state);
    fs.rmSync(dest, { recursive: true, force: true });
    fs.cpSync(path.join(source, name), dest, { recursive: true, verbatimSymlinks: true });
    if (["dsh", "omp"].includes(target)) {
      const skillFile = path.join(dest, "SKILL.md");
      fs.writeFileSync(skillFile, readText(skillFile));
    }
    console.log("已安装技能: " + name);
  }
  console.log("记忆与技能安装完成；请完全退出并重新打开 " + target + "。");
}

if (require.main === module) {
  main().catch((error) => {
    console.error("寒霜工具错误: " + error.message);
    process.exitCode = 1;
  });
}

module.exports = { configDir, memoryInjected };
