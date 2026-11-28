![Nacha](https://cdn.jsdelivr.net/gh/grigri201/nacha-editor@main/docs/brand/nacha.png)

# Nacha

Nacha 是 DeepSeek Harness Desktop（DSH）的 CoC7 模组故事板插件。可以在画布上编排幕、时间点、地点和角色，也可以在同一个 DSH 会话里用自然语言编辑草稿、查找资料和导出文稿。面板与聊天共用本机 SQLite。Nacha 使用 DSH 自带的认证路由和原生工具，无需启动 5174、5175 或 MCP。

## 从源码安装

需要 DeepSeek Harness Desktop 和 npm，源码构建使用 Node.js 24.18 或以上的 24.x。桌面兼容基线为 macOS 上的 DSH 0.2.3-alpha.2。

1. 首次打开 DSH Desktop，让它创建 desktop profile，然后完全退出应用。
2. 在 Nacha 仓库根目录执行以下命令。首次安装需要联网下载依赖。

   ```sh
   npm ci
   npm run install:dsh
   ```

3. 重新打开 DSH Desktop，在侧边栏点击 **模组编辑器**（白色描边的 N 图标）。在模组目录创建草稿，或点击已有模组打开故事板。

安装脚本会构建前端和宿主，将插件打包到 `artifacts/`，再调用 DSH CLI 安装。macOS 支持默认应用路径；其他安装位置可通过 `DSH_CLI` 指定 CLI 可执行文件的绝对路径。

如果已有预构建安装包，退出 DSH 后执行 `dsh plugin --profile desktop add /absolute/path/dsh-solo-trpg-editor-0.2.0.tgz`，再重新打开应用。macOS 的 CLI 通常位于 `/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh`。

此前用开发目录的软链接安装过同名插件时，先在退出 DSH 后运行 `dsh plugin --profile desktop remove dsh-solo-trpg-editor`。如果 `~/.dsh/profiles/desktop/node_modules/dsh-solo-trpg-editor` 仍是指向旧开发目录的软链接，将该链接移出 `node_modules`，再执行上面的安装命令。DSH 将安装包路径写入 profile，请保留安装所用的 `.tgz`。

## 在聊天里编辑

在 Nacha 面板选择或新建 DSH 会话。可直接输入「帮我创建一个叫《末班车》的模组，起始地点是候车厅」。DSH 会调用原生工具 `editor_create_module` 创建草稿。接着输入「把简介改为：最后一班车驶离后，站台上还留着一张明天的车票」。聊天保存后，打开的故事板会同步显示新内容。

按名称查找和修改已保存的草稿可在面板关闭时进行。涉及「当前选区」「这个时间点」或排练的操作，请先在同一会话打开故事板。导入图片或 PDF 时，在 DSH 会话的工作区内选择文件。文稿可导出为整本 PDF、分幕 PDF 压缩包或带素材的 Markdown 压缩包。

## 数据、升级与卸载

默认草稿库为 `~/.dsh/nacha/editor.sqlite3`，附件和导出保存在 `~/.dsh/nacha/modules/editor-<UUID>/`。复用已有资料时，先关闭所有写入该数据库的程序，在 `~/.dsh/nacha/config.json` 写入两个已经存在的绝对路径：

```json
{
  "database": "/absolute/path/editor.sqlite3",
  "modules": "/absolute/path/modules"
}
```

关闭 DSH 后，同时备份数据库所在目录（包括 SQLite 辅助文件）、受管资料目录和配置文件。恢复时将数据库与资料作为同一份备份还原。升级时退出 DSH，切换到所需版本，重新执行源码安装命令或安装对应版本的包。卸载使用 `dsh plugin --profile desktop remove dsh-solo-trpg-editor`，个人草稿保存在上述数据目录。

## 开发与许可

`npm test` 在进程内运行合成夹具测试。`npm run typecheck` 检查前端和宿主类型。`npm run pack:dsh` 构建可安装的插件包。前端在 `editor/src`，草稿存储与创作工具在 `editor/server-ts`，DSH 入口和原生工具适配在 `plugin`。

原创代码使用 [MIT 许可证](LICENSE)。字体、图标和第三方依赖的许可见[第三方声明](docs/third-party.md)。
