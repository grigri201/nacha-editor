<div align="center">
  <img src="https://cdn.jsdelivr.net/gh/grigri201/nacha-editor@main/docs/brand/nacha-gold.png" width="400" alt="Nacha">

  <h1>Nacha</h1>

  <p><strong>为 DeepSeek Harness Desktop 打造的 CoC 7e 跑团模组编辑器</strong></p>

  <p><em>「对岸藏在黑暗里。Nacha 却把灰色的蛛丝一路织了过去，恰好系在巫师门前的第一级石阶上。」</em></p>

  <p>
    <a href="https://github.com/grigri201/nacha-editor/releases/tag/v0.2.2"><img src="https://img.shields.io/badge/release-v0.2.2-C9A25B?style=flat-square" alt="Release v0.2.2"></a>
    <img src="https://img.shields.io/badge/DSH%20Desktop-%3E%3D0.2.2-2F5E4E?style=flat-square" alt="DSH Desktop >= 0.2.2">
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4B5563?style=flat-square" alt="MIT License"></a>
  </p>

  <p>
    <a href="#核心功能">核心功能</a> ·
    <a href="#安装步骤">安装步骤</a> ·
    <a href="#快速上手">快速上手</a> ·
    <a href="#mcp-接入">MCP 接入</a> ·
    <a href="#本地数据目录">数据目录</a> ·
    <a href="CHANGELOG.md">更新日志</a>
  </p>
</div>

---

## 核心功能

在故事板上手动编排场景、线索与检定分支，或让 AI 协助写作与排练；草稿随时可扫码试玩，定稿一键导出。

| 能力 | 说明 |
| :--- | :--- |
| **故事板与时间轴** | 在同一张画布编排地点、角色、线索与通道，追踪检定失败后的调查分支，按时间轴排练对白与行动 |
| **AI 协作改稿** | 内置 DSH 浮动会话与「Nacha 帮助」上下文建议；也可开启本机 MCP 让其他 Agent 直接读写草稿 |
| **手机扫码试玩** | 一键启动局域网试玩快照并生成二维码，未完稿草稿也能自动兼容调整，并附带可复制的 AI 修复提示 |
| **多格式导出与备份导入** | 支持整本 PDF、分幕 PDF、带插图的 Markdown（ZIP）以及可完整恢复的模组备份包（ZIP）导入导出；主包仅约 **5.9 MB**，PDF 字体与试玩组件按需下载 |

---

## 安装步骤

> [!NOTE]
> **前置条件**：需要 **DSH Desktop `0.2.2` 或更高版本**，且已启动过一次 DSH Desktop 完成桌面配置初始化。

### 方式一：让 AI 自动安装（推荐）

点击下方代码块右上角的复制按钮，直接发给能操作本机终端的 AI：

```text
请按 https://github.com/grigri201/nacha-editor 的 README 安装或升级 Nacha。优先从 GitHub Releases 的最新 v* 版本（不要选 preview-*）下载 nacha-v*.tgz 保存到长期目录（例如 ~/.dsh/nacha/packages/）再安装到 DSH Desktop profile；仅在无法获取预构建包时再从源码构建。安装完成后核对 ~/.dsh/profiles/desktop/package.json 中的 nacha 条目，并提醒我完全退出并重启 DSH Desktop 打开「模组编辑器」。
```

### 方式二：从 DSH 插件市场安装

1. 打开 DSH Desktop，进入 **插件 → 插件市场**。
2. 搜索 **Nacha**，核对仓库为 `grigri201/nacha-editor`。
3. 点击安装并按桌面提示启用（若市场暂未同步最新版，请使用方式三）。

### 方式三：终端一键安装 Release 包（`.tgz`）

从 [Nacha Releases](https://github.com/grigri201/nacha-editor/releases) 选择最新 **`v*` 版本**（不要选 `preview-*` 试玩组件 Release），或直接复制下方命令下载并安装 [`nacha-v0.2.2.tgz`](https://github.com/grigri201/nacha-editor/releases/download/v0.2.2/nacha-v0.2.2.tgz)：

```sh
mkdir -p "$HOME/.dsh/nacha/packages"
curl -fL "https://github.com/grigri201/nacha-editor/releases/download/v0.2.2/nacha-v0.2.2.tgz" \
  -o "$HOME/.dsh/nacha/packages/nacha-v0.2.2.tgz"

# macOS（若 dsh 已在 PATH 中，可直接运行 `dsh plugin --profile desktop add ...`）
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" \
  plugin --profile desktop add "$HOME/.dsh/nacha/packages/nacha-v0.2.2.tgz"
```

> [!IMPORTANT]
> - 请将 `.tgz` 保留在固定目录（如 `~/.dsh/nacha/packages/`），**不要**放在 `/tmp/` 或安装后删除；升级时保留带新版本号的文件名，不要原地覆盖旧文件。
> - 若 DSH Desktop 正在运行，安装或升级完成后请**完全退出并重新打开 DSH Desktop**。

### 确认安装成功

- **终端自检（Agent 可直接核对）**：查看 `~/.dsh/profiles/desktop/package.json`，确认 `dependencies.nacha` 指向新版 `nacha-v0.2.2.tgz` 绝对路径，且 `dsh.profile.bundles` 包含 `"nacha"`。
- **桌面确认**：重启 DSH Desktop 后，点击左侧边栏 **模组编辑器**（英文为 **Module Editor**），看到模组目录和「创建模组」入口即安装成功。

<details>
<summary><strong>其他安装方式：从源码构建（开发者）</strong></summary>

需要 Node.js `24.18.0`–`24.x` 与 npm。日常构建不再依赖 `solo-trpg` 源码（仅在更新试玩引擎时才需准备同级 `solo-trpg` 目录或设置 `SOLO_TRPG_SOURCE` 并运行 `npm run build:preview`）。[下载源码 ZIP](https://github.com/grigri201/nacha-editor/archive/refs/heads/main.zip)

```sh
npm ci
npm run install:dsh
```

保留生成的 `artifacts/` 目录（DSH 会引用其中的安装包）。若脚本找不到 `dsh`，可设置 `DSH_CLI` 为 DSH CLI 绝对路径后重试；完成后完全退出并重启 DSH Desktop。

</details>

<details>
<summary><strong>从旧包 <code>dsh-solo-trpg-editor</code> 迁移升级</strong></summary>

1. 记下原有的 MCP 开关与端口设置。
2. 在 DSH 的 **插件 → 已安装** 中卸载 `dsh-solo-trpg-editor`。
3. 按上方任一方式安装 `nacha` 并**完全退出重启 DSH Desktop**。
4. 如原先启用了 MCP，在 **插件 → Nacha** 恢复配置。原有 `~/.dsh/nacha/` 下的草稿数据会自动沿用。

</details>

---

## 快速上手

### 1. 创建并编排第一个模组

1. 在「模组目录」点击 **创建模组**，填写模组名称和首个地点。
2. 进入故事板后，从 **角色** 添加证人，并在角色的 **新增对话** 写下第一句证词。
3. 展开右下角浮动会话让 AI 协助核对，例如复制下面这句发给助手：

```text
这一幕有哪些角色，分别在什么时候出现？
```

### 2. 手机扫码试玩（模组预览）

1. 在故事板右上角点击 **导出模组** 图标，切换到 **模组预览** 标签页。
2. 首次使用时点击 **下载预览组件**（约 **12.2 MB**，实时显示下载进度，校验后缓存在本地供离线复用）。
3. 选择局域网地址和端口，点击 **启动**，用同一局域网下的手机扫码即可进入试玩。

> [!TIP]
> - 未完稿草稿也会按启动校验自动生成可玩快照，面板中可展开查看兼容调整原因与可复制的 AI 修复建议。
> - 关闭导出窗口不影响当前试玩；再次打开「模组预览」可取回二维码或关闭服务。关闭服务会清除快照与试玩存档，以同一地址和端口重启会应用最新草稿。

### 3. 导出 PDF / Markdown 与模组备份导入

- **模组备份包（ZIP）**：打包完整模组草稿与全部图片、PDF 资料，可在模组首页点击 **导入模组** 直接导入恢复为全新模组（不覆盖已有草稿）。
- **Markdown（ZIP）**：包含插图，点击导出即可直接使用。
- **PDF（整本 / 分幕）**：首次选择 PDF 时点击 **下载字体**，Nacha 会从 unpkg 下载约 **56.6 MB** 的中文字体并校验缓存到本地（下载中断后重试可自动补齐），之后故事板与聊天均可离线导出。

---

## MCP 接入

如果想让本机上的其他 Agent（如 Claude Code、Cursor 等）读写当前工作区的模组草稿：

1. 在 DSH Desktop 打开 **插件 → Nacha**，勾选 **开启 MCP**，确认端口（默认 `17831`）并点击 **保存**。
2. 状态就绪后，点击页面上的 **复制提示**，把生成的配置指引发送给目标客户端（包含本地 Streamable HTTP 地址与 `~/.dsh/nacha/mcp-token` 令牌说明）。
3. 在客户端调用 `editor_status` 验证连接，调用 `editor_list_modules` 查看模组目录。

> [!NOTE]
> 外部 MCP 客户端可直接读写草稿、读取模组快照并从本机绝对路径导入 PDF/图片；实时窗口控制由 DSH 桌面会话处理。修改端口后需重新复制提示更新配置，关闭开关并保存会立即断开现有连接。

---

## 本地数据目录

| 用途 | 默认路径 | 说明 |
| :--- | :--- | :--- |
| 草稿数据库 | `~/.dsh/nacha/editor.sqlite3` | 可通过 `config.json` 覆盖 |
| 模组资料与附件 | `~/.dsh/nacha/modules/` | 可通过 `config.json` 覆盖 |
| PDF 中文字体缓存 | `~/.dsh/nacha/fonts/` | 首次导出 PDF 时按需下载（~56.6 MB） |
| 手机试玩预览缓存 | `~/.dsh/nacha/preview/` | 首次开启模组预览时按需下载（~12.2 MB） |
| 本地 MCP 令牌 | `~/.dsh/nacha/mcp-token` | 开启 MCP 时自动生成 |
| 自定义路径配置 | `~/.dsh/nacha/config.json` | 可选，指定 `database` 与 `modules` 绝对路径 |

---

<p align="center">
  <a href="CHANGELOG.md">更新日志</a> ·
  <a href="https://github.com/grigri201/nacha-editor/releases">发行页面</a> ·
  <a href="LICENSE">MIT 许可证</a> ·
  <a href="docs/third-party.md">第三方声明</a>
</p>
