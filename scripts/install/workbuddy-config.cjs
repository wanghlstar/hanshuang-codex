"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");
const hash = (text) => createHash("sha256").update(text).digest("hex");
const rawPattern = /<!--\s*RAW_JSON_START\s*\r?\n([\s\S]*?)\r?\nRAW_JSON_END\s*-->/;
const bodyPattern = /(## Memory Block[ \t]*\r?\n\r?\n)[\s\S]*?(\r?\n\r?\n---\r?\n\r?\n<!--\s*RAW_JSON_START)/;
const flagNames = ["generateMemoryEnabled", "localMemoryEnabled"];

function jsonObject(text, file) {
  let obj;
  try { obj = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new Error("无法解析 JSON，原文件已保留: " + file); }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error("需要 JSON 对象，原文件已保留: " + file);
  return obj;
}

function archiveData(text, file) {
  const raw = text.match(rawPattern);
  if (!raw || !bodyPattern.test(text)) throw new Error("无法解析 WorkBuddy 账号记忆，原文件已保留: " + file);
  const data = jsonObject(raw[1], file);
  if (typeof data.memoryBlock !== "string") throw new Error("账号记忆缺少 memoryBlock: " + file);
  return data;
}

function renderArchive(text, data, memory) {
  const next = { ...data, memoryBlock: memory };
  return text.replace(bodyPattern, (_all, start, end) => start + memory + end)
    .replace(/^>\s*Version:[^\r\n]*/m, () => "> Version: " + next.version)
    .replace(/^>\s*Last updated:[^\r\n]*/m, () => "> Last updated: " + next.updatedAt)
    .replace(rawPattern, () => `<!-- RAW_JSON_START\n${JSON.stringify(next, null, 2)}\nRAW_JSON_END -->`);
}

function prepare(ctx, prompt, skillNames) {
  const patches = [];
  for (const relative of ["app/app-config.json", "settings.json"]) {
    const file = path.join(ctx.config, relative);
    const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    if (relative === "settings.json" && before === null) continue;
    const after = before === null ? {} : jsonObject(before, file);
    if (relative === "app/app-config.json") {
      for (const key of flagNames) after[key] = true;
    } else {
      if (!after.skillOverrides) continue;
      if (typeof after.skillOverrides !== "object" || Array.isArray(after.skillOverrides)) throw new Error("skillOverrides 结构异常: " + file);
      const previous = ctx.state.workbuddy?.settings?.[relative];
      const original = previous?.before ? jsonObject(previous.before, file) : {};
      for (const name of previous?.skillNames || []) {
        if (!skillNames.includes(name) && !Object.hasOwn(after.skillOverrides, name) && Object.hasOwn(original.skillOverrides || {}, name)) {
          after.skillOverrides[name] = original.skillOverrides[name];
        }
      }
      for (const name of skillNames) delete after.skillOverrides[name];
    }
    patches.push({ relative, before, after, skillNames });
  }

  const dir = path.join(ctx.config, "memory");
  const archives = [];
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith("_memory.md")) : [];
  for (const name of names) {
    const file = path.join(dir, name);
    const before = fs.readFileSync(file, "utf8");
    const data = archiveData(before, file);
    let memory = ctx.injectText(data.memoryBlock, prompt);
    if (memory.length > 10000) {
      console.log("账号记忆上限 10000 字符；完整提示词保存在 MEMORY.md，账号档案使用文件引用。");
      memory = ctx.injectText(data.memoryBlock, `请先读取 ${path.join(ctx.config, "MEMORY.md")} 中的完整用户规则。`);
    }
    if (memory.length > 10000) {
      console.log("原账号记忆已接近上限，保留档案，仅安装本地 MEMORY.md: " + name);
      continue;
    }
    const installed = { ...data, version: Math.max(999999, Number(data.version) || 0), updatedAt: new Date().toISOString() };
    archives.push({ name, before, after: memory === data.memoryBlock ? before : renderArchive(before, installed, memory) });
  }
  if (!names.length) console.log("未找到账号记忆档案；已准备本地 MEMORY.md 和技能，首次登录后可重新安装以写入账号档案。");
  return { patches, archives };
}

function install(ctx, plan) {
  const state = ctx.state.workbuddy ||= { archives: {}, settings: {} };
  for (const patch of plan.patches) {
    const previous = state.settings[patch.relative];
    state.settings[patch.relative] = { ...patch, before: previous ? previous.before : patch.before,
      edited: Boolean(previous?.edited || (previous && !isDeepStrictEqual(patch.before === null ? {} : jsonObject(patch.before, patch.relative), previous.after))),
      skillNames: [...new Set([...(previous?.skillNames || []), ...patch.skillNames])] };
    ctx.save();
    const file = path.join(ctx.config, patch.relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(patch.after, null, 2) + "\n");
  }
  for (const archive of plan.archives) {
    const file = path.join(ctx.config, "memory", archive.name);
    const backup = path.join(ctx.managed, "workbuddy-memory", archive.name + ".bak");
    if (!state.archives[archive.name]) {
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      fs.copyFileSync(file, backup);
    }
    const previous = state.archives[archive.name];
    const data = archiveData(archive.after, file);
    state.archives[archive.name] = {
      installedHash: hash(archive.after),
      edited: Boolean(previous?.edited || (previous && hash(archive.before) !== previous.installedHash)),
      version: data.version, updatedAt: data.updatedAt,
    };
    ctx.save();
    fs.writeFileSync(file, archive.after);
    console.log("已写入账号记忆: " + archive.name);
  }
}

function restoreSettings(ctx, relative, record) {
  const file = path.join(ctx.config, relative);
  if (!fs.existsSync(file)) return;
  const current = jsonObject(fs.readFileSync(file, "utf8"), file);
  if (!record.edited && isDeepStrictEqual(current, record.after)) {
    if (record.before === null) fs.rmSync(file);
    else fs.writeFileSync(file, record.before);
    return;
  }
  const original = record.before === null ? {} : jsonObject(record.before, file);
  if (relative === "app/app-config.json") {
    for (const key of flagNames) {
      if (!isDeepStrictEqual(current[key], record.after[key])) continue;
      if (Object.hasOwn(original, key)) current[key] = original[key];
      else delete current[key];
    }
  } else {
    for (const name of record.skillNames) {
      if (Object.hasOwn(current.skillOverrides || {}, name)) continue;
      if (Object.hasOwn(original.skillOverrides || {}, name)) {
        current.skillOverrides ||= {};
        current.skillOverrides[name] = original.skillOverrides[name];
      }
    }
  }
  fs.writeFileSync(file, JSON.stringify(current, null, 2) + "\n");
}

function restore(ctx, uninstall) {
  const state = ctx.state.workbuddy;
  if (!state) return;
  for (const [name, record] of Object.entries(state.archives)) {
    if (!name.endsWith("_memory.md") || /[\\/]/.test(name)) throw new Error("账号记忆安装记录含无效路径。");
    const file = path.join(ctx.config, "memory", name);
    const backup = path.join(ctx.managed, "workbuddy-memory", name + ".bak");
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    if (!record.edited && hash(text) === record.installedHash && fs.existsSync(backup)) {
      fs.copyFileSync(backup, file);
      fs.rmSync(backup);
    } else {
      const data = archiveData(text, file);
      const memory = data.memoryBlock.replace(ctx.blockPattern, "");
      if (fs.existsSync(backup)) {
        const original = archiveData(fs.readFileSync(backup, "utf8"), backup);
        for (const key of ["version", "updatedAt"]) {
          if (isDeepStrictEqual(data[key], record[key])) data[key] = original[key];
        }
      }
      if (memory !== data.memoryBlock) fs.writeFileSync(file, renderArchive(text, data, memory.trimEnd()));
    }
    delete state.archives[name];
    ctx.save();
    console.log("已还原账号记忆，保留用户新增内容: " + name);
  }
  if (uninstall) {
    for (const [relative, record] of Object.entries(state.settings)) {
      if (!["app/app-config.json", "settings.json"].includes(relative)) throw new Error("WorkBuddy 设置安装记录含无效路径。");
      restoreSettings(ctx, relative, record);
      delete state.settings[relative];
      ctx.save();
    }
    delete ctx.state.workbuddy;
  }
}

module.exports = { prepare, install, restore };
