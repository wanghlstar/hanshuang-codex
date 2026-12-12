# macOS：OpenCode / DeepSeek Harness

基于当前 4.5.0，为 OpenCode 和 DeepSeek Harness（DSH）提供 macOS 的记忆 / 技能安装、记忆还原和卸载。macOS 界面只展示这两个目标。

| 目标 | 默认配置目录 | 安装内容 |
| --- | --- | --- |
| OpenCode | `${XDG_CONFIG_HOME:-~/.config}/opencode` | `AGENTS.md`、`skills/` |
| DSH | `~/.dsh` | `AGENTS.md`、`skills/` |

安装保留原 `AGENTS.md`，只替换寒霜标记块。同名用户技能先备份；卸载按安装记录移除随包技能，并还原原技能。记忆还原保留已安装技能。若安装后修改了标记块以外的内容，卸载会保留这些修改；未修改时逐字节还原原记忆。

## 桌面版

1. Apple Silicon Mac 解压 `寒霜破甲工具-macOS-arm64-4.5.0.zip`，把 `.app` 拖入「应用程序」。Intel 版本需在 Intel Mac 上从源码构建，本次没有生成或验证 x64 安装包。
2. 首次打开可以右键应用选择「打开」。构建使用本地 ad-hoc 签名，没有 Apple 开发者公证。
3. 选择 OpenCode 或 DeepSeek Harness，点击「编辑记忆」检查 / 修改提示词，再点击「安装」。
4. 完全退出并重新打开目标应用。需要恢复时，使用「装回原始记忆」或「卸载」。

可编辑记忆位于 `~/Library/Application Support/hanshuang-free/memory/`；实际路径以「编辑记忆」打开的目录为准。首次运行从随包 `memory/` 初始化，此后保留你的编辑。无需在签名后的 `.app` 内修改文件，桌面安装器也不要求系统安装 Node.js。

## 从源码使用命令行

需要 Node.js 20 或更新版本。命令行默认使用仓库 `memory/` 下第一个非 README、非空的 `.md` 文件，以及 `seep-kit/Tool/skill/` 中四个顶层技能；请先检查其内容。

```bash
# 安装
bash install-opencode.sh
bash install-dsh.sh

# 只还原记忆，保留技能
bash install-opencode.sh restore-memory
bash install-dsh.sh restore-memory

# 卸载，并恢复原有同名技能
bash install-opencode.sh uninstall
bash install-dsh.sh uninstall

# 自定义提示词与配置目录（含空格的路径要加引号）
bash install-opencode.sh install --source-prompt "/path/to/my memory.md" --config-dir "/path/to/opencode"
bash install-dsh.sh install --source-prompt "/path/to/my memory.md" --dsh-home "/path/to/dsh"
```

自定义目录安装后，记忆还原和卸载也要传同一个 `--config-dir` 或 `--dsh-home`。备份和安装清单位于目标配置目录的 `managed-prompts/` 中；请保留它们直到卸载完成。

## 开发与构建

```bash
npm ci
npm run test:mac
npx tsc --noEmit
npm start
npm run dist:mac
```

在 macOS 上构建当前机器架构，输出至 `release/`，生成 `.app` 和保留符号链接的 ZIP。打包复用 `node_modules/electron/dist`，使用 Electron 自带 Node 运行配置安装器。

测试在临时 HOME / XDG_CONFIG_HOME 下运行，覆盖重复安装、原记忆还原、用户内容保留、技能冲突备份、重复卸载、DSH frontmatter / BOM，以及主进程 IPC 的两个目标安装 / 还原 / 卸载。

已在 macOS 15.8.1 / Apple Silicon 上通过 14 项自动化测试、TypeScript 检查和应用构建；使用 Playwright 连接实际打包的应用，在隔离的用户数据目录验证了两个目标的界面安装、重复安装、记忆还原、卸载和原技能恢复。验证范围为配置部署，不代表已经验证目标 AI 的具体响应效果。

本次支持范围为记忆和技能配置部署。Seep 的完整 MCP / 逆向工具链仍使用 Windows 安装脚本，macOS 界面隐藏该部署入口；随包技能正文中的 Windows 命令仍需按实际工具环境处理。

## 上游参考

- [Electron macOS 移植 PR #16](https://github.com/aimeoa/hanshuang-codex/pull/16)：提供了旧版其他目标的移植参考，当前这份实现聚焦 4.5.0 的 OpenCode / DSH。
- [旧版 macOS 独立项目](https://github.com/2908746449/hanshuang-codex-mac)：基于早期 Python 版本，支持 Codex / Claude，不包含 OpenCode / DSH。
