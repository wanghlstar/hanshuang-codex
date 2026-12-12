# macOS OpenCode / DSH Implementation Plan

**Goal:** 在当前 4.5.0 上提供 OpenCode、DeepSeek Harness 的 macOS 安装、记忆还原、卸载与可运行的桌面包。

**Architecture:** 两个目标共用 Node.js 安装器；命令行使用 Node，Electron 使用自身的 Node 运行时。OpenCode 遵循 XDG_CONFIG_HOME，DSH 默认 ~/.dsh。记忆以带标记的块写入，原文件和同名技能先备份，卸载只处理安装记录中的技能。macOS 界面只展示这两个支持的目标。

**Tech Stack:** Node.js 内置 fs / child_process / test，Electron 33，React / TypeScript，electron-builder。

## 1. 配置安装器

- 新建 `scripts/install/agent-config.cjs`、`install-opencode.sh`、`install-dsh.sh`。
- 新建 `scripts/test-macos-install.cjs`，先执行 `node --test scripts/test-macos-install.cjs` 确认缺少功能的失败，再实现安装器。
- 用临时 HOME / XDG_CONFIG_HOME 测试两个目标的安装、重复安装、记忆还原、卸载及重复卸载。
- 检查原记忆逐字节还原、安装后新增内容保留、用户技能保护、同名技能备份还原、DSH 的 BOM / frontmatter 和带空格的路径。

## 2. 桌面集成

- 修改 `electron/main.cjs` 的 macOS 分发：使用 Electron 自带 Node 执行安装器，支持进程组终止、原生菜单和合适的托盘尺寸。
- 修改 `electron/preload.cjs`、`src/lib/hs.ts`、`src/App.tsx`、`src/data/targets.ts`：macOS 只展示 OpenCode / DSH，隐藏未适配的 Seep 部署及 Codex 技能管理。
- macOS 的可编辑记忆放入应用用户数据目录，提供打开记忆目录入口，避免编辑签名后的 .app。
- 在隔离目录验证 IPC 的安装 / 还原 / 卸载及未知目标拦截。

## 3. 构建与说明

- 修改 `scripts/build.mjs`、`scripts/after-pack.js`、`package.json`，macOS 输出按架构命名的 .app ZIP，只携带安装器、记忆和现有技能库。
- 增补 `README-macOS.md`，说明两目标支持范围、配置路径、CLI / 桌面使用和上游参考；Seep 的完整 MCP / 工具链部署未包含在本次范围内。
- 执行安装器测试、TypeScript 检查、前端构建、原生 arm64 打包；对实际产物执行启动与签名检查。

所有安装测试使用临时目录，不运行真实 OpenCode / DSH 配置部署。
