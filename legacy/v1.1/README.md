# 1.1 兼容资源

资源逐文件取自上游 [v1.1](https://github.com/aimeoa/hanshuang-codex/tree/8916b4476482f86cab35032f35a93a574b57daca)，固定提交 `8916b4476482f86cab35032f35a93a574b57daca`。导入时校验原始 Git blob SHA-1，未改写提示词或技能正文。

- `prompts/`：V1、V2、V3、V4 与 Claude V4 共五份原始提示词。
- `codex-skills-v4/`：1.1 桌面版通用技能库，63 个顶层技能，包含原附属文档和脚本。资源只复制到所选目标的技能目录，不执行其中的脚本。

自定义记忆继续搭配当前 Seep 技能库。选择 1.1 预设时使用这里的通用技能库；豆包只安装提示词。DSH / OMP 安装时验证 frontmatter 并去掉 SKILL.md 的 UTF-8 BOM。

这是旧版内容兼容，不包括 V5 外部包、DSH 完整懒人包和额外插件，也不保证旧提示词在当前模型上的响应效果。
