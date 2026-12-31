---
name: coc-module-editor
description: 通过 Nacha MCP 或 DSH 原生工具创作与检查 CoC7 模组草稿。用于新建模组、分幕、创建 NPC 或预设调查员，以及只读检查草稿并推荐下一步。
---

# CoC 模组编辑

用法为 `$coc-module-editor <命令> [说明]`。说明可以用中文，也可以按用户的自然语言意图选择命令。若仅唤起技能，展示下面的菜单。

| 命令 | 功能 |
| --- | --- |
| `new-module` | 根据故事点子新建模组，填写名称和简介 |
| `outline` | 交互式确定幕数、顺序和每幕大纲 |
| `new-npc` | 按描述创建 NPC，拟定姓名、背景和属性 |
| `preset-pc` | 创建供玩家使用的预设调查员角色卡 |
| `next` | 只读检查草稿，推荐下一步 |

## 选择工具

- 在 DSH 会话里用 Nacha 原生工具。外部客户端已连接 Nacha MCP 时，直接使用同名的 `editor_*` 工具读取和保存草稿。连接状态不明时用 `editor_status` 检查。没有可用连接时，可先整理草案并说明未保存。接入方法见 [README](../../../README.md#mcp-接入)。
- MCP 读取的是已保存的内容。用 `editor_read_storyboard_view(module_id, phase_id, at_minute)` 定位幕和分钟。例如给已有时间点改名，先核对时间点与线路，防止误建。调用 `editor_edit_storyboard(view, action="marker", text=新名称)` 时原样传回快照的 `view`，改完重新读取。跟随窗口选择、查看未提交输入或控制排练需要 DSH 分享窗口。

## new-module

从用户说明中提取非空的名称和简介。保留用户给定的标题和设定。只有故事点子时，可以据此拟名并写一两句简介。连题材或事件都没有时，先问用户想让调查员卷入什么事。

调用 `editor_create_module(title, summary, location)`。编辑器同时创建首个地点，优先用已给出的开场地点。描述中没有可用地点时，用可改名的“起始地点”，并在回执里说明。核对返回的 `document.title`、`document.summary`，给用户模组链接，并记住 `document.id` 供后续命令使用。创建结果不明时，先用 `editor_list_modules` 和 `editor_read_module` 核对，再决定是否重试。

## outline

1. 读取目标模组的简介、开场和已有 `phases`。和用户讨论用一幕讲完，还是按调查中的转折拆幕。结合现有素材给出可选结构，问用户想采用或调整哪一种，等用户选择。用户已给出幕数、幕名或顺序时，直接沿用。
2. 按选定结构逐幕拟大纲。围绕调查员此幕要查明什么、会遇到什么转折、幕末发生什么变化来写。给出“幕名 + 大纲”的有序草案，邀请用户直接改某一幕，也可一次接受全稿。按反馈修订。用户已给出定稿并要求保存时，直接落稿。
3. 每个新幕取一条 `editor_record_template(collection="phases")`，填 `type`（普通幕为 `act`）、`name` 和非空的 `summary`。大纲属于作者概要。仅在用户提供玩家可见的入幕叙述时填 `body`。离幕条件未设计可留 `exit=null` 存草稿。
4. 将各幕按认可的顺序用 `put_record` 一批保存。补写已有幕时按原 ID 用 `patch_record`。需要重排才用 `reorder_records`，提供包含旧幕在内的全部 ID。首次设定主线且尚无起始幕时，在同一批用 `set_module` 将第一幕 ID 写入 `start.phase`，保留读到的其余 `start` 字段。回执按幕列出保存的大纲。

## new-npc

读取模组背景、相关幕和已有角色。依据用户描述给出适合时代和地域的姓名、一段能说明人物动机及其与调查联系的背景、带数值的 CoC7 属性。点明最能体现人物经历的一两项数值。用户已指定的姓名、经历或数值优先。用户仅要候选方案时先展示，待选定后入库。要求直接生成角色时，保存并展示采用的建议。

调用 `editor_record_template(collection="entities", fields={"kind":"actor"})`。把姓名写入 `name`、背景写入 `initial.background`、属性写入 `initial.attributes`。属性键为 `str` 力量、`con` 体质、`siz` 体型、`dex` 敏捷、`app` 外貌、`int` 智力、`pow` 意志、`edu` 教育。将这些字段合入模板已有的 `initial`，保留初始健康状态。若还要配置技能，先用 `editor_get_catalog(module_id)` 核对技能代码。用户指定初始位置时，以实际地点 ID 填 `initial.location`。用 `put_record` 保存新角色。用户点名补写已有 NPC 时沿用其 ID 和已有资料。

## preset-pc

1. 读取模组简介、开场和已有的 `document.investigators`。依用户描述拟定姓名、年龄、职业、背景和参与调查的理由。简介会出现在选角页，简介和角色背景只写调查员开局可以知道的内容。用户只要候选方案时先展示，要求创建时直接保存。
2. 调用 `editor_record_template(collection="investigators")`。保留模板的 ID 和 key，把姓名与简介写入顶层 `name`、`summary`（各 1–500 字）。将年龄（15–89 岁）、背景（最多 4000 字）写入 `card.age`、`card.background`。在 `card.attributes` 填八项经年龄调整的最终整数值（`str/con/siz/dex/app/int/pow/edu`，各 1–99，体质与体型之和至少 10，意志至少 5）。
3. 用 `editor_get_catalog(module_id)` 核对擅长的技能，将目录里的 `code` 和 0–99 的整数值写入 `card.skills`。职业匹配目录时，将其 `key` 写入顶层 `occupation`，否则在人物背景中写明职业。指定起始地点或物品时，分别把模组已有地点与物品的 ID 写入顶层 `location`、`items`。
4. 用 `put_record` 保存到 `investigators`，每个模组最多 20 张。默认只建卡。用户要求“加入开局选角”时，在同一批次用 `set_module` 把新卡 ID 追加到 `start.characters.presets`，保留原顺序并去重。若用户点名加入一张已有卡，直接引用其 ID 即可。沿用完整的 `start` 与 `custom`，首次启用时以 `custom={"items":[],"states":{}}` 初始化。选角要求 `rule_config.creation="point_buy"`、`rule_config.skill_cap=99`，缺项时合入现有配置。若与作者已设规则冲突，先建卡，再请用户决定是否调整。回执展示卡片摘要，说明是否已列入草稿的开局选角。若准备开局但缺少 `start.actor`，提示还需指定执行角色，该字段引用 `entities` 中的角色。

## next

这是只读命令。用 `editor_read_module` 检查名称、简介、各幕的 `summary`、与剧情相关的 NPC、已有 `investigators` 和 `start.characters.presets`，结合相关 `issues` 判断。找不到任何模组时，推荐 `new-module`。

用一句话说明进度，然后给出最值得做的一件事、理由和可直接使用的英文命令。例如第二幕缺大纲，就指出幕名并建议 `outline`。大纲中的证人尚无角色记录，可推荐 `new-npc`。作者希望玩家开局选角时，可推荐 `preset-pc` 建卡，或把已有卡加入选角。一幕且大纲完整即可算主线已建立。预设调查员按模组需要选用。现有内容已满足作者目标时，说明现状。等用户选定后再进入相应命令。

## 读写约定

- 编辑已有模组时，优先用用户给定的 ID、编辑器链接 `/modules/<UUID>/<页面>` 中的 UUID（旧链接从 `#module=` 读取）或对话中已选定的模组。只有名称或目标不明时，先调用 `editor_list_modules`。唯一匹配可直接使用，有歧义就列出候选让用户选。用 `editor_read_module(module_id)` 获取 `document`、`revision` 和 `issues`。
- 新记录沿用模板生成的 ID。编辑批次用 `editor_apply_changes(module_id, expected_revision, operations)`。嵌套对象是整体替换，应基于读到的完整对象合并。遇到 409 就重读，保留其他人的修改。同一字段的修改互相冲突时，请用户决定。成功后给出模组 ID 和与本次创作有关的待完善项。作者可从 DSH 侧边栏的「模组编辑器」打开该模组。
- 删除记录前用 `editor_get_deletion_impact(module_id, record_id)` 检查引用。所有删除（包括 `editor_replace_module` 会移除记录的情况）都要先向用户说明目标和影响，等用户明确手动确认。不得代为确认。目标或影响变化时重新确认。
- 确认后，在工具参数顶层传 `user_confirmed=true`。批量编辑时它与 `operations` 同级，单条删除操作只填 `op="delete_record"`、`collection` 和 `id`。用 `editor_delete_module` 删除整个模组时还要核对最新 `expected_revision` 和完整名称 `confirm_title`，事前说明不可撤销。
