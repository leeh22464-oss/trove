# Catch UI 设计规范

> 沉淀自 `public/css/tokens.css`、`public/css/app.css`、`src/diagram-template.css`、`extension/` 的实际实现。
> 本文档是**事实文档**——所有数值均摘自代码，改代码时请同步更新本文档。

---

## 0. 三套界面，一套基因

Catch 有三个 UI 表面，**共享同一套设计基因**（Apple 风中性灰 + 单一强调色 + 磨砂玻璃），但各自独立实现：

| 界面 | 代码位置 | 主题 | 说明 |
|---|---|---|---|
| **主应用** | `public/css/tokens.css` + `app.css` | 浅/深双主题，localStorage 持久化 | 三栏布局 + 命令面板，核心产品界面 |
| **图解生成器** | `src/diagram-template.css` + `src/diagram.js` | 仅浅色（Apple 官网风） | LLM 生成信息图的内嵌设计系统，独立 token |
| **浏览器扩展** | `extension/content.css` + `popup.html` + `options.html` 内联样式 | 浅色为主 | 浮球/菜单/toast 注入任意网页，需自带隔离样式 |

**跨界面一致性规则**：
- 主色统一为 **#90e203**（Catch 绿），扩展端复用同值
- 字体栈统一以 `-apple-system, "PingFang SC", "Microsoft YaHei UI"` 开头
- 圆角语言统一：小组件 8-10px，卡片 14px，弹窗 20px，胶囊 999px
- 禁止在界面上引入第二种强调色——绿色只做点缀，不做大面积底色

---

## 1. 设计原则

1. **大面积中性灰，绿色只做点缀**。页面底色、选中态、标签一律中性灰；绿色仅出现在：主按钮、状态圆点、数字角标、进度条、焦点环、logo。
2. **原文永不丢**的产品哲学延伸到 UI：所有破坏性操作有确认或可撤销（版本历史、批量操作条、toast 撤销）。
3. **密度优先**：信息密集但不拥挤——14px 正文字号、4px 间距基数、细分隔线（0.5px）代替粗边框。
4. **动效有语义**：spring 回弹用于"进入/强调"，ease 用于"状态过渡"；`prefers-reduced-motion` 全局降级为 0ms。
5. **键盘优先**：完整快捷键体系（见 §10），所有交互可纯键盘完成。
6. **本地优先的视觉表达**：无加载骨架滥用、无全屏 spinner——乐观更新 + toast 反馈。

---

## 2. Design Tokens（`tokens.css`）

### 2.1 色彩总览

**主色阶**（H82 S97 L45，#90e203 为基准）：

| Token | Hex | 用途 |
|---|---|---|
| `--green-15` | `#304b01` | 最深，仅文字/图标极端场景 |
| `--green-25` | `#507e02` | accent-press（按下态） |
| `--green-35` | `#70b003` | — |
| `--green-45` | `#90e203` | **主色** accent、品牌色 |
| `--green-55` | `#aafc1d` | accent-hover |
| `--green-65` | `#bdfc4f` | — |
| `--green-75` | `#d0fd81` | — |
| `--green-85` | `#e3feb4` | — |
| `--green-95` | `#f6ffe6` | 浅绿底（极少用） |

**中性灰阶**（H82 S3，低色彩倾向近中性灰）：

| Token | Hex | 语义 |
|---|---|---|
| `--n-6` | `#0f100f` | 深色模式页面底 |
| `--n-10` | `#1a1a19` | 深色 surface / 浅色主文字 |
| `--n-14` | `#242523` | 深色 raised |
| `--n-18` | `#2e2f2d` | — |
| `--n-22` | `#393a36` | — |
| `--n-30` | `#4d4f4a` | 浅色 text-2 / fill 基色 |
| `--n-40` | `#676963` | 浅色 text-3 / placeholder |
| `--n-50` | `#81837c` | line-strong |
| `--n-60` | `#9a9c96` | 深色 text-3 |
| `--n-70` | `#b3b5b0` | 深色 text-2 |
| `--n-80` | `#ccceca` | — |
| `--n-90` | `#e6e6e5` | 分隔线基色 |
| `--n-94` | `#f0f0ef` | 浅色 sunken |
| `--n-96` | `#f5f5f4` | 浅色页面底 |
| `--n-98` | `#fafafa` | 深色主文字 / 浅色 select-text |

**反馈色**（成功色与主色拉开色相为青绿）：

| 语义 | 深色文字/图标 | 浅色文字/图标 | 浅色底 | 深色底 |
|---|---|---|---|---|
| 成功 | `--ok-28 #1d724a` | `--ok-52 #3bce89` | `--ok-95 #ebfaf3` | ok-28@30% + n-10 |
| 错误 | `--err-28 #7b2214` | `--err-52 #dd442c` | `--err-95 #fbece9` | err-28@40% + n-10 |
| 警告 | `--warn-28 #895506` | `--warn-52 #f59b14` | `--warn-95 #fef5e7` | warn-28@36% + n-10 |

### 2.2 语义角色变量（**组件只准用这些，不写死颜色**）

浅色（`:root, .wa-light`）与深色（`.wa-dark`）各定义一套：

| 语义 Token | 浅色值 | 深色值 | 用途 |
|---|---|---|---|
| `--c-bg` | `n-96` | `n-6` | 页面底 |
| `--c-surface` | `#fff` | `n-10` | 卡片/面板底 |
| `--c-raised` | `#fff` | `n-14` | 浮层/弹出底 |
| `--c-sunken` | `n-94` | `#0a0a09` | 内嵌凹陷区 |
| `--c-fill` | n-30@8% | n-90@10% | 默认填充（输入框/次级底） |
| `--c-fill-hover` | n-30@13% | n-90@16% | hover 态 |
| `--c-fill-press` | n-30@19% | n-90@22% | active 态 |
| `--c-line` | n-10@9% | n-90@11% | 细分隔线（0.5px） |
| `--c-line-strong` | `n-50` | `n-50` | 强分隔线/输入框边 |
| `--c-text` | `n-10` | `n-98` | 主文字 |
| `--c-text-2` | `n-30` | `n-70` | 次文字 |
| `--c-text-3` | `n-40` | `n-60` | 弱文字/meta |
| `--c-placeholder` | `n-40` | `n-60` | 占位符 |
| `--c-accent` | `green-45` | `green-45` | 主色 |
| `--c-accent-hover` | `green-55` | `green-55` | hover |
| `--c-accent-press` | `green-35` | `green-35` | press |
| `--c-on-accent` | `n-10` | `n-10` | accent 上的文字（深绿黑字，不是白字） |
| `--c-dot` | `#5fb800` | `green-55` | 状态圆点 |
| `--c-select-bg` | `n-10` | `n-98` | **选中态底（深色块）** |
| `--c-select-text` | `n-98` | `n-10` | 选中态文字（反色） |
| `--c-select-text-2` | `n-70` | `n-30` | 选中态次文字 |
| `--c-chip-bg` / `--c-chip-text` | fill / n-10 | fill / n-98 | 标签 |
| `--c-link` | `n-10` | `n-98` | 链接（无彩色，全靠下划线） |
| `--c-ok` / `--c-ok-bg` | ok-28 / ok-95 | ok-62 / 混合 | 成功 |
| `--c-err` / `--c-err-bg` | err-28 / err-95 | err-62 / 混合 | 错误 |
| `--c-warn` / `--c-warn-bg` | warn-28 / warn-95 | warn-62 / 混合 | 警告 |
| `--c-focus` | `n-10` | `n-98` | 焦点环（跟随主题反色） |
| `--c-scrim` | n-10@34% | #000@58% | 遮罩 |

### 2.3 磨砂玻璃（Glass）

```css
--glass-bg:           color-mix(in oklab, #fff 62%, transparent);   /* 浅 */ #1d1e1c 58% /* 深 */
--glass-bg-strong:    color-mix(in oklab, #fff 78%, transparent);   /* 浅 */ #1d1e1c 76% /* 深 */
--glass-line:         color-mix(in oklab, #fff 70%, transparent);   /* 浅 */ #fff 13%   /* 深 */
--glass-shadow:       0 1px 0 rgba(255,255,255,.5) inset, 0 2px 8px rgba(20,20,18,.03);
--blur:               saturate(190%) blur(22px);                    /* 深色 saturate(170%) blur(24px) */
```

使用方式：`background: var(--glass-bg); backdrop-filter: var(--blur); box-shadow: var(--glass-shadow); border: .5px solid var(--glass-line);` —— 已封装为 `.glass` 工具类。

**环境光** `--ambient`：页面底层 `body::before` 的两团径向渐变（左上绿 16%、右下蓝 14%），低透明度，只为给玻璃提供可模糊的色彩——玻璃没有它就糊不出层次。

### 2.4 间距 / 字号 / 圆角 / 动效

```
间距(4px 基数):  --s-1:4  --s-2:8  --s-3:12  --s-4:16  --s-5:20
                 --s-6:24  --s-8:32  --s-10:40  --s-16:64
字号:            --fs-xs:12  --fs-s:14  --fs-m:15  --fs-l:20  --fs-xl:26
圆角:            --r-s:8  --r-m:10  --r-l:14  --r-xl:20  --r-pill:999
三栏宽度:        --nav-w:248px  --list-w:380px(可拖 280–560，双击还原)
动效曲线:        --ease: cubic-bezier(.32,.72,0,1)      /* 标准缓动 */
                 --spring: cubic-bezier(.34,1.56,.64,1)  /* 回弹，进场/强调 */
```

**投影三档**（`--z1/z2/z3`）：0.5px 发丝描边 + 递增模糊阴影，颜色用 `color-mix` 跟随文字色，深浅主题自动适配。

### 2.5 Web Awesome 映射

组件库是 Web Awesome（`/vendor/webawesome/`），tokens.css 底部把全部 `--wa-*` 变量映射到上面的语义角色——**改主题只改 tokens.css，不要改 wa 组件**。字号 `--fs-s:14px` 为正文基准，line-height 1.55。

---

## 3. 整体布局架构

```
.app (grid, 100dvh)
┌──────────┬──────────┬───┬───────────────┐
│  nav     │  list    │rz │    detail     │
│ 248px    │ 380px    │ 0 │   1fr         │
│ (glass)  │ (glass-  │   │               │
│          │  top)    │   │               │
├──────────┴──────────┴───┴───────────────┤
│           capture-bar (glass)           │
└─────────────────────────────────────────┘
```

- `grid-template-areas: "nav list rz detail" / "bar bar bar bar"`
- 三栏均 `min-height:0` + 内部 `overflow-y:auto`，页面本身不滚
- 详情栏 `.d-wrap` 最大宽 **780px** 居中，padding `s-8`（移动端 `s-4`）
- `data-view` 状态机：`list` / `detail` / `plan`，plan 视图占列 2–5
- 窄屏断点 **880px**：单栏视图切换（list↔detail 翻页式），导航变抽屉（`translateX(-100%)` + scrim），resizer 隐藏；**1180px** 时 `--list-w` 降为 340px
- 移动端触控目标 ≥44px（`.btn`/`.nav-item`/`.icon-btn` 均放大）

---

## 4. 组件规范（主应用）

### 4.1 按钮

```css
.btn            /* 默认：fill 底 + pill 圆角，min-height 34px, padding 0 s-4 */
.btn.primary    /* accent 绿底 + 深字 on-accent，hover 加绿光阴影 */
.btn.danger     /* err-bg 底 + err 字 */
.btn.ghost      /* 透明底，hover fill */
.btn.sm         /* min-height 28px, 12.5px 字, padding 0 s-3 */
.btn.big        /* min-height 44px, padding 0 s-8 */
.icon-btn       /* 34×34 圆形纯图标钮，active scale(.9) */
```

交互：`hover → fill-hover`，`active → scale(.96) + fill-press`，`disabled → opacity .45`。
`icon-btn[aria-pressed="true"]` = 收藏金色态（`warn-52` + fill）。

### 4.2 卡片（条目卡 `.card`）

- 圆角 `--r-l`(14px)、`border: .5px solid var(--c-line)`、surface 底
- 内边距 `s-3 s-4`，卡间距 `s-2`，列表左右 margin `s-3`
- **聚光灯 hover**：`::after` 径向渐变跟随鼠标（`--mx/--my` 由 JS 写入），`180px` 半径、7% 文字色
- hover：`border-color → line-strong` + `--z2` 阴影
- **选中态** `[aria-selected="true"]`：`c-select-bg` 深底 + `c-select-text` 反色字 + `--z3`，次要元素降为 `select-text-2`
- `.card.checked`（批量勾选）：accent 8% 混合底 + accent 55% 描边；选中+勾选叠加态保留深底+绿描边
- 结构：`.t` 标题(15px/600/单行截断) → `.s` 摘要(13px/2行截断) → `.m` meta(12px/弱色)
- `.fav` 收藏星标：绝对定位右上 `warn-52` 金色实心；`.sel-box` 批量勾选圆点与之并存（`has(.fav)` 时右移 20px）

### 4.3 分段选择器 `.seg`（类型筛选）

- 胶囊容器 `c-fill` 底 + pill 圆角，padding 3px
- **滑块指示器** `::before`：surface 白块 + z2 阴影，`translateX/width` 由 JS 驱动，`.38s spring` 过渡——选中项"滑过去"
- `.chip-btn`：min-height 28px, 12px 字; `[aria-pressed]` 加粗 650
- `.seg-mini`：同款小号变体（抓取栏多图模式切换）

### 4.4 侧边导航 `.nav-item`

- min-height 34px（子级 `.sub` 30px/13px），padding `0 s-3`，圆角 `r-s`
- 图标 17px `text-3` 色，hover 文字行 `fill`
- **当前项** `[aria-current]`：select-bg 深底反色 + z1，图标/计数同步反色
- `.count` 计数：12px 弱色 tabular-nums；`.nav-badge`：accent 底白字 pill（pending 数量用）
- `.twirl` 展开箭头：11px svg，`aria-expanded` 旋转 90°，`.leaf` 叶子节点降透明
- `.nav-group` 分组标题：11px/600/字距 .08em/弱色
- `.col-sub` 集合子项：左侧 `inset 1px` 竖线表层级

### 4.5 标签系统

- `.tag-chip`（详情页）：pill 描边 chip，min-height 24px；`.ai` 为 AI 建议标签；悬停显示 `.x` 删除钮（16px 圆点）
- `.tag-add`：110px 宽的描边输入框同款 chip 样式
- `.kind`（卡片类型徽标）：11px/600/6px 圆角 fill 底；`skill`/`resource` 类型前置 6px 状态圆点 `c-dot`
- 卡片内 `.tag`：纯文字弱色（不是 chip）

### 4.6 Toast 堆叠 `.toasts`

- 位置：顶部居中 `top: s-4`，宽 `min(460px, 92vw)`，pointer-events 穿透（仅卡片本身可点）
- 堆叠效果：每条 `--i` 序号 → `translateY(i*10px) scale(1-i*.045)`，越旧越小越透明；**hover 整堆展开**（`i*54px`）
- 进场：`drop` keyframes 从 -24px 落入 + spring
- `.toast.err`：err-28@92% 深红底白字，按钮变白透明
- toast 内按钮：accent 绿底（"查看"类操作入口）
- 层级 z-index 90

### 4.7 弹窗 `.dlg`（原生 `<dialog>`）——统一集合浮层风格

- **所有弹窗统一为深色玻璃浮层**（原 colsheet 特例已推广为全局默认）：
  - 表面 `rgba(12,16,8,.55)` + `blur(16px) saturate(1.2)`，边框 `rgba(255,255,255,.1)`，圆角 `r-xl`，阴影 `0 24px 80px -20px rgba(0,0,0,.5)`
  - `::backdrop`：`rgba(8,10,6,.62)` 实色遮罩（不模糊），fade .3s
  - **液态金属 WebGL 背景**：`openDialog` 自动 `chromeBgHold()`（lib.js 单例，liquidChrome 绿色 `#9ecb6a`），透过半透明表面显示；close 事件异步派发，drop 前 setTimeout 校验 `dlg.open` 防 close→open 连发误拆
  - **深色语义**：`openDialog` 给元素加 `wa-dark` 类，内部所有 `--c-*` token 自动取深色值，内容组件零适配（`.wa-dark .field.check input` 等既有用法印证此模式）
  - `color-scheme: dark`：原生表单控件/滚动条跟随深色
- 宽 `min(680px, 94vw)`，高 `max-height 88dvh`
- 进场 `morph`：scale(.88)+translateY(18px)+blur(6px) → 清晰，`.45s spring`，transform-origin 50% 40%
- 结构：`.dlg-head`(17px/700 标题 `#e8f5d8`，头部按钮白色玻璃态 `rgba(255,255,255,.13)`，primary/danger 除外) → `.dlg-body`(滚动区，白色半透明滚动条) → `.dlg-foot`(`rgba(255,255,255,.05)` 底 + 白色发丝线)
- `.dlg.compact`：小弹窗 340px 宽、15px 标题、紧凑 padding——内容少时避免大留白
- `.dlg.colsheet`：集合视图 1100px 宽、`overflow:visible`（卡片 hover 浮起需要），其余样式已并入全局 `.dlg`
- `.dlg.pal`：命令面板 600px，56px 高输入行 + 52dvh 列表 + 底部快捷键提示条

### 4.8 表单 `.field`

- label：12.5px/600/text-2；`.hint`：12px/text-3
- 输入控件：min-height 38px、`r-m` 圆角、fill 底、`.5px c-line` 边
- hover → line-strong 边；focus → surface 底 + focus 边 + `0 0 0 2px` focus 光圈（25% 透明）
- `.field.check`：checkbox 行，accent-color 跟随主题（浅 n-10 / 深 n-98）
- `::file-selector-button`：自定义文件选择按钮样式
- `.pwd-wrap .eye`：密码可见性切换（26px 圆点定位右侧）

### 4.9 命令面板 `.pal`

- 输入行高 56px、17px 大字；列表项 min-height 40px
- `[aria-selected]` 选中项：select-bg 反色（kbd 同步反色）
- `.pal-grp` 分组标题 11px/600/.06em 字距；`.pal-foot` 底部提示条 fill 底

### 4.10 底部抓取栏 `.capture-bar`

- glass-strong 底 + 顶部 .5px 线，grid 第二行通栏
- textarea：pill 形（18px 圆角）fill 底，min-height 36px/max 160px，focus → surface + 2px focus 光圈
- `.dragover`：内描边 text 色提示可投放
- `.cap-thumbs`：悬浮在栏上方的缩略图条（64px 图 + 右上角删除圆钮），`.cap-imgs-mode` seg-mini 切换合并/拆分
- `.cap-recent`：最近抓取 chips 行

### 4.11 批量操作条 `.batch-bar`

- **悬浮胶囊**：absolute 居中 bottom s-4，pill 圆角，glass-strong + z3 阴影，`pop-in` spring 进场
- `.b-n` 选中计数：12.5px/700/ok 绿色 tabular-nums
- `.bb` 图标钮：38px 圆形 hover 上浮 -1.5px；`.danger` 红色、`.ghost` 弱化
- `.b-div` 1px 竖分隔线

### 4.12 详情页 `.detail`

- `.d-wrap`：780px 居中栏，顶部 `rise` 入场动画
- `h1`：26px/700/-.015em 字距，可点击编辑（hover fill 底 + focus 光圈）
- `.d-meta`：12.5px 弱色 meta 行，链接下划线 `line-strong` 色 + 3px offset
- `.d-summary`：16px/1.6 text-2 摘要
- `.body-box`/`.sect`：内容容器 `c-bg` 底 + inset .5px 线 + `r-l` 圆角；`.sect` 为 `<details>` 折叠分组，summary 46px 高 hover fill，twirl 旋转
- `.md`：Markdown 排版 15px/1.7；h1 20px/h2 17px/h3 15px；code pill 灰底；pre 灰底代码块；blockquote 左 3px 线；表格 .5px 行线；图片 max-520px 圆角可点击放大
- `.md-edit`：源码编辑态等宽字体 13.5px/1.75
- `.d-images`：auto-fill minmax(150px) 网格，图高固定 210px object-cover 顶对齐；hover scale(1.03)；删除钮 hover 显现
- `.rows`：定义列表行 min-height 40px，行间 .5px 分隔线
- `.diff`：版本 diff，add=ok-bg 绿/del=err-bg 红删除线

### 4.13 图片查看器 `.viewer` / 图解查看器 `.diagram-viewer`

- 全屏 scrim + blur(10px)；图片 max-92vw/82dvh contain，spring 缩放进场
- 控制钮：42px 圆形白 12% 透明底；prev/next 居中两侧、x 右上
- 图解查看器特例：顶部 `.dg-bar`（标题+操作按钮，白 12% 玻璃钮）+ iframe `.dg-frame` 920px 宽、浅色 `#f6f5f2` 底

### 4.14 骨架屏 `.skeleton` / `.sk`

- shimmer：`c-fill → c-fill-hover → c-fill` 300% 渐变扫过，1.4s linear
- 圆角 6px，骨架块纵向 gap 10px

### 4.15 提示与徽标

- `[data-tip]` 自定义 tooltip：上方弹出深底胶囊（select-bg 反色 11.5px/600）+ CSS 三角箭头，`.18s` 淡入
- `.dot-live`：7px 状态圆点 `c-dot` + 扩散脉冲环（1.6s）——表示"正在处理"
- `.job-pill`：11.5px 状态药丸（fill 底）；`.ok` 绿边、`.bad` 红边加粗
- `.job-why`/`.job-hint`：错误解释条（err 7% 底）与提示条（fill 底）

### 4.16 设置/分组卡 `.sec-card` + `.sec-title`

- sec-card：surface 底 + z1 + r-l 圆角，padding s-5/s-6；`.sec-h` 标题行 13px/650 + 底部分隔线
- `.sec-title`：12px/600/.06em 字距分组小标题
- `.io-btns` 导入导出按钮组；`.cand-list` 候选列表（行 hover fill-hover，底 .5px 线）；`.filepick` 文件选择行
- `.colhead`：集合视图头部（20px 图标底 + 名称 + 计数）

### 4.17 指北/功能导览 `.guide-*` / `.gt-*`

- `.dlg.guide-dlg`：导览弹窗 `min(1280px,96vw)`、`max-height:92dvh`
- `.guide-tabs`：seg-mini 分页签「功能导览 / 功能清单」
- `.guide-tour`：导览舞台，居中单列（min-height 400px）
  - `.gt-big`：76px 圆角色块（accent 14% 底 + 38px accent 图标 + z1），切步时 spring 重播
  - `.gt-kicker`：12px/700/.1em accent 组标（`收集 · 01`）
  - `.gt-title`：32px/800/-0.02em 大标题（≤640px 降 24px）
  - `.gt-desc`：15px/1.75 次级色说明
  - `.gt-chip`：12.5px/600 pill 标签，spring 递增弹入
  - `.gt-nav`：底部导航（30px 圆形箭头 + `.gt-dot` 拉伸进度圆点 + `.gt-count` 计数 `01 / 08`）
  - `.guide-prog`：2px 进度条 scaleX，4.5s/步自动轮播，hover 暂停
- `.guide-feats`：功能清单行式列表（独立 pane，无卡片边框堆叠）
  - `.guide-fgroup`：分组标签列 + 行列表（收集/AI 加工/组织/检索/导出）
  - `.guide-flab`：12px/700/.08em 字距分组名
  - `.guide-frows li`：40px 行高、accent 图标 + 80px 名称（13.5px）+ 弱色描述（13px），行间 .5px 发丝线
  - 窄屏（≤640px）：分组标签独占一行，名称不定宽

### 4.18 计划审核页 `.plan`

- 独占视图（grid-column 2/5），头/体/脚三段 glass 分隔
- `.plan-item`：surface 卡片 hover 上浮 -1px；`.off` 关闭态 opacity .45；checkbox 18px accent
- `.plan-row`：标签 chip 组 + `.lbl` 36px 宽列标签
- `.merge-row`：合并建议行 fill 底

### 4.19 文件夹卡 `.colcard`

- 特例卡片：182px min-height、24px 大圆角、固定米白 `#f4f7e4` 底（不跟随主题，是"实体卡片"隐喻）
- 封面 108px：**多层 radial-gradient 流体色块**（`--cf` 集合主题色驱动）+ backdrop blur
- 内容区左上角 84×32px"舌头"圆角盖住封面底缘（拟物文件夹效果）
- `.number` 30px/800 大数字统计 + `.unit` 单位
- hover：translateY(-5px) + 阴影加深（`.3s spring`）

### 4.20 右键菜单 `.ctx-menu` / `#moreMenu`

- 深色玻璃 `rgba(30,36,20,.96)` + blur(20px)（封面场景用深色保证对比）
- 菜单项 13px/500 padding 8/12 圆角 r-s，hover 白 12% 底
- `#moreMenu`（详情页 more 菜单）：标准 glass 主题适配版

---

## 5. 图标系统

- 图标库：**Lucide** 线性风格，内联 SVG sprite `public/img/icons.svg`
- 用法：`<svg class="ico"><use href="/img/icons.svg#i-search"/></svg>`
- 尺寸阶梯：`.ico-xs` 13 / `.ico-sm` 14 / `.ico` `.ico-md` 18 / `.ico-lg` 22 / `.ico-xl` 28
- 样式约定：`fill:none; stroke:currentColor; stroke-width:1.9; round caps` —— 颜色继承文字色，禁止单独着色（状态点除外）
- 现有 60+ 图标，命名 `i-{lucide名}`；新增图标从 Lucide 取同风格 path

---

## 6. 色彩使用规则（硬性）

1. **组件 CSS 只用语义变量**（`var(--c-*)`），禁止写死 hex——深浅主题自动适配
2. 例外：`.colcard`（实体卡片隐喻）、`.ctx-menu`（深色场景）、`.viewer`（全屏遮罩）、`.dlg`（统一深色玻璃浮层 + 液态金属背景，内部 token 由 `wa-dark` 类接管）允许局部固定色
3. 透明度混合一律 `color-mix(in oklab/srgb, ...)`，不用 `rgba` 硬编码（既有 rgba 代码是历史遗留，新代码用 color-mix）
4. 绿色强调面积 <10%；大面积色块必须中性灰
5. 状态色语义固定：绿=成功/主操作、红=错误/危险、黄=警告/收藏、蓝=仅环境光装饰（不用作 UI 强调）
6. 选中态统一用 `c-select-*` 反色块，不用 accent 色底——保持"深色块"一致性

---

## 7. 动效规范

| 场景 | 曲线 | 时长 | 关键帧 |
|---|---|---|---|
| 弹窗/浮层进场 | `--spring` | .3–.45s | scale(.88~.96)+translateY+blur → 清晰 |
| 卡片/列表入场 | `--ease`/`--spring` | .3–.4s | `rise`/`pop-in`/`d-enter` |
| hover/active 过渡 | `--ease` | .15–.2s | background/color/shadow |
| 分段器滑块 | `--spring` | .38s | translateX+width |
| 旋转箭头 | `--ease` | .2s | rotate(90deg) |
| 引导装饰 | — | 3–4.5s infinite | bob/sheen/pulse/shimmer |
| 骨架屏 | linear | 1.4s infinite | shimmer 背景位移 |
| 状态脉冲 | ease-out | 1.6s infinite | box-shadow 扩散环 |

- `prefers-reduced-motion: reduce` → 全部动画/过渡 0ms（tokens.css + app.css 双保险）
- `prefers-reduced-transparency` → 玻璃降级为纯色 surface

---

## 8. 可访问性

- `:focus-visible`：2px `c-focus` 外描边 + 2px offset + 6px 圆角
- `.skip` 跳转链接：屏外隐藏，focus 时滑入（accent 绿底）
- 所有图标按钮有 `aria-label`；导航/分段器/列表用 `role` + `aria-current`/`aria-pressed`/`aria-selected` 表达状态
- `.list-meta`、toasts 区 `aria-live="polite"`
- toast 堆叠 hover 展开保证可读
- 对比度：正文 n-10/n-98 on n-96/n-6 ≈ 15:1；弱文字 n-40/n-60 保证 ≥4.5:1

---

## 9. 快捷键

| 键 | 作用 |
|---|---|
| `Ctrl/⌘ + K` | 命令面板 |
| `/` | 聚焦搜索框 |
| `j` / `k` | 列表下/上移动选择 |
| `c` | 复制当前条目 |
| `s` | 收藏/取消收藏 |
| `Ctrl/⌘ + Enter` | 抓取栏确认保存 |
| `Ctrl/⌘ + V` | 任意位置粘贴 → 进抓取栏 |
| `Esc` | 关闭弹窗/抽屉/搜索框失焦（输入态不触发导航） |
| `←` `→` | resizer 键盘调宽（±16px） |

规则：输入框聚焦或弹窗打开时，单键快捷键全部屏蔽（`typing` 判断）。

---

## 10. 扩展端 UI 规范（`extension/`）

注入第三方网页，**必须样式隔离**：所有类名/ID 加 `__catch-`/`#__catch-` 前缀，z-index 用 `2147483646/7`（最大值域）。

### 10.1 浮球 `#__catch-fab`
- 46px 圆形，right/bottom 18px，可拖拽（cursor: grab），hover scale(1.1)
- 阴影：黑色投影 + 双层 ring（白 1.5px + 黑 2.5px）保证在任何网页背景上可见
- 内含 30px 圆角 logo 图

### 10.2 菜单 `#__catch-menu`
- 白 94% 玻璃 + blur(16px)，14px 圆角，min-width 176px
- 项：13px/500 padding 9/12 圆角 9px；`data-a="page"` 加粗为主操作
- 进场 `__catch-rise` spring

### 10.3 Toast `#__catch-toast`
- 底部居中深色胶囊（n-10 底 n-98 字），300px max-width
- 有"查看"动作时变可点（pointer-events）

### 10.4 选区暂存条 `#__catch-stashbar`
- 224×44px 可拖拽小条，跟随选区/可拖动
- 主按钮 `#90e203` 绿底深字；预览文字 12px 弱色

### 10.5 Popup（`popup.html` 内联样式）
- 宽 340px，Apple 系统灰体系：`--bg:#f5f5f7 --surface:#fff --text:#1d1d1f --muted:#86868b --line:#d2d2d7 --ac:#90e203`
- 输入框：13px 圆角白卡 + .5px 描边，focus 绿光圈 `0 0 0 3.5px rgba(144,226,3,.2)`
- 按钮：pri 绿底 `#1c2a00` 字（hover `#7fc802`）；sec 灰底
- active scale(.985)

### 10.6 Options（`options.html` 内联样式）
- 简化版同色系：max-width 480px，8px 圆角控件，pri 绿按钮
- 与 popup 不共享 CSS——两文件各自内联，改动需同步视觉

---

## 11. 图解生成器设计系统（`src/diagram-template.css`）

**独立的浅色 Apple 官网风系统**，由服务端注入 LLM 输出的 HTML，LLM 只准用已定义 class（防幻觉设计）。

### 11.1 Token（与主应用不同体系，勿混用）

```
中性底(70%):  --ink:#1d1d1f  --ink2:#424245  --ink3:#6e6e73  --ink4:#86868b
              --bg:#f5f5f7    --bg2:#fbfbfd   --silver:#e3e4e6  --ti:#b0ada8
              --line:#d2d2d7  --line2:#e8e8ed
辅助灰(20%):   --aux1:#8a8a8e  --aux2:#b0ada8
强调色(10%):  --blue:#2a6fdb  --green:#7bc47f  --orange:#f2a65a
              --purple:#9b8ccb  --pink:#f7c5d8   ← 纯色块非渐变，只做小面积点缀
```

### 11.2 版式规则

- `.wrap`：800px 居中，padding 0 32px
- `.hero`：padding 104/84px，h1 `clamp(40px,7vw,60px)`/700/-.02em；`.hl` 关键词纯蓝色高亮
- `.section`：margin-bottom 108px（大留白）；`.sec-head` mb 42px
- 组件间距：section 内多组件 `margin-top:36px`；cluster 间 20px

### 11.3 组件清单（LLM 可用 class）

| 组件 | class | 说明 |
|---|---|---|
| 要点网格 | `.grid2` + `.feature` | 最后选择；图标按 nth-child 循环四色（blue/orange/green/purple） |
| 因果链 | `.chain` | 节点+箭头，CSS 自动布局（LLM 不写坐标） |
| 流程 | `.flow` / `.steps` | 步骤序列 |
| 循环 | `.loop` | 环形迭代 |
| 金字塔 | `.pyramid` | 层级 |
| 分组 | `.cluster` | 分类集合 |
| 时间线 | `.tl` | 时间顺序 |
| 矩阵 | `.matrix` | 2×2 |
| 嵌套 | `.nest` | 包含关系 |
| 表格 | `.table` | 规整数据 |
| 对比 | `.vs-grid`/`.vs-card` | 双栏对比，tag 用 blue/orange 实色 pill |
| 统计 | `.stats`/`.stat` | 大数字指标 |
| 环形图 | `.donut` | 占比 |
| 中心辐射 | `.hub`+`.spoke` | 中心发散 |
| 层叠 | `.stack`/`.layer` | 分层，`.top` 深色焦点层 |
| 面板 | `.panel` | 28px 圆角浅灰容器 padding 8/40/40 |
| 页脚 | `.foot` | 结尾区 |

**配色哲学**（写给 LLM 的硬约束）：70% 中性灰打底、20% 同色系深灰辅助、10% 高饱和纯色只做小面积标记；每标题只高亮 2-4 个关键词；禁止自造 class/内联 style（`.dot` 换色、`.bar` 宽度除外）；禁止 emoji；图标一律内联 SVG lucide 风。

### 11.4 布局铁律

闭环/中心辐射组件的节点坐标由 CSS 自动计算——**LLM 绝不写 left/top/transform/坐标**，只给每个节点 `style="--i:索引;--n:总数"`。

---

## 12. 文件地图

```
public/
├── index.html          # 三栏骨架 + 主题初始化内联脚本 + catch.theme/catch.listW
├── css/
│   ├── tokens.css      # 全部 design tokens（改主题只动这个文件）
│   └── app.css         # 全部组件样式（888 行，按区块注释分节）
├── js/                 # 纯逻辑，class 名与 CSS 一一对应
└── img/icons.svg       # Lucide 图标 sprite

src/
├── diagram-template.css  # 图解生成器独立设计系统（浅色 Apple 风）
├── diagram.js            # 图解 prompt 工程（组件选型决策树在此）
└── figures.js            # 智能插图

extension/
├── content.css         # 注入端样式（__catch- 前缀隔离）
├── popup.html          # 弹窗（内联样式）
├── options.html        # 设置页（内联样式）
└── content.js          # 浮球/菜单/toast DOM 构建
```

---

## 13. 维护规则

1. **新增组件**：先查 app.css 既有模式能否复用 → 需要新组件时用语义变量 + 4px 间距基数 + 既有圆角档
2. **新增颜色**：先问能否用 `color-mix` 从现有 token 派生；确需新色则加入 tokens.css 色阶，不进组件
3. **深色模式**：只在 tokens.css 的 `.wa-dark` 块加映射；组件 CSS 出现 `prefers-color-scheme` 或 `.wa-dark` 选择器 = 设计异味（现有仅 2 处 checkbox accent 例外）
4. **响应式**：只用 880px / 1180px 两个断点；触控目标 ≥44px
5. **图解模板**：改组件样式要同步更新 `diagram.js` 的 CLASS 清单 prompt，否则 LLM 不知道新 class 存在
6. **本文档**：任何 token/组件/断点变更后同步更新本文件
