# 逆转裁判风格场景与角色基础提示词

适用于 `nacha-player` 手机竖屏「逆转裁判」风格 UI 的场景全景、角色立绘与关键线索图标生成。直接替换 `【...】` 内的占位内容即可复用；保留英文主体可获得最稳定的画风、构图与抠图一致性。

---

## 一、场景背景图（`16:9` 横屏全景）

> 适配上方舞台的**左右滑动全景**与**可交互热区坐标（`hotspot: { x, y }`）**。

### 基础模板

```text
A high-detail 16:9 widescreen anime visual novel background illustration of 【时代与地点，如: a 1920s antique watchmaker's study interior】, in the crisp, colorful, expressive art style of Capcom's Ace Attorney and The Great Ace Attorney (Gyakuten Saiban / Dai Gyakuten Saiban). Clean anime ink linework combined with richly painted 2D background art, vibrant deep shadows, and 【主光氛围，如: warm golden late-afternoon highlights / moody gaslight blue-amber contrast】.

Camera & Rules: Eye-level straight-on theatrical 2D investigation game perspective, completely empty scene with NO people, NO silhouettes, and NO characters anywhere. Zero text labels, zero UI overlays, zero watermarks.

Spatial layout from left to right (for interactive hotspots):
- Far left (0%–28% width): 【左侧区域主体与可交互物件】
- Center-left (26%–56% width): 【中左区域主体与可交互物件】
- Center-right (56%–78% width): 【中右区域主体与可交互物件】
- Far right (76%–100% width): 【右侧区域主体与可交互物件】
```

### 使用要点

1. **画幅固定 `16:9` + 平视正交视角**：`eye-level straight-on theatrical 2D investigation game perspective`，减少广角透视畸变，便于给可交互物品标注 `(x, y)` 百分比坐标。
2. **明确声明无人**：`completely empty scene with NO people or characters anywhere`，避免模型自动生成路人破坏 NPC 立绘层。
3. **四段式左右分区**：按 `0%–28% / 26%–56% / 56%–78% / 76%–100%` 分配道具位置，手机竖屏左右滑动平移时每屏都有清晰视觉重心。
4. **规避可读文字**：书信、报纸、招牌等使用 `blank/illegible script lines`（不可读笔迹），防止画面出现乱码。

---

## 二、角色立绘（`3:4` 半身透明抠图版）

> 适配单人/多人对话立绘（`role: 'portrait_image'`）以及交谈/攻击 NPC 选择卡片头像。

### 基础模板

```text
A crisp 2D anime visual novel character sprite (waist-up portrait) in the iconic high-contrast cel-shaded anime art style of Capcom's Ace Attorney and The Great Ace Attorney (Gyakuten Saiban / Dai Gyakuten Saiban) by Kazuya Nuri and Tatsuro Iwamoto.

Character: 【姓名与身份，如: a 32-year-old cautious 1920s estate clerk / a 44-year-old veteran police inspector】.
Appearance: 【发型发色、瞳色、五官特征、表情，如: neat messy dark chestnut hair, sharp amber-brown eyes behind round gold-rimmed glasses, subtle guarded expression with furrowed brow】.
Attire: 【服装层次与配色，如: tailored dark navy double-breasted waistcoat over a crisp white shirt, deep burgundy cravat with gold pin, charcoal wool jacket draped over shoulders】. Strictly NO green color anywhere in clothing, eyes, hair, skin, or accessories.

Pose & Framing: Waist-up bust portrait, centered horizontally, body and face angled slightly 【朝向，如: left-of-center / right-of-center】 toward the viewer, 【标志性手势或动作，如: one hand adjusting glasses / holding a leather notebook】. Generous empty margin above the head, cleanly cut off at the waist/hips along the bottom edge.

Art Style: Crisp Capcom visual novel anime sprite, sharp bold dark ink outlines, clean two-tone cel shading, vivid polish, zero text, zero UI elements.

CRITICAL BACKGROUND: Placed entirely on a 100% flat, uniform, solid bright chroma-key green background (#00FF00) with ZERO shadows, ZERO gradients, ZERO props, and crisp dark ink outlines separating the character cleanly from the flat #00FF00 background.
```

### 使用要点与抠图命令

1. **统一 `3:4` 与半身腰线比例**：保证多人对话等距排开（`30%/70%` 或 `22%/50%/78%`）时头身比和高度一致。
2. **避开绿幕冲突色**：
   - 使用 `#00FF00` 绿幕时，务必写明 `Strictly NO green color anywhere`（服饰、眼睛、配饰均不带绿色）；
   - 若角色必须穿绿色服装，将背景替换为纯品红 `#FF00FF`，同时声明 `Strictly NO magenta or pink anywhere`。
3. **`ffmpeg` 透明化命令**：
   ```bash
   ffmpeg -i npc_raw.jpg -vf "colorkey=0x00FF00:0.33:0.08" npc_cutout.png
   ```
   > **注意**：不要额外添加 `despill=type=green`，否则容易把暖色皮肤和卡其/米色服装染偏粉；纯 `colorkey=0x00FF00:0.33:0.08` 配合粗黑描边边缘最干净。
4. **多人同屏朝向搭配**：同一场戏里的多个角色可错开朝向（例如左侧角色 `facing slightly right-of-center`，右侧角色 `facing slightly left-of-center`），同屏对话更有互动感。

---

## 三、关键线索 / 证物图标（`1:1` 方形）

> 适配角色面板「线索」中的关键线索配图（`role: 'key_clue_image'`）。

```text
A crisp 1:1 square anime visual novel evidence item illustration in the iconic style of Ace Attorney (Gyakuten Saiban) Court Record evidence icons.

Subject: 【物品与细节状态，如: a cracked antique brass pocket watch lying open at a 3/4 angle, fractured glass face, dark hands frozen at 11:45, folded blood-stained parchment slip tucked inside the engraved lid】.

Style & Composition: Centered hero object with bold clean dark anime ink outlines, sharp high-contrast cel-shaded highlights, subtle warm golden rim light tracing the outer silhouette, clearly readable even at small thumbnail size. Set on a dramatic deep royal-blue radial gradient background with a soft cobalt glow behind the object. Zero UI borders, zero frames, zero text, zero watermarks.
```

---

## 四、画风一致性速查词库

| 维度 | 推荐关键词 | 说明 |
| --- | --- | --- |
| **核心画风锚点** | `Capcom's Ace Attorney and The Great Ace Attorney, by Kazuya Nuri and Tatsuro Iwamoto` | 锁定硬朗线条与明快赛璐璐质感 |
| **线稿与上色** | `sharp bold dark ink outlines, clean two-tone cel shading, high-contrast anime polish` | 防止退化成写实油画或模糊厚涂 |
| **年代氛围（CoC 1920s）** | `1920s detective mystery atmosphere, vintage mahogany, brass, warm gaslight / amber sunbeams` | 兼顾克苏鲁调查感与逆转明快度 |
| **现代 / 悬疑氛围** | `modern courtroom mystery anime, cool fluorescent blue-slate shadows, dramatic rim light` | 适用于现代背景模组 |
| **负面约束** | `NO people (背景), NO text, NO UI overlays, NO watermarks, NO green on character (绿幕立绘)` | 降低废片与抠图穿帮概率 |
