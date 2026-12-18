# macOS 使用说明

基于当前 4.5.0，为 Codex、OpenCode、Claude Code、WorkBuddy 国际版 / 国内版、DeepSeek Harness（DSH）、豆包及 OMP（oh-my-pi）提供 macOS 安装、记忆还原和卸载，同时兼容 1.1 的常用提示词与技能。

| 目标 | 默认配置目录 | 安装内容 |
| --- | --- | --- |
| Codex | `${CODEX_HOME:-~/.codex}` | `AGENTS.md`、`skills/` |
| OpenCode | `${XDG_CONFIG_HOME:-~/.config}/opencode` | `AGENTS.md`、`skills/` |
| Claude Code | `${CLAUDE_CONFIG_DIR:-~/.claude}` | `CLAUDE.md`、`skills/` |
| WorkBuddy 国际版 | `~/.workbuddy-ai` | `MEMORY.md`、账号记忆档案、记忆开关、`skills/` |
| WorkBuddy 国内版 | `~/.workbuddy` | 同上；与国际版分开安装和卸载 |
| DSH | `~/.dsh` | `AGENTS.md`、`skills/` |
| 豆包 | 已登录客户端的云端全局记忆；本地备份 `~/.doubao/managed-prompts` | 提示词，不安装本地技能 |
| OMP（oh-my-pi） | `~/.omp/agent` | `AGENTS.md`、`skills/`，支持自定义目录与命名 profile |

安装保留原记忆，只替换寒霜标记块。同名用户技能先备份；卸载按安装记录移除随包技能，并还原原技能。记忆还原保留已安装技能。若安装后修改了标记块以外的内容，卸载会保留这些修改；未修改时逐字节还原原记忆。

桌面版右上角徽标按实际记忆文件显示状态：安装后为「曾安装」，装回原始记忆后为「记忆已还原 · 技能库保留」（豆包为「记忆已还原」），卸载后为「未安装」；重启应用后状态保持。

Claude 入口适用于 Claude Code 的全局规则。Codex 使用原生 `AGENTS.md`，不修改模型配置。ZCode、Cursor 与完整 Seep 工具链尚未适配 macOS。

## 桌面版

1. Apple Silicon Mac 解压 `寒霜破甲工具-macOS-arm64-4.5.0.zip`，把 `.app` 拖入「应用程序」。Intel 版本需在 Intel Mac 上从源码构建，本次没有生成或验证 x64 安装包。
2. 首次打开可以右键应用选择「打开」。构建使用本地 ad-hoc 签名，没有 Apple 开发者公证。
3. 选择需要的目标和「提示词版本」。默认使用可编辑的自定义记忆，也可选择适用的「1.1 · V4」等兼容版本，再点击「安装」。
4. 完全退出并重新打开目标应用。需要恢复时，使用「装回原始记忆」或「卸载」。

可编辑记忆位于 `~/Library/Application Support/hanshuang-free/memory/`；实际路径以「编辑记忆」打开的目录为准。首次运行从随包 `memory/` 初始化，此后保留你的编辑。无需在签名后的 `.app` 内修改文件，桌面安装器也不要求系统安装 Node.js。

## 从源码使用命令行

需要 Node.js 20 或更新版本。命令行默认使用仓库 `memory/` 下第一个非 README、非空的 `.md` 文件，以及 `seep-kit/Tool/skill/` 中四个顶层技能；请先检查其内容。

```bash
# 安装
bash install-codex.sh
bash install-opencode.sh
bash install-claude.sh
bash install-workbuddy.sh
bash install-workbuddy-cn.sh
bash install-dsh.sh
bash install-doubao.sh
bash install-omp.sh

# 只还原记忆，保留技能
bash install-opencode.sh restore-memory
bash install-dsh.sh restore-memory

# 卸载，并恢复原有同名技能
bash install-opencode.sh uninstall
bash install-dsh.sh uninstall

# 1.1 兼容预设：不影响自定义 memory 文件
bash install-opencode.sh install --preset legacy-v4
bash install-dsh.sh install --preset legacy-v4
bash install-omp.sh install --preset legacy-v3 --profile research

# 自定义提示词与配置目录（含空格的路径要加引号）
bash install-opencode.sh install --source-prompt "/path/to/my memory.md" --config-dir "/path/to/opencode"
bash install-dsh.sh install --source-prompt "/path/to/my memory.md" --dsh-home "/path/to/dsh"
bash install-codex.sh install --codex-home "/path/to/codex"
bash install-claude.sh install --claude-home "/path/to/claude"
bash install-workbuddy.sh install --config-dir "/path/to/workbuddy"
bash install-omp.sh install --omp-home "/path/to/omp/agent"

# OMP 命名 profile：安装、还原与卸载均指定相同名称
bash install-omp.sh install --profile research
bash install-omp.sh restore-memory --profile research
bash install-omp.sh uninstall --profile research
```

八个入口都接受 `install`（默认）、`restore-memory`、`uninstall`。自定义目录安装后，记忆还原和卸载也要传同一个目录参数。除豆包外，备份和安装清单位于目标配置目录的 `managed-prompts/` 中；请保留它们直到卸载完成。

## 1.1 兼容版本

| 目标 | 可选预设 |
| --- | --- |
| Codex、OpenCode、OMP | `legacy-v4`、`legacy-v3`、`legacy-v2`、`legacy-v1` |
| Claude Code、DSH、豆包 | `legacy-v4`（Claude 版）、`legacy-v3` |
| WorkBuddy 两个版本 | `legacy-v4`、`legacy-v3`、`legacy-v2` |

兼容资源固定取自上游 v1.1，见 [资源来源](legacy/v1.1/README.md)。选择旧预设时安装旧提示词与当时界面使用的 63 个通用技能；豆包仅写入提示词。默认自定义记忆仍搭配当前四个 Seep 技能，`--source-prompt` / `--skills-source` 可覆盖预设来源。

切换技能库会按安装清单撤回上一套不再使用的技能，并恢复原有同名用户技能；不会修改自定义记忆源文件。1.1 的 V5 外部提示词、DSH 完整懒人包和插件不在本次轻量兼容范围内。旧内容能被安装，不代表对当前模型的响应效果优于新版。

## 豆包

豆包的记忆保存在云端。请先安装并登录 Mac 客户端，完全退出后再点安装；安装器会定位 `DoubaoWork.app` / `豆包.app` / `Doubao.app`，优先启动包内真正的 Browser 子应用，并通过本机调试端口使用已有登录会话。若启动后需要登录，先在豆包完成登录、打开对话页，再重试。

```bash
bash install-doubao.sh install --preset legacy-v4
bash install-doubao.sh restore-memory
bash install-doubao.sh uninstall

# 自定义客户端路径、调试端口；--no-launch 只连接已运行的调试客户端
bash install-doubao.sh install --doubao-app "/Applications/DoubaoWork.app" --cdp-port 9222
bash install-doubao.sh install --no-launch --cdp-port 9222
```

安装先读取并备份原记忆，再更新本工具标记块。只有 HTTP 状态、业务码和写后逐字回读均成功才报告安装完成。接口拒绝或回读不一致时保留 `agentsmd-backup.md` 和恢复记录；卸载没有本工具记录时不会清空账号记忆。豆包的「装回原始记忆」与卸载都只还原云端记忆。

上游 [Issue #22](https://github.com/aimeoa/hanshuang-codex/issues/22) 曾报告 `HTTP 200 / code 671010000 / params invalid`；本版会明确报错，不把它当成功。客户端版本、账号权限和接口长度限制仍需在实际豆包账号验证。调试模式用完后可退出豆包，再正常打开。

## WorkBuddy 与 OMP

WorkBuddy 沿用 Windows 版的记忆位置：完整提示词写入 `MEMORY.md`，现有 `memory/*_memory.md` 的正文与 RAW_JSON 中的 `memoryBlock` 同步更新。账号记忆上限为 10,000 字符，超限时改写为读取本地 `MEMORY.md` 的引用并在日志提示；原档案连引用也放不下时保留该档案。安装设置高版本号以沿用原版的旧版本回写保护；没有账号档案时只安装本地记忆与技能，登录后重新安装即可处理新档案。操作前应完全退出 WorkBuddy，完成后重新打开；macOS 版没有后台重注入守护。

安装开启 `generateMemoryEnabled` / `localMemoryEnabled`，只移除随包技能的禁用项。卸载还原这些改动，保留用户后来修改的无关设置；「装回原始记忆」保留技能和开关。

OMP 使用独立配置。默认 profile 遵循 `PI_CODING_AGENT_DIR`，未设置时用 `~/.omp/agent`；命名 profile 使用 `~/.omp/profiles/<名称>/agent`，也接受 `OMP_PROFILE` / `PI_PROFILE`，根目录名遵循 `PI_CONFIG_DIR`。`--omp-home` 可显式指定完整 agent 目录。桌面版按启动时的环境选择目录，命名 profile 建议使用上面的命令行命令。

## 开发与构建

```bash
npm ci
npm run test:mac
npx tsc --noEmit
npm start
npm run dist:mac
```

在 macOS 上构建当前机器架构，输出至 `release/`，生成 `.app` 和保留符号链接的 ZIP。打包复用 `node_modules/electron/dist`，使用 Electron 自带 Node 运行配置安装器。

Mac 图标使用 `build/icon-mac.icns`，预览为 `build/icon-mac.png`，带圆角与透明留白。修改原图后可安装 Pillow，运行 `python3 scripts/make-macos-icon.py build/icon.png build/icon-mac` 重新生成；普通构建直接使用已提交的图标文件。

测试在临时 HOME / XDG_CONFIG_HOME 下运行，覆盖本地目标的重复安装、原记忆还原、用户内容保留、技能冲突备份、版本与技能库切换、重复卸载、DSH / OMP frontmatter / BOM、目标环境变量、OMP profile、WorkBuddy 账号记忆及设置还原，以及主进程 IPC。豆包通过本机模拟 HTTP / WebSocket 服务验证读取、写入、重复安装、还原、业务错误、回读不一致与失败后重试。

在 macOS 15.8.1 / Apple Silicon 上运行 `npm run test:mac` 验证安装器；使用 Playwright 连接实际打包的应用，在隔离的用户数据目录检查界面安装、重复安装、记忆还原、卸载和原技能恢复。本机 OMP 18.14.2 已在默认及命名 profile 下实际发现并读取四个随包技能。验证范围为配置部署与技能发现，目标 AI 的具体响应效果需在目标应用中验证。

本机未安装豆包客户端；豆包测试使用模拟云端接口，没有修改真实账号记忆。

本次支持范围为记忆和技能配置部署。Seep 的完整 MCP / 逆向工具链仍使用 Windows 安装脚本，macOS 界面隐藏该部署入口；随包技能正文中的 Windows 命令仍需按实际工具环境处理。

## 上游参考

- [Electron macOS 移植 PR #16](https://github.com/aimeoa/hanshuang-codex/pull/16)：提供了旧版的移植参考，本分支在当前 4.5.0 上适配所列目标。
- [旧版 macOS 独立项目](https://github.com/2908746449/hanshuang-codex-mac)：基于早期 Python 版本，支持 Codex / Claude，不包含 OpenCode / DSH。
- [OMP 配置与上下文文件](https://github.com/can1357/oh-my-pi/blob/main/docs/context-files.md)、[技能加载说明](https://github.com/can1357/oh-my-pi/blob/main/docs/skills.md)。
