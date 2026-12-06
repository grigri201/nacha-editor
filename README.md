<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/grigri201/nacha-editor@main/docs/brand/nacha-gold.png" width="420" alt="Nacha">
</p>

> <p align="center"><em>对岸藏在黑暗里。Nacha 却把灰色的蛛丝一路织了过去，恰好系在巫师门前的第一级石阶上。</em></p>

# Nacha

Nacha 是为 DeepSeek Harness Desktop 开发的 CoC7 模组编辑器。你可以在故事板上手动编辑，或者让 AI 帮你编辑跑团模组，最后将模组导出为 PDF 或带插图的 Markdown。

给调查员写下一条线索后，可以在同一张故事板上安排谁会透露它、何时开口，以及一次失败的检定会把调查引向哪里。用时间轴排练对白和行动，定稿后可导出整本 PDF、分幕 PDF 或带配图的 Markdown。

## 让 AI 安装

把这句话发给能操作本机终端的 AI：

> 请按 https://github.com/grigri201/nacha-editor 的 README 安装或升级 Nacha。优先从 GitHub Releases 的最新 `v*` 版本（不要选 `preview-*`）下载 `nacha-v*.tgz` 保存到长期目录（例如 `~/.dsh/nacha/packages/`）再安装到 DSH Desktop profile；仅在无法获取预构建包时再从源码构建。安装完成后核对 `~/.dsh/profiles/desktop/package.json` 中的 `nacha` 条目，并提醒我完全退出并重启 DSH Desktop 打开「模组编辑器」。

## 安装步骤

Nacha 要求 DSH Desktop `0.2.2` 或更高版本（`engines.dsh` 为 `>=0.2.2`）。安装 DSH Desktop 后，先打开一次以初始化桌面配置。

从旧包 `dsh-solo-trpg-editor` 升级时，先记下原有 MCP 设置，在「插件 → 已安装」卸载旧包，再安装 `nacha` 并重启 DSH Desktop。如原先已启用 MCP，在「插件 → Nacha」恢复开关和端口。新包继续使用现有 Nacha 数据目录。

### 从 DSH Market 安装

市场收录后，在 DSH Desktop 的「插件 → 插件市场」搜索 **Nacha**，核对仓库为 `grigri201/nacha-editor`，选择安装并按桌面提示启用。市场中还搜不到时，可从 GitHub Releases 下载安装包，或按下文从源码安装。

### 已有插件安装包（`.tgz`）

从 GitHub Releases 的最新 **`v*` 版本**（例如 `v0.2.1`，**不要选择 `preview-*` 试玩组件 Release**）的 **Assets** 下载 `nacha-v0.2.1.tgz`：[直接下载 v0.2.1](https://github.com/grigri201/nacha-editor/releases/download/v0.2.1/nacha-v0.2.1.tgz) · [Nacha 发行页面](https://github.com/grigri201/nacha-editor/releases)

把 `.tgz` 保存到准备**长期保留**的固定目录（推荐 `~/.dsh/nacha/packages/nacha-v0.2.1.tgz`，避免放在 `/tmp/` 或可能被清理的下载目录；升级时保留新版本号文件名，不要原地覆盖旧路径的同名文件），再运行安装命令：

```sh
# 推荐先保存安装包到固定目录
mkdir -p ~/.dsh/nacha/packages
curl -fL "https://github.com/grigri201/nacha-editor/releases/download/v0.2.1/nacha-v0.2.1.tgz" \
  -o "$HOME/.dsh/nacha/packages/nacha-v0.2.1.tgz"

# macOS（如 dsh 已在 PATH 中可直接运行 `dsh plugin --profile desktop add ...`）
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" \
  plugin --profile desktop add "$HOME/.dsh/nacha/packages/nacha-v0.2.1.tgz"
```

如果 DSH Desktop 正在运行，安装或升级完成后请**完全退出并重新打开 DSH Desktop** 以加载新版本。

### 从源码安装

需要 Node.js 24.18.0 或更高的 24.x 和 npm。日常构建和安装不再依赖 `solo-trpg` 源码；手机试玩预览组件由独立的 `preview-*` Release 托管并在首次使用时按需下载（仅在更新试玩引擎时才需要配置同级 `solo-trpg` 或 `SOLO_TRPG_SOURCE` 并运行 `npm run build:preview`）。[下载源码 ZIP](https://github.com/grigri201/nacha-editor/archive/refs/heads/main.zip)

```sh
npm ci
npm run install:dsh
```

请保留生成的 `artifacts/` 目录，DSH 会引用其中的安装包。若脚本找不到 `dsh`，将 `DSH_CLI` 设为 DSH CLI 的绝对路径后重试。安装完成后，如 DSH Desktop 正在运行，请**完全退出并重新打开 DSH Desktop**。

### 确认安装成功

- **终端核对**：检查 `~/.dsh/profiles/desktop/package.json`，确认 `dependencies.nacha` 已指向新版本的 `nacha-v0.2.1.tgz` 绝对路径，且 `dsh.profile.bundles` 包含 `"nacha"`。
- **桌面核对**：完全退出并重启 DSH Desktop 后，在左侧边栏点击 **模组编辑器**（英文为 **Module Editor**），看到模组目录和创建草稿入口即表示安装成功。

### 让本机其他 agent 连接 Nacha

打开 DSH Desktop 的「插件 → Nacha」，勾选「开启 MCP」，填写端口并保存。MCP 默认关闭，默认端口为 `17831`。启用成功后，点击「复制提示」，把文字发给同一台电脑上的 agent。提示中包含当前的 Streamable HTTP 地址和本机令牌的位置。客户端可以调用 `editor_status` 验证连接，再用 `editor_list_modules` 查看模组目录。

连接后的 agent 可以读写当前 Nacha 工作区的草稿。操作故事板时，可用模组 ID 读取快照；实时窗口和从磁盘导入文件由 DSH 桌面会话处理。修改端口后请重新复制提示并更新客户端；关闭开关并保存会断开现有 MCP 连接。

### 第一次写模组

在「模组目录」点「创建模组」，填写名称和首个地点。进入故事板后，从「角色」添加一名证人，在角色的「新增对话」写下第一句证词。也可以在故事板聊天里问「这一幕有哪些角色，分别在什么时候出现？」来核对安排。

首次在故事板选择 PDF 导出时，点击 **下载字体**。Nacha 会从 unpkg 下载约 56.6 MB 的中文字体，校验后保存到 `~/.dsh/nacha/fonts/`。之后故事板和聊天均可离线使用这些字体。下载中断后再次点击即可补齐缺失的文件。Markdown 导出可直接使用。

在故事板右上角点 **导出模组** 图标并切换到 **模组预览** 标签页。首次使用时点击 **下载预览组件**（约 12.2 MB），等待下载进度完成并校验保存到 `~/.dsh/nacha/preview/` 后即可离线使用；之后选择局域网地址和端口，点 **启动**，再用连接同一网络的手机扫码。浏览器凭二维码中的 key 进入模组选择页。未完稿草稿也会按启动校验自动生成可玩快照（可在面板中查看兼容调整与修复建议）；游玩期间可继续编辑，重新启动预览即可使用最新草稿。

关闭导出窗口后仍可游玩，再次打开「模组预览」可以取回二维码或关闭服务。关闭服务会清除快照和所有试玩存档。以同一局域网地址、端口重新启动同一模组，已扫码的浏览器会回到模组选择页。新浏览器需要扫描本次的二维码。

草稿数据库默认位于 `~/.dsh/nacha/editor.sqlite3`，模组资料默认在 `~/.dsh/nacha/modules/`。已有 `~/.dsh/nacha/config.json` 的安装使用其中 `database` 和 `modules` 指定的位置。

[更新日志](CHANGELOG.md) · [MIT 许可证](LICENSE) · [第三方声明](docs/third-party.md)
