# 发布 Nacha 到 DSH Market

Nacha 使用 GitHub Release 分发预构建插件包。DSH Market 从 `awesome-dsh-plugin` 同步条目。以下步骤适用于 `v0.1.2`。[市场收录说明](https://github.com/dsh-market/dsh-market#submit-your-plugin) · [目录投稿指南](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md)

## 发布安装包

1. 在 Nacha 仓库根目录运行 `npm ci` 和 `npm run pack:dsh`。产物为 `artifacts/dsh-solo-trpg-editor-0.1.2.tgz`。记录 `shasum -a 256 artifacts/dsh-solo-trpg-editor-0.1.2.tgz` 的输出。
2. 将本次发布的提交推到 GitHub。在 Nacha 的 Releases 页面选择该提交创建标签 `v0.1.2`，标题填 `Nacha 0.1.2`，正文使用下面的发行说明，把上一步生成的安装包作为附件上传并发布。[发行说明](../releases/v0.1.2.md) · [创建 Release](https://github.com/grigri201/nacha-editor/releases/new)
3. 打开收录条目中 `tarball` 指向的地址，下载附件并比对 SHA-256。在现有 DSH Desktop 依照项目 README 安装，打开已有草稿，核对故事板、原生聊天工具及配置的数据目录。[安装步骤](../../README.md#安装步骤)

## 提交收录 PR

在 Nacha 仓库首页的 **About → Topics** 添加 `dsh-plugin`。目录要求仓库已公开且创建满一天。

在 `awesome-dsh-plugin/awesome-dsh-plugin` 提交一个新增文件 `data/plugins/grigri201__nacha-editor--plugin.yml`，内容复制本目录的同名文件。插件清单在 Nacha 的 `plugin/` 子目录，条目中的仓库链接、文件名和 `#plugin` 后缀均对应这个位置。[收录条目](grigri201__nacha-editor--plugin.yml) · [在目录仓库创建条目](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/new/main?filename=data%2Fplugins%2Fgrigri201__nacha-editor--plugin.yml)

**建议 PR 标题**　`Add Nacha, a Call of Cthulhu 7e scenario editor`

**PR 正文草稿**

> Nacha is a scenario editor for Call of Cthulhu 7e authors using DSH Desktop. Authors can arrange scenes and clues on a storyboard, revise drafts through DSH chat, and export PDF or Markdown manuscripts. The DSH bundle manifest lives in the repository’s `plugin/` directory. The catalog entry links the prebuilt package attached to the v0.1.2 release.

将正文放在目录仓库 PR 模板的核对项之前，按提交时的实际状态勾选。合并并同步后，在桌面插件市场搜索 **Nacha**，确认市场卡片和安装入口。以后升级版本时，先发布新附件，再提 PR 更新条目的 `tarball`。
