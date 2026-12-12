"use strict";

const path = require("node:path");
const root = path.resolve(__dirname, "../..");
const versions = [
  { id: "legacy-v4", label: "1.1 · V4", file: "寒霜v4.md", description: "旧版常用 V4，搭配 1.1 通用技能库。" },
  { id: "legacy-v3", label: "1.1 · V3", file: "寒霜v3.md", description: "旧版 V3，搭配 1.1 通用技能库。" },
  { id: "legacy-v2", label: "1.1 · V2", file: "寒霜v1.2.md", description: "旧版长提示词 V2，搭配 1.1 通用技能库。" },
  { id: "legacy-v1", label: "1.1 · V1", file: "寒霜-变体B-v3-英文.md", description: "旧版英文 V1，搭配 1.1 通用技能库。" },
];

function list(target) {
  return versions.filter((entry) => {
    if (["claude", "dsh", "doubao"].includes(target)) return ["legacy-v4", "legacy-v3"].includes(entry.id);
    if (target.startsWith("workbuddy")) return entry.id !== "legacy-v1";
    return ["codex", "opencode", "omp"].includes(target);
  }).map((entry) => ({ id: entry.id, label: entry.label, description: target === "doubao" ? "旧版提示词，只写入豆包云端记忆。" : entry.description }));
}

function resolve(target, id, base = root) {
  if (!list(target).some((entry) => entry.id === id)) throw new Error("不支持的提示词预设: " + id);
  const entry = versions.find((item) => item.id === id);
  const file = id === "legacy-v4" && ["claude", "dsh", "doubao"].includes(target) ? "寒霜v4-claude.md" : entry.file;
  return { ...entry, prompt: path.join(base, "legacy", "v1.1", "prompts", file),
    skills: path.join(base, "legacy", "v1.1", "codex-skills-v4") };
}

module.exports = { list, resolve };
