<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/grigri201/nacha-editor@main/docs/brand/nacha-gold.png" width="420" alt="Nacha">
</p>

> <p align="center"><em>对岸藏在黑暗里。Nacha 却把灰色的蛛丝一路织了过去，恰好系在巫师门前的第一级石阶上。</em></p>

# Nacha

Nacha 是 DeepSeek Harness Desktop（DSH）的 CoC7 模组编辑器。你可以在故事板上编排剧情、地点和角色，也可以在 DSH 聊天里直接修改草稿。

## 让 AI 安装

把这句话发给能操作本机终端的 AI：

请按 https://github.com/grigri201/nacha-editor 的 README 安装 Nacha。优先使用已有的插件安装包。需要从源码构建时，再检查 Node.js 和 npm。安装后帮我确认 DSH 侧边栏能打开「模组编辑器」。

## 安装步骤

先安装 DSH Desktop（macOS 兼容基线为 `0.2.3-alpha.2`），打开一次以初始化桌面配置，然后完全退出。

### 已有插件安装包（`.tgz`）

把安装包放到准备长期保留的位置。macOS 可直接使用 DSH 自带的命令，把最后一个参数换成安装包的实际绝对路径：

```sh
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" plugin --profile desktop add "/实际路径/dsh-solo-trpg-editor-0.2.0.tgz"
```

### 从源码安装

需要 Node.js 24.18.0 或更高的 24.x 和 npm。[下载源码 ZIP](https://github.com/grigri201/nacha-editor/archive/refs/heads/main.zip) 并解压，或使用已有仓库。在源码根目录运行：

```sh
npm ci
npm run install:dsh
```

请保留生成的 `artifacts/` 目录，DSH 会引用其中的安装包。若脚本找不到 `dsh`，将 `DSH_CLI` 设为 DSH CLI 的绝对路径后重试。

### 确认安装成功

重新打开 DSH，点击侧边栏的 **模组编辑器**（英文为 **Module Editor**）。看到模组目录和创建草稿的入口，即表示安装成功。

[MIT 许可证](LICENSE) · [第三方声明](docs/third-party.md)
