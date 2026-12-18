import { IS_MAC, type Target } from "../data/targets";
import type { StatusLevel } from "../App";
import { hs, type MemoryPrompt, type PromptPreset } from "../lib/hs";
import { cx } from "../lib/cx";

type Props = {
  target: Target;
  installed?: string | boolean;
  restored?: boolean;
  memory: MemoryPrompt;
  presets: PromptPreset[];
  presetId: string;
  onSelectPreset: (id: string) => void;
  busy: boolean;
  status: string;
  level: StatusLevel;
  logText: string;
  onInstall: () => void;
  onUninstall: () => void;
  onRestoreMemory: () => void;
  onRestart: () => void;
};

export function InstallPage({
  target,
  installed,
  restored,
  memory,
  presets,
  presetId,
  onSelectPreset,
  busy,
  status,
  level,
  logText,
  onInstall,
  onUninstall,
  onRestoreMemory,
  onRestart,
}: Props) {
  const isInstalled = Boolean(installed);
  const isRestored = isInstalled && Boolean(restored);
  const selected = presets.find((preset) => preset.id === presetId);

  return (
    <>
      <h1 className="settings-section-title">{target.title}</h1>

      <div className="settings-card-block">
        <div className="settings-card-heading-row">
          <div>
            <h2 className="settings-card-heading">版本</h2>
            <p className="settings-card-description">{target.desc}</p>
          </div>
          <span className={cx("badge", isInstalled && !isRestored ? "badge-success" : "badge-neutral")}>
            {isRestored
              ? target.id === "doubao" ? "记忆已还原" : "记忆已还原 · 技能库保留"
              : isInstalled
                ? "曾安装" + (typeof installed === "string" ? " · " + installed : "")
                : "未安装"}
          </span>
        </div>

        {IS_MAC && (
          <div className="settings-row">
            <label className="settings-row-copy" htmlFor="prompt-preset">
              <div className="settings-row-title">提示词版本</div>
              <div className="settings-row-desc">{target.id === "doubao"
                ? "自定义记忆可编辑；1.1 兼容版使用旧提示词，均只写入云端记忆。"
                : "自定义记忆可编辑；1.1 兼容版使用对应的旧提示词与技能库。"}</div>
            </label>
            <select id="prompt-preset" value={presetId} disabled={busy}
              className="btn btn-secondary" onChange={(event) => onSelectPreset(event.target.value)}>
              <option value="custom">自定义记忆 · 当前版</option>
              {presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
            </select>
          </div>
        )}
        <div className="settings-panel">
          <div className="settings-row">
            <span className="settings-row-copy">
              <div className="settings-row-title">
                {selected ? selected.label : memory ? "记忆文件 · " + memory.name : "记忆文件 · 还没填"}
              </div>
              <div className="settings-row-desc">
                {selected ? selected.description : memory
                  ? "已读取 " + memory.chars + (target.id === "doubao" ? " 字；写入云端记忆并回读验证，不安装技能。" : " 字；安装时会连同 Seep 技能库一起写入该目标。")
                  : "点击「编辑记忆」，把提示词粘进打开目录下的 .md 文件（默认「破甲记忆.md」）后再点安装。"}
              </div>
            </span>
          </div>
        </div>

        <div className="app-inline-actions">
          <button type="button" className="btn btn-secondary" disabled={busy || presetId !== "custom"} onClick={() => hs.openMemoryFolder()}>
            编辑记忆
          </button>
          {target.id === "codex" && !IS_MAC && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={onRestart}>
              重启 Codex
            </button>
          )}
          {/* 安装：提示词来自 memory/，技能库来自随包的 Seep 工作台 */}
          <button type="button" className="btn btn-primary" disabled={busy} onClick={onInstall}>
            安装
          </button>
          {/* 装回原始记忆：只把注入的内容还原成原版，技能库保留 */}
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={onRestoreMemory}
          >
            装回原始记忆
          </button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onUninstall}>
            {target.uninstallLabel}
          </button>
        </div>
      </div>

      <div className="settings-card-block">
        <div className="settings-card-heading-row">
          <div>
            <h2 className="settings-card-heading">运行状态</h2>
            <p className="settings-card-description">
              {status}
              {level === "err" ? "（详见下方日志）" : ""}
            </p>
          </div>
        </div>
        {logText ? (
          <div className="panel-card" style={{ padding: "12px 14px" }}>
            <pre className="app-pre">{logText}</pre>
          </div>
        ) : null}
      </div>
    </>
  );
}
