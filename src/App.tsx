import { useCallback, useEffect, useMemo, useState } from "react";

import {
  APP_NAME,
  APP_VERSION,
  TARGETS,
  IS_MAC,
  DISCLAIMER_TEXT,
  DISCLAIMER_TITLE,
  QQ_LINK,
  RELAY_LINK,
  HELP_LINK,
} from "./data/targets";
import {
  hs,
  type InstalledMap,
  type MemoryPrompt,
  type PromptPreset,
  type SeepState,
  type Skill,
} from "./lib/hs";
import { cx } from "./lib/cx";
import {
  IconBookOpen,
  IconBot,
  IconChat,
  IconCheck,
  IconCircleAlert,
  IconCode,
  IconDatabase,
  IconGlobe,
  IconHelp,
  IconListChecks,
  IconSparkles,
  IconTerminal,
  IconUser,
  IconWorkflow,
} from "./components/icons";
import brandMark from "./assets/brand.png";
import { InstallPage } from "./pages/InstallPage";
import { SeepPage } from "./pages/SeepPage";
import { SkillsPage } from "./pages/SkillsPage";
import { TutorialPage } from "./pages/TutorialPage";
import { ProfilePage } from "./pages/ProfilePage";

type ViewId = string; // target id | "skills" | "tutorial" | "profile"
export type StatusLevel = "idle" | "busy" | "ok" | "err";

/** 每个目标一个图标，全部取自 PI-Desktop 的 icons.tsx。 */
const TARGET_ICONS: Record<string, typeof IconSparkles> = {
  codex: IconSparkles,
  zcode: IconTerminal,
  cursor: IconCode,
  opencode: IconWorkflow,
  claude: IconBot,
  workbuddy: IconGlobe,
  "workbuddy-cn": IconGlobe,
  dsh: IconDatabase,
  omp: IconTerminal,
  doubao: IconChat,
};

export function App() {
  const [consent, setConsent] = useState(false);
  const [view, setView] = useState<ViewId>(TARGETS[0].id);
  const [installed, setInstalled] = useState<InstalledMap>({});
  const [restored, setRestored] = useState<InstalledMap>({});
  const [skills, setSkills] = useState<Skill[]>([]);
  const [memory, setMemory] = useState<MemoryPrompt>(null);
  const [presets, setPresets] = useState<PromptPreset[]>([]);
  const [selectedPresets, setSelectedPresets] = useState<Record<string, string>>({});
  const [seep, setSeep] = useState<SeepState>({ kit: false, installed: false, version: "" });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("就绪");
  const [level, setLevel] = useState<StatusLevel>("idle");
  const [logText, setLogText] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [toastLevel, setToastLevel] = useState<"success" | "error">("success");

  // 窗口标题跟随变体（免费版 / 付费版 Pro）
  useEffect(() => {
    document.title = APP_NAME;
  }, []);

  useEffect(() => {
    hs.state().then((s) => {
      setInstalled(s.installed || {});
      setRestored(s.restored || {});
    });
    if (!IS_MAC) hs.listSkills().then(setSkills);
    hs.memory().then(setMemory);
    if (!IS_MAC) hs.seepState().then(setSeep);
    const refreshMemory = () => hs.memory().then(setMemory);
    window.addEventListener("focus", refreshMemory);
    return () => window.removeEventListener("focus", refreshMemory);
  }, []);

  useEffect(() => {
    let active = true;
    setPresets([]);
    if (IS_MAC) hs.presets(view).then((items) => { if (active) setPresets(items); });
    return () => { active = false; };
  }, [view]);

  useEffect(() => {
    const offLog = hs.onLog((p) => setLogText((prev) => (prev + p.text).slice(-20000)));
    const offStatus = hs.onStatus((p) => {
      setBusy(p.state === "running");
      setStatus(p.label);
      setLevel(p.state === "running" ? "busy" : "idle");
    });
    const offNotify = hs.onNotify((p) => setToast(p.text));
    return () => {
      offLog();
      offStatus();
      offNotify();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(t);
  }, [toast]);

  const reloadSkills = useCallback(() => {
    if (!IS_MAC) hs.listSkills().then(setSkills);
  }, []);

  const runUninstall = useCallback(async (targetId: string) => {
    setLogText("");
    setStatus("正在卸载 …");
    setLevel("busy");
    setBusy(true);
    const res = await hs.uninstall(targetId);
    setInstalled(res.installed || {});
    setRestored(res.restored || {});
    setStatus(res.ok ? targetId === "doubao" ? "已卸载 · 云端记忆已处理" : "已卸载 · 技能已一并清除" : "卸载失败（退出码 " + res.code + "）");
    setLevel(res.ok ? "ok" : "err");
    setBusy(false);
    reloadSkills();
  }, [reloadSkills]);

  // 安装：提示词取 memory/ 里 user 自己填的那份，技能库取随包的 Seep 工作台
  const runInstall = useCallback(async (targetId: string) => {
    setLogText("");
    setStatus("正在安装 …");
    setLevel("busy");
    setBusy(true);
    const res = await hs.install(targetId, selectedPresets[targetId] || "custom");
    setInstalled(res.installed || {});
    setRestored(res.restored || {});
    if (res.ok) {
      setStatus(targetId === "doubao" ? "已安装 · 云端记忆已写入并回读验证" : "已安装 · 提示词与技能库已写入");
      setLevel("ok");
    } else {
      setStatus("安装失败（退出码 " + res.code + "）");
      setLevel("err");
      const reason = res.error || res.out || "";
      if (reason.includes("记忆文件为空")) {
        setToastLevel("error");
        setToast("记忆文件为空：请先把提示词粘进 memory 目录下的 .md 文件");
      }
    }
    setBusy(false);
    reloadSkills();
  }, [reloadSkills, selectedPresets]);

  /** Seep 工作台三个动作共用：装 / 卸 / 自检，结束后刷新状态。 */
  const runSeep = useCallback(
    async (action: "install" | "uninstall" | "verify") => {
      setLogText("");
      const label = { install: "正在部署 Seep 工作台 …", uninstall: "正在卸载 Seep 工作台 …", verify: "正在自检 …" }[action];
      setStatus(label);
      setLevel("busy");
      setBusy(true);
      const res =
        action === "install"
          ? await hs.seepInstall()
          : action === "uninstall"
            ? await hs.seepUninstall()
            : await hs.seepVerify();
      if (res.ok) {
        setStatus(
          action === "install" ? "Seep 工作台已部署" : action === "uninstall" ? "Seep 工作台已卸载" : "自检完成",
        );
        setLevel("ok");
      } else {
        setStatus((action === "verify" ? "自检失败" : action === "install" ? "部署失败" : "卸载失败") + "（退出码 " + res.code + "）");
        setLevel("err");
      }
      setBusy(false);
      hs.seepState().then(setSeep);
      reloadSkills();
    },
    [reloadSkills],
  );

  // 装回原始记忆：只把安装前的记忆换回来，技能库保留（仅 WorkBuddy 有这个按钮）
  const runRestoreMemory = useCallback(async (targetId: string) => {
    setLogText("");
    setStatus("正在装回原始记忆 …");
    setLevel("busy");
    setBusy(true);
    const res = await hs.restoreMemory(targetId);
    setInstalled(res.installed || {});
    setRestored(res.restored || {});
    setStatus(res.ok ? targetId === "doubao" ? "原始记忆已装回 · 云端已处理" : "原始记忆已装回 · 技能库保留" : "装回失败（退出码 " + res.code + "）");
    setLevel(res.ok ? "ok" : "err");
    setBusy(false);
  }, []);

  const runRestart = useCallback(async () => {
    setStatus("正在重启 Codex …");
    setLevel("busy");
    const res = await hs.restartCodex();
    if (res.ok) {
      setStatus("Codex 已重启");
      setLevel("ok");
    } else {
      setStatus("重启失败：" + (res.error || "未知错误"));
      setLevel("err");
    }
  }, []);

  const saveSkills = useCallback(
    async (disabled: string[]) => {
      const res = await hs.saveSkills(disabled);
      if (res.ok) {
        setStatus("Skills 配置已保存 — 重启 Codex 生效");
        setLevel("ok");
        // Skills 页看不到底部状态行，补一个全局提示
        setToastLevel("success");
        setToast("Skills 配置已保存 · 重启 Codex 生效");
        reloadSkills();
      } else {
        setStatus("保存失败：" + (res.error || "无法写入 config.toml"));
        setLevel("err");
        setToastLevel("error");
        setToast("保存失败：" + (res.error || "无法写入 config.toml"));
      }
    },
    [reloadSkills],
  );

  const current = useMemo(() => TARGETS.find((t) => t.id === view), [view]);
  // hs.openQQ 是通用的 http(s) 外链桥（主进程走 shell.openExternal），中转站链接复用同一通道。
  const openLink = (url: string) => hs.openQQ(url);
  const openQQ = () => openLink(QQ_LINK);
  const openRelay = () => openLink(RELAY_LINK);
  const openHelp = () => openLink(HELP_LINK);

  const navItem = (id: ViewId, label: string, Icon: typeof IconSparkles) => (
    <button
      key={id}
      type="button"
      className={cx("settings-nav-item", view === id && "active")}
      onClick={() => setView(id)}
    >
      <span className="settings-nav-icon">
        <Icon size={16} />
      </span>
      <span className="settings-nav-label">{label}</span>
    </button>
  );

  return (
    <div className="app-shell settings-mode">
      <div className="settings-shell-full">
        <nav className="settings-nav">
          <div className="settings-nav-top">
            <div className="app-brand">
              <img className="app-brand-mark" src={brandMark} alt="" aria-hidden="true" draggable={false} />
              <div className="app-brand-copy">
                <div className="app-brand-name">{APP_NAME}</div>
                <div className="app-brand-meta">{"v" + APP_VERSION}</div>
              </div>
            </div>
          </div>

          <div className="settings-nav-scroll">
            <div className="settings-nav-group">
              <div className="settings-nav-group-label">破甲目标</div>
              {TARGETS.map((t) => navItem(t.id, t.nav, TARGET_ICONS[t.id] || IconSparkles))}
            </div>
            <div className="settings-nav-group">
              <div className="settings-nav-group-label">工具</div>
              {!IS_MAC && navItem("seep", "Seep 逆向工作台", IconDatabase)}
              {!IS_MAC && navItem("skills", "Skills 管理", IconListChecks)}
              {navItem("tutorial", "使用教程", IconBookOpen)}
              {/* 与个人中心那张 QQ 卡片同一个链接，点开直接进群 */}
              <button type="button" className="settings-nav-item" onClick={openQQ}>
                <span className="settings-nav-icon">
                  <IconChat size={16} />
                </span>
                <span className="settings-nav-label">加入QQ群</span>
              </button>
              {/* 点击直接用系统浏览器打开中转站注册页 */}
              <button type="button" className="settings-nav-item" onClick={openRelay}>
                <span className="settings-nav-icon">
                  <IconGlobe size={16} />
                </span>
                <span className="settings-nav-label">满血中转站</span>
              </button>
              {/* 不会用点这里：直接跳 QQ 群 */}
              <button type="button" className="settings-nav-item" onClick={openHelp}>
                <span className="settings-nav-icon">
                  <IconHelp size={16} />
                </span>
                <span className="settings-nav-label">不会用点这里</span>
              </button>
            </div>
          </div>

          <div className="app-nav-foot">
            <button
              type="button"
              className={cx("settings-nav-item", view === "profile" && "active")}
              onClick={() => setView("profile")}
            >
              <span className="settings-nav-icon">
                <IconUser size={16} />
              </span>
              <span className="settings-nav-label">个人中心</span>
            </button>
          </div>
        </nav>

        <div className="settings-content">
          <div className="settings-content-inner">
            {current && (
              <InstallPage
                key={current.id}
                target={current}
                installed={installed[current.id]}
                restored={Boolean(restored[current.id])}
                memory={memory}
                presets={presets}
                presetId={selectedPresets[current.id] || "custom"}
                onSelectPreset={(id) => setSelectedPresets((previous) => ({ ...previous, [current.id]: id }))}
                busy={busy}
                status={status}
                level={level}
                logText={logText}
                onInstall={() => runInstall(current.id)}
                onUninstall={() => runUninstall(current.id)}
                onRestoreMemory={() => runRestoreMemory(current.id)}
                onRestart={runRestart}
              />
            )}
            {view === "seep" && (
              <SeepPage
                seep={seep}
                busy={busy}
                status={status}
                level={level}
                logText={logText}
                onInstall={() => runSeep("install")}
                onVerify={() => runSeep("verify")}
                onUninstall={() => runSeep("uninstall")}
              />
            )}
            {view === "skills" && (
              <SkillsPage skills={skills} onSave={saveSkills} onReload={reloadSkills} />
            )}
            {view === "tutorial" && <TutorialPage />}
            {view === "profile" && (
              <ProfilePage
                version={APP_VERSION}
                status={status}
                level={level}
                onOpenQQ={openQQ}
                onQuit={() => hs.quit()}
              />
            )}
          </div>
        </div>
      </div>

      {toast && (
        <div
          className={cx("toast", toastLevel === "error" ? "toast-error-solid" : "toast-success-solid")}
          onClick={() => setToast(null)}
        >
          {toastLevel === "error" ? <IconCircleAlert size={16} /> : <IconCheck size={16} />}
          <span>{toast}</span>
        </div>
      )}

      {!consent && (
        <div className="overlay">
          <div className="dialog">
            <h2 className="settings-card-heading">{DISCLAIMER_TITLE}</h2>
            <div className="consent-body">{DISCLAIMER_TEXT}</div>
            <div className="app-inline-actions">
              <button type="button" className="btn btn-primary" onClick={() => setConsent(true)}>
                我同意 并接受所有条约
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => hs.quit()}>
                拒绝并退出
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
