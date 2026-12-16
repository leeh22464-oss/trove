# SlideForge 落地页 UI/UX 规范

> 事实文档：数值摘自 `public/slideforge/` 下复刻的原站 CSS（`fcd3bcb087781e3e.css` 等），与 `slideforge.io` 一致。
> 本地复刻入口：`public/slideforge.html`（含原站 `main.js` 交互与 `hero-gl.js` WebGL 首屏）。

---

## 0. 设计基因

**"纸感工作室"风**：暖中性纸底 + 墨色文字 + 克制的钴蓝点缀 + 大量磨砂玻璃卡片。
与 Catch 的"大面积中性灰 + 单一荧光绿"不同——SlideForge 用**近白暖灰底 + 深墨文字 + 蓝色 accent + 衬线斜体点缀**，气质更偏编辑排版/杂志感。

核心手法：
1. **衬线斜体做视觉锚点**——所有大标题里的关键词用 Fraunces serif + 斜体 + 蓝色渐变（`.iri`），形成品牌记忆点。
2. **滚动驱动叙事**——hero、workflow、templates 三个区块用超长 sticky 滚动容器（240vh / 420vh），随滚动切换场景，代替传统分屏。
3. **玻璃拟态 + 细腻阴影**——卡片半透明白 + backdrop-blur，悬停时浮起并露出锥形渐变描边。
4. **WebGL 氛围层**——首屏 canvas 上的丝绸光带 + 漂浮幻灯片（three.js，CDN 动态加载），纯装饰、不承载信息。

---

## 1. Design Tokens（`.sf-landing` 作用域）

### 1.1 色彩

| Token | 值 | 用途 |
|---|---|---|
| `--bg` | `#f4f2ee` | 页面底（暖纸色） |
| `--bg2` | `#eceae4` | 次级底 |
| `--paper` | `#fbfaf8` | 卡片/纸面 |
| `--ink` | `#101016` | 主文字、主按钮底 |
| `--ink2` | `#34333d` | 次级文字 |
| `--mute` | `#6b6975` | 弱化文字/说明 |
| `--line` | `rgba(16,16,22,.09)` | 细分隔线 |
| `--line2` | `rgba(16,16,22,.14)` | 较强边线 |
| `--accent` | `#1f36b8` | 钴蓝：kicker、徽标、进度条 |
| `--accent-d` | `#142378` | accent 深色 |

**品牌渐变**：

| Token | 值 | 用途 |
|---|---|---|
| `--iri` | `linear-gradient(100deg,#1f36b8,#2a44d0 50%,#1f36b8)` | 衬线斜体文字、模板进度条 |
| `--chrome` | 金属银渐变（多段 `#8a8c93→#fff→#9a9ca2`） | 按钮/卡片 hover 的锥形描边 |
| `--iri-soft` | 灰蓝柔渐变 | 缩略图色块 |
| `--glass` | `rgba(255,255,255,.52)` | 磨砂玻璃底 |
| `--glass-b` | `rgba(255,255,255,.78)` | 玻璃描边 |

**阴影**（克制、分层）：
- `--shadow`：内高光 `inset 0 1px 0 #fff` + 远投影 `0 30px 80px -30px rgba(30,28,36,.22)` + 近投影 `0 8px 24px -12px rgba(30,28,36,.12)`
- 卡片 hover：`0 40px 90px -36px rgba(20,20,30,.35)`
- CTA orb：`filter: blur(60px)` 大色块光斑

### 1.2 圆角 / 字体 / 缓动

| Token | 值 |
|---|---|
| `--r` | `28px`（卡片基准圆角） |
| 圆角语言 | 按钮/标签 999px 胶囊；输入框 18px；卡片 28px；定价卡 32px；FAQ 22px；模板幻灯片 22px |
| `--sans` | `"Inter Tight", ui-sans-serif, system-ui, -apple-system, "Segoe UI"` |
| `--serif` | `"Fraunces", "Iowan Old Style", Georgia, serif`（斜体点缀） |
| `--mono` | `"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo`（kicker、计数、footer 列标题） |
| `--ease` | `cubic-bezier(.2,.7,.1,1)` |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)`（入场/悬停主缓动） |
| `--wrap` | `1280px`；`.wrap` 实际 `min(1280px, 100% - 48px)` |

字体加载：Google Fonts `Inter Tight`（100–900 可变，含斜体 300–500）+ `Fraunces` + `JetBrains Mono`，`font-display: swap`。

---

## 2. 版式结构（自上而下）

```
header#nav        固定顶部胶囊导航（居中浮动）
nav#rail          右侧固定章节圆点轨（desktop）
section#top.hero  240vh 滚动驱动双阶段首屏
section#manifesto 逐词权重/透明度显现的宣言
section#how       四步 workflow，sticky 场景轮播
section#features  8 张玻璃演示卡片网格
section#templates 420vh 横向滚动模板画廊
section#mcp       MCP 服务器介绍 + 终端演示
section#pricing   Monthly/Yearly 切换 + 双定价卡
section#faq       左 sticky 标题 + 右手风琴
section#start     CTA + footer（巨型描边字标）
```

### 2.1 导航 `.nav`
- `position: fixed; inset: 14px 0 auto`，居中胶囊 `.nav__pill`（`border-radius:999px`，半透明底 + blur）
- 链接 14.5px / `--ink2`，hover 圆角底 `rgba(16,16,22,.06)`；右侧 Sign in + "Start free" 实心按钮
- 移动端收进 `.mobile-menu`（圆角 24px 毛玻璃下拉）
- `.rail`：右侧固定章节指示器，5px 圆点 → 当前项拉长为 18px 高条 + accent 色，hover 出章节名胶囊

### 2.2 Hero `.hero`（滚动剧本）
- 外层 `height: 240vh`，内层 `.hero__sticky` 吸顶 100vh
- **Stage 1**（`--s1` 驱动）：居中超大标题 `clamp(64px,11.6vw,200px)`、`line-height:.86`、`letter-spacing:-.06em`、字重仅 **250**；副题 `clamp(16–19px)` + 双 CTA；随滚动上移/缩小/模糊淡出
- **Stage 2**（`--s2` 驱动）：左侧浮现"简报输入框"合成 UI（`.compose`），右下角 mono 小字元信息；WebGL canvas `#gl` 垫底
- 底部 16vh 渐隐遮罩融入 `--bg`

### 2.3 Manifesto
- `clamp(34px,5.4vw,88px)` 大字宣言，逐词 `.wd` 控制 `font-weight`（180→400）与 `opacity`（.22→1）随滚动点亮——"文字逐渐加粗显影"的招牌动效
- `.serif em` 内词权重按 `calc(w*.75+60)` 二次映射

### 2.4 Workflow `.how` / Features `.features`
- `.how`：左文案（四步 01–04）+ 右侧 `.scene` 轮播舞台，4 个场景（输入简报 → AI 生成骨架 → 编辑微调 → 导出 PPTX）随滚动/点击切换，`view-transition-name` 做过渡
- `.features`：8 张 `.card`，每张顶部是**可交互的微型演示**（多模型连线动画、语气切换分段器、语言轮播、文件堆叠、历史列表等），"Every card below is live"

### 2.5 Templates `.templates`
- `height: 420vh` sticky 舞台，`.templates__track` 横向滚动 7 张 16:9 幻灯片（`clamp(300px,46vw,720px)` 宽）
- 每张 `.tpl__slide` 是独立配色的微型幻灯片（kicker + 大标题 + serif 斜体）；底部 `.templates__bar` 进度条用 `--iri` 渐变
- 计数器 `.templates__count` 大号 mono 数字 "01 / 07"

### 2.6 MCP / Pricing / FAQ / CTA / Footer
- `.mcp`：左文案右终端窗口（agent 对话流：generate → status → export），背景双层径向渐变光斑
- `.plans`：双卡 grid（1.25fr / 1fr）；**Pro 卡用 `conic-gradient` + `@property --hue` 旋转描边**（`spin-hue 6s`），普通卡静态描边
- `.faq`：`details/summary` 手风琴，22px 圆角毛玻璃，展开态底色加深 + 阴影；左侧标题 `position: sticky; top:120px`
- `.cta`：居中超大标题 + 三个 `blur(60px)` 漂浮色球（`float 12s alternate` 错相位）
- `.footer__word`：`clamp(80px,19vw,320px)` 字重 200 的 "SlideForge" 渐隐描边字标压轴

---

## 3. 组件规范

### 3.1 按钮 `.btn`
- 基础：胶囊 `999px`、`--h` 高度档（sm 38 / 默认 48 / lg 52–56）、`font-weight:550`、`font-size:14–16.5px`、`letter-spacing:-.01em`
- `.btn--ink`：墨色实心 + 内高光；hover `translateY(-1px)` + 蓝色投影 `0 18px 40px -12px rgba(31,54,184,.55)`；`:before` 隐藏的 conic 渐变描边 hover 时旋转显现（`spin-hue 3s`）
- `.btn--glass`：半透明白 + `blur(16px) saturate(160%)` + 白描边 + 内高光；hover 提亮
- 所有按钮 hover 时内部 svg `translateX(3px)`（方向暗示）

### 3.2 卡片 `.card`
- `border-radius:28px`、`min-height:340px`、半透明白底 + `blur(20px) saturate(160%)`
- 描边用 `conic-gradient` + `mask` 实现**沿鼠标方向的流光边框**（`--mx/--my` 跟随指针，`--hue` 旋转）
- hover：`translateY(-4px)` + 加深阴影 + 描边显现

### 3.3 徽标 / 标签
- `.badge`：mono 11px 全大写、accent 蓝 10% 底 + 蓝字、胶囊
- `.tone__seg button`：12.5px 语气切换 pill，选中态墨色反白
- `.kbd-hint`：快捷键提示条（`↑↓` 滚动、`⌘K` 跳转、`esc` 关闭、`1–9` 直达）

### 3.4 表单拟物 `.compose`
- 白底 `border-radius:18px` 输入框 + chips 行（语言/语气/页数）+ 墨色胶囊提交按钮——直接复刻产品内"简报"UI 作为营销素材

---

## 4. 动效系统

| 类别 | 规则 |
|---|---|
| 缓动 | 进入/强调用 `--ease-out`（`.16,1,.3,1`），状态过渡用 `--ease`；hover 位移普遍 `translateY(-1~-4px)`，时长 0.3–0.6s |
| 关键帧 | `spin-hue`（描边旋转）、`float`（CTA 色球）、`build`（模型骨架条生长）、`dash`（连线流动）、`ch-in`/`pal-in`（字符/面板入场）、`vt-in/out`（view-transition）、`scan`/`shimmer`/`pulse`/`blink`（终端与加载态） |
| 滚动驱动 | hero `--s1/--s2`、manifesto 逐词、templates 进度条均由 `main.js` 监听 scroll 写 CSS 变量；容器高 220–420vh 制造 scrub 区间 |
| 循环动画 | 模型连线 `dash`、卡片内微演示、语言词轮播、CTA 色球——全是 CSS/JS 循环，无 Lottie |
| 降级 | `@media (prefers-reduced-motion:reduce)` 全局降级；`.manifesto` 在 reduced-motion 下 `--o:1;--w:400!important` 直接全显 |
| WebGL | `hero-gl.js`：three.js CDN 动态 import，丝绸光带 + 组装成牌的幻灯片平面；`?capture` 参数可冻结帧用于截图 |

---

## 5. 响应式

断点：`1080px` / `860px` / `720px`。

- `≤1080px`：hero 标题降至 `clamp(52px,16.5vw,92px)`、容器 220vh；`.how`/`.faq` 双栏折叠；`.plans` 单列
- `≤720px`：导航收进汉堡 + `.mobile-menu`；`.templates__track` 卡片宽 `46vw`；footer 字标 `19vw`；按钮 `--h` 降至 52px
- 触控：`viewport-fit=cover`、`user-scalable=yes`（刻意允许缩放，利于可访问性）

---

## 6. 可访问性与细节

- 语义化：`section` + `aria-labelledby`、`nav#rail` 圆点 `aria-current`、FAQ 原生 `details/summary`（免 JS 可用）
- 焦点可见、kbd 快捷键体系、`role="status"` 的 kbd-hint 播报
- `scroll-behavior` 配合 rail 平滑定位；`text-wrap: balance/pretty` 用于标题
- 邮箱经 Cloudflare email-decode 混淆；footer 双语"仅 slideforge.io 域名有效"声明条

---

## 7. 与 Catch UI-SPEC 的对照

| 维度 | Catch | SlideForge |
|---|---|---|
| 底色 | `#f5f5f4` 冷中性灰 | `#f4f2ee` 暖纸色 |
| 强调色 | 荧光绿 `#90e203`（点缀） | 钴蓝 `#1f36b8`（accent + 渐变文字） |
| 标题字体 | 系统黑体重 650–760 | Inter Tight **250–330 极细字重** + Fraunces serif 斜体 |
| 圆角 | 8–10px 小组件 / 20px 弹窗 | 18px 输入 / 28px 卡片 / 32px 定价 / 999px 胶囊 |
| 玻璃 | 少量磨砂 | 大量 `blur(20px) saturate(160%)` 卡片 |
| 动效 | spring 回弹、语义化 | scrub 滚动叙事 + conic 描边流光 |
| 气质 | 工具型、密度优先 | 编辑排版型、展示优先 |

复刻页如需向 Catch 设计基因靠拢（如把 `#1f36b8` 换成 `#90e203`、去掉衬线斜体），改 `public/slideforge/fcd3bcb087781e3e.css` 中 `.sf-landing` 的 token 即可全局生效。
