# Nacha 协作约定

创作或检查 CoC7 草稿时，使用 [coc-module-editor](.agents/skills/coc-module-editor/SKILL.md)。只询问下一步时用只读的 `next`。开发编辑器或运行测试时，使用合成数据，避免改动作者的草稿和资料。

## 修改编辑工具

- DSH 原生工具可以使用已分享的窗口。外部 MCP 只访问已保存的草稿，故事板读写使用 `module_id` 和快照返回的 `view`。修改共享工具时，检查两端公布的参数与实际能力是否一致。
- 用内存工作区验证修改，覆盖版本冲突和删除确认等受影响的约束。验证 MCP 与原生工具时，在仓库根目录运行 `node --import tsx --test editor/tests/mcp.test.mjs editor/tests/native-tools.test.mjs`。完整测试依赖生成的插件文件，运行 `npm run build` 后再执行 `npm test`。
