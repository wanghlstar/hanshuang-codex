# macOS Codex / Claude / WorkBuddy / OMP

**Goal:** 恢复用户需要的原 Windows 目标在 Mac 上的安装入口，并增加 oh-my-pi（OMP）。

**Architecture:** 沿用共用 Node 安装器和现有备份 / 还原流程；按目标选择原生规则文件。WorkBuddy 单独处理账号记忆与设置，OMP 遵循自己的 agent 目录和 profile。

1. 扩展隔离目录行为测试，覆盖七个目标的安装、重复安装、记忆还原和卸载。
2. Codex 写 CODEX_HOME/AGENTS.md，Claude 写 CLAUDE_CONFIG_DIR/CLAUDE.md；保留用户模型配置。
3. WorkBuddy 国际 / 国内版分别写 ~/.workbuddy-ai 和 ~/.workbuddy。保留 MEMORY.md 和账号档案原内容，只替换标记块；启用记忆及随包技能，卸载恢复开关和原技能。超过账号 10000 字符限制时使用本地完整 MEMORY.md 的引用。
4. OMP 写 ~/.omp/agent/AGENTS.md 与 skills，支持 PI_CODING_AGENT_DIR、自定义根目录和命名 profile；用本机 OMP 在沙箱核对实际技能发现。
5. 更新 Mac 界面、shell 入口与文档，重建应用并在临时 HOME / XDG / user-data-dir 中实测全部入口。
6. 检查提交内容，提交并推送到已授权的 mac 分支。
