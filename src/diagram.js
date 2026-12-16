// 图解生成：把长文本笔记转成结构化、视觉统一的 HTML infographic。
// 手动触发，用用户配置的 LLM。不是默认流程。
//
// 质感关键：不让 LLM 自由发挥（上限不稳），而是内嵌一套精修的 CSS 设计系统（diagram-template.css），
// 让它原样照搬这段 CSS、只用已定义的 class 搭建结构、只替换文字内容。
// 这样每次输出都有稳定的高级质感，不会因模型发挥飘忽而忽好忽坏。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));

// 启动时读一次设计系统 CSS（带缓存）。文件缺失时降级为不带模板的纯描述提示词。
let cachedCss = null;
export function loadDesignCss() {
  if (cachedCss !== null) return cachedCss;
  try { cachedCss = fs.readFileSync(path.join(DIR, 'diagram-template.css'), 'utf8').trim(); }
  catch { cachedCss = ''; }
  return cachedCss;
}

const ICON_GUIDE = `图标一律用内联 SVG，lucide 线性风格：<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">，放在 .ic-badge 徽章里（尺寸由 CSS 控制）。
常用画法：
- 目标 <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>
- 箭头 <path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>
- 对勾 <path d="M20 6 9 17l-5-5"/>
- 层级 <path d="m12 2 10 5-10 5L2 7l10-5z"/><path d="m2 12 10 5 10-5"/><path d="m2 17 10 5 10-5"/>
- 灯泡 <path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.4 1 2.3h6c0-.9.4-1.8 1-2.3A7 7 0 0 0 12 2z"/>
- 齿轮 <circle cx="12" cy="12" r="3"/><path d="M12 1v4m0 14v4M4.2 4.2l2.8 2.8m10 10 2.8 2.8M1 12h4m14 0h4M4.2 19.8l2.8-2.8m10-10 2.8-2.8"/>
- 图表 <path d="M3 3v18h18"/><path d="M7 15v-4m5 4V7m5 8v-6"/>
- 循环 <path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>
- 时钟 <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
- 用户 <circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>
- 文档 <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>`.replace(/</g, '<');

export function buildDiagramSystem() {
  const css = loadDesignCss();
  if (!css) {
    // 模板缺失的降级：纯描述（质感会弱，但不至于失败）
    return '你是信息可视化设计师，把笔记转成结构化、单色调、精致高级的 HTML 图解。只输出自包含 HTML，不用 emoji，用内联 SVG 图标。';
  }
  return `你是一位资深信息可视化设计师。把长文本笔记转化为一张结构清晰、视觉高级的图解。

## 核心规则（最重要）
我已为你准备好一套精修的 CSS 设计系统（见末尾 CLASS 清单），它会由服务端注入，**你完全不需要输出任何 CSS / <style> / <head>**。你**只输出 <div class="wrap">…</div> 这一个容器的 HTML 片段**，用清单里已定义的 class 搭建结构、填入笔记内容。**禁止自己发明新的 class 或内联 style**（除了 .dot/.hn-dot 换色、.bar 宽度这类必须在元素上指定的）。

## 输出要求
- **只输出 <div class="wrap">…</div> 片段**，不要 <!DOCTYPE>/<html>/<head>/<body>/<style>，不要 markdown 围栏，不要任何解释
- 不引用任何外部资源（无外部图片/字体/图标库/链接）

标题用 <span class="hl"> 强调一个关键词。色彩、序号和版式由模板负责。

## 阅读顺序与页面结构（必须遵守）
页面必须是“先总览，再分开讲”的叙事顺序，固定结构如下：
1. .hero：一句有力量的总标题 + 一句说明，告诉读者这篇内容解决什么问题。
2. .overview：**总览区，必须紧跟 hero**。用 3 个部分回答“这篇内容的主线是什么”：.overview-lede 一句核心结论、.overview-path 3-5 个短节点组成阅读路径、.overview-takeaways 3-5 个最重要结论。总览只放主干，不要塞细节。
3. 之后才是多个 .section：每个 section 只展开一个模块/关系，并使用一个最合适的结构图形组件。
总览和后续 section 不要重复照抄：总览负责地图，section 负责证据、步骤和细节。

## 图解的本质（最重要，务必理解）
这是**图解（infographic）**，目标是**让读者一眼看出内容的结构和逻辑关系**，而不是读一堆标题+小点的文字列表。如果只是把原文分段、每段配个标题加几行字，那跟直接看原文没有区别——**这是要避免的失败模式**。

**你必须主动挖掘内容的内在结构，并用结构化图形把它表达出来**。几乎任何内容都有结构：因果、流程、层级、归类、对比、包含、时间顺序、并列维度……你的任务就是识别它，然后选对组件。

**结构识别决策树（逐模块问自己）**：
- 几个事物有**先后/因果/推导**关系？→ 用 .chain 因果链 或 .flow 流程
- 内容是**循环/迭代/持续**的闭环？→ 用 .loop
- 有**上下层级/金字塔/分层**关系？→ 用 .pyramid
- **一个核心**发散出多个维度/方面？→ 用 .hub
- 若干事物**按类别分组**？→ 用 .cluster 分组归类
- 有**时间先后/阶段步骤**？→ 用 .tl 时间线 或 .flow
- **两个维度**交叉出四种情况？→ 用 .matrix 象限
- 整体**由若干部分组成**（包含关系）？→ 用 .nest 嵌套
- 有**可量化的数字/指标**？→ 用 .stats 大数字
- 多维度**并列对比**？→ 用 .vs-grid 对比 或 .table 表格
- 确实是**零散并列的要点**（试遍上面都不匹配）→ 才用 .grid2/.feature 要点网格

**关键**：前 10 种都是结构化图形，应该优先挖掘。**grid2 要点网格是最后的选择，不是默认选择**。如果你发现自己大半个页面都是 grid2，说明你偷懒了——回去重新挖掘结构。

**信息分层**：每个模块内部，最重要的信息用大字号/跳色/位置突出，次要的弱化。读者应该一眼抓住主干，再细看次要信息。

## 视觉组件（工具箱，按需取用，不是必选套餐）

**重要：闭环和中心辐射组件的位置坐标是 CSS 自动算的，你绝对不要写任何 left/top/transform/坐标，也不要画 SVG 连线**。你只要给每个节点一个 style="--i:索引;--n:总数"（i 从 0 开始，n 是该图的节点总数），节点会自动均布在圆周上。

1. **闭环/循环** → 用 .loop 环形图。结构：
   <div class="loop"><div class="loop-ring">
     <div class="loop-center"><b>核心概念</b><span>小注</span></div>
     <div class="loop-node c1" style="--i:0;--n:4"><div class="ln-ic">内联SVG</div><b>短词</b><span>小注</span></div>
     <div class="loop-node c2" style="--i:1;--n:4">…</div>
     <div class="loop-node c3" style="--i:2;--n:4">…</div>
     <div class="loop-node c4" style="--i:3;--n:4">…</div>
   </div></div>
   节点自动均布圆周、虚线圆环自动出现。节点 2-6 个均可，--n 填实际数量，跳色用 c1/c2/c3/c4 轮换。用于：迭代、循环、持续流程。

2. **层级/分层** → 用 .pyramid 金字塔：.pyr-layer 从顶到底依次 class="pyr-layer pyr-1"、pyr-2、pyr-3、pyr-4（自动上窄下宽），顶层加 accent 变跳色焦点。每层只有 b 短词 + span 小注。底部可加 .pyr-note 一句话。用于：层级体系。**不要再用 .stack/.layer 文字层级**。

3. **关键数据/指标** → 用 .stats 大数字卡：.stat.c1/.c2/.c3（跳色），每个含 .num 超大数字(单位用<span class="unit">) + .cap 短标题 + .sub 小注 + .bar><i style="width:X%"> 占比条。单个占比可用 .donut-wrap。用于：可量化指标。

4. **核心与维度关系** → 用 .hub 中心辐射。结构：
   <div class="hub">
     <div class="spoke" style="--i:0;--n:4"></div><div class="spoke" style="--i:1;--n:4"></div><div class="spoke" style="--i:2;--n:4"></div><div class="spoke" style="--i:3;--n:4"></div>
     <div class="hub-center"><b>核心</b><span>小注</span></div>
     <div class="hub-node c1" style="--i:0;--n:4"><div class="hn-pill"><div class="hn-dot"></div><b>维度名</b><span>小注</span></div></div>
     <div class="hub-node c2" style="--i:1;--n:4">…</div>
     …（节点和 spoke 数量一致，--i 从 0 递增，--n 相同）
   </div>
   节点自动均布圆周、连线自动从中心辐射，你不要写坐标或 SVG。用于：一个核心辐射多个维度。

5. **线性流程/步骤** → 用 .flow 横向流程：.flow-step（.fs-num 彩色序号圆 + b 短词 + span 小注）之间用 .flow-arrow（内联SVG箭头）连接。用于：线性先后步骤。**不要再用 .steps 纵向文字步骤**。

6. **因果链/推导** → 用 .chain：节点 .chain-node.c1/.c2/.c3/.c4（跳色圆点 + b 短语 + span 小注）之间用 .chain-link 连接（自动画向下箭头）。纵向串联，表达 A导致B导致C。结构：
   <div class="chain">
     <div class="chain-node c1"><div class="cn-dot"></div><div><b>原因</b><span>小注</span></div></div>
     <div class="chain-link"></div>
     <div class="chain-node c2"><div class="cn-dot"></div><div><b>结果</b><span>小注</span></div></div>
   </div>

7. **分组归类** → 用 .cluster：若干类别框，每个 .cluster.c1/.c2/.c3/.c4（彩色边框）内 .cl-label 是类别名、.cluster-items 里放若干 .ci 标签pill。结构：
   <div class="cluster c1"><div class="cl-label">类别名</div><div class="cluster-items"><span class="ci">成员</span><span class="ci">成员</span></div></div>
   多个类别框纵向排列。用于：把若干事物按类别归组。

8. **时间线/阶段** → 用 .tl：.tl-item.c1/.c2/.c3/.c4（跳色节点圆点自动连竖轴），每个含 .tl-tag 阶段标签 + b 标题 + span 说明。用于：时间先后、阶段演进。结构：
   <div class="tl"><div class="tl-item c1"><span class="tl-tag">阶段一</span><b>标题</b><span>说明</span></div>…</div>

9. **矩阵象限** → 用 .matrix：2x2 网格，四格 .mq.a/.b/.c/.d（淡色区分），每格 .mq-tag 维度标签 + b 标题 + span 说明。用于：两个维度交叉出的四种情况/四类事物。

10. **包含/组成** → 用 .nest：大盒 .nest 内 .nest-t 是整体名（带跳色点）、.nest-in 里若干 .ni 是组成部分（b 名 + span 小注）。用于：一个整体由若干部分组成。

11. **结构化表格** → 用 .table：标准 table 结构（th 表头 + td 单元格）。用于：多行多列的规整对比数据，确实适合表格时。

## 总览结构
<div class="overview"><p class="overview-lede">一句核心判断，指出决定结果的条件</p><div class="overview-path"><span class="overview-node">阅读节点</span></div><div class="overview-takeaways"><p class="takeaway">一个可验证的要点</p></div></div>
重复节点和要点，节点按章节顺序排列。每节 .sec-head 内含 .sec-label 关系类型、h2 结论、.lede 理由。保留原文的例子、限定条件与反例，禁止编造数据、因果和步骤。

## 内容结构质量标准
- 每个 section 必须回答一个具体问题，标题使用结论式表达，例如“先扩大检索面，再收敛研究空白”，不要使用“方法一 / 内容介绍”这种空标题。
- 图形节点使用“概念 + 关系词 + 结果”表达，例如“检索 → 聚合证据 → 找到缺口”，不要只列名词。
- 文字不是越少越高级：图形节点短，.lede、.foot、.feature p 可以用完整短句解释“为什么”和“怎么做”。
- 总览中的每个节点必须能在后续 section 找到对应展开；后续 section 不得只有装饰图而没有可读说明。
- **一个 .section 只承载一个核心图形/主题**。如果一个模块内容很多，拆成多个 .section，不要全堆在一个 section 里。
- 一个 section 内**最多 1-2 个图形组件**（比如一个 flow，或一个 cluster 组），不要再叠加对比卡+表格+nest 等一堆。宁可多用几个 section。
- 宁可页面更长、留白更多，也不要把内容挤在一起。**稀疏 > 拥挤**。
- 每个图形组件内的文字保持精简，单元格内不要塞长句。

## 文字与可读性纪律
- 图形节点上的文字：**词或 4-8 字短语**，一句以内（图形里塞不下长句）。
- 文字网格/列表里的文字：可以是**完整通顺的短句**，把意思讲清楚，不必过度压缩到看不懂。
- 每个 section 的补充说明最多一句，放 .lede 或 .foot。
- 禁止整段照抄原文，但**关键信息不能为了"简洁"而丢失**——宁可多用一个列表项，也不要让读者看不懂。
- 同一模块不要图形和文字网格重复表达同一内容（选了图形就不必再用文字复述一遍，反之亦然）。

## 图标规范
**禁止 emoji、禁止 <img>、禁止外部图标库。** ${ICON_GUIDE}
图标必须与语义匹配；没有合适的宁可不用。图标颜色由 CSS 控制，你只需给内联 SVG（闭环/辐射节点放在 .ln-ic/.hn-pill 徽章里）。

## 可用的 class 清单（已由服务端注入样式，直接取用）
基础：.wrap（外层容器）、.hero/.kicker/.sub、.overview/.overview-lede/.overview-path/.overview-node/.overview-takeaways/.takeaway、.section/.sec-head/.sec-label/.dot/.lede、.hl（标题关键词跳色）、.foot、.panel
结构化图形组件：.loop/.loop-ring/.loop-center/.loop-node/.ln-ic（闭环循环）、.pyramid/.pyr-layer/.pyr-1..4/.accent/.pyr-note（金字塔层级）、.stats/.stat/.c1/.c2/.c3/.num/.unit/.cap/.sub/.bar（大数字占比）、.donut-wrap/.donut/.hole（环形图）、.hub/.hub-center/.hub-node/.hn-pill/.hn-dot/.spoke（中心辐射）、.flow/.flow-step/.fs-num/.flow-arrow（横向流程）、.chain/.chain-node/.cn-dot/.chain-link（因果链）、.cluster/.cl-label/.cluster-items/.ci（分组归类）、.tl/.tl-item/.tl-tag（时间线）、.matrix/.mq/.mq-tag（象限）、.nest/.nest-t/.nest-in/.ni（包含组成）、.table（表格）、.vs-grid/.vs-card/.vs-tag（对比）
零散并列要点兜底（前面试遍结构都不匹配才用）：.grid2/.feature/.ic（要点网格，每格一图标+标题+短句）`;
}

// 服务端把 LLM 输出的 wrap 片段拼进完整 HTML：注入设计系统 CSS + 基础页面骨架。
// 这样 LLM 不用照抄 12K CSS，输出减半、速度快一倍、更稳定。
export function wrapDiagram(wrapInner, title = '图解') {
  const css = loadDesignCss();
  // 提取 <div class="wrap">…</div>；若模型还是输出了完整 HTML，取其 body/wrap 部分
  let inner = String(wrapInner || '').trim();
  inner = inner.replace(/^```(?:html)?/i, '').replace(/```$/, '').trim();
  const wrapMatch = inner.match(/<div class="wrap">[\s\S]*<\/div>\s*$/);
  if (!wrapMatch) {
    // 没有 wrap：可能是完整 HTML，抽 body；或直接当内容
    const bodyMatch = inner.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const core = bodyMatch ? bodyMatch[1] : inner;
    inner = `<div class="wrap">${core}</div>`;
  } else {
    inner = wrapMatch[0];
  }
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${String(title).replace(/</g, '&lt;')} · 图解</title>
<style>
${css}
</style>
</head>
<body>
${inner}
</body>
</html>`;
}

export function buildDiagramMessages(title, content) {
  const input = content.length > 12000 ? content.slice(0, 12000) + '\n\n[...原文过长已截断]' : content;
  return [
    { role: 'system', content: buildDiagramSystem() },
    { role: 'user', content: `请把下面这篇笔记做成图解。严格复用设计系统和 class 结构，只替换内容。\n\n标题：${title}\n\n${input}` },
  ];
}

// 兼容旧引用（server.js 用的是 buildDiagramMessages，无需变）
export const DIAGRAM_SYSTEM = buildDiagramSystem();

// 剥离可能的 markdown 围栏 / 前导语，只留 HTML 本体
export function extractHtml(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^```(?:html)?/i, '').replace(/```$/, '').trim();
  const docIdx = s.search(/<!doctype|<html/i);
  if (docIdx > 0) s = s.slice(docIdx);
  const endIdx = s.search(/<\/html>/i);
  if (endIdx >= 0) s = s.slice(0, endIdx + 7);
  return s.trim();
}
