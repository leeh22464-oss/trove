<div align="center">

<svg width="88" height="88" viewBox="0 0 32 32" aria-hidden="true">
  <defs>
    <linearGradient id="lgBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3c39"/><stop offset="1" stop-color="#0f100f"/></linearGradient>
    <radialGradient id="lgDot" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#d4ff7a"/><stop offset="1" stop-color="#90e203"/></radialGradient>
  </defs>
  <rect width="32" height="32" rx="9" fill="url(#lgBody)"/>
  <rect x=".5" y=".5" width="31" height="31" rx="8.5" fill="none" stroke="#ffffff" stroke-opacity=".16"/>
  <path d="M21.7 11.2A7.4 7.4 0 1 0 21.7 20.8" fill="none" stroke="#fafafa" stroke-width="2.8" stroke-linecap="round"/>
  <circle cx="22.6" cy="16" r="2.3" fill="url(#lgDot)"/>
</svg>

# Catch

### 本地优先的 AI 内容收集与再加工工具

把散落在小红书、B 站、知乎、公众号里的干货 —— prompt、长文、几百条评论 ——
一键收进本机数据库。自动清洗、图片 OCR、AI 总结观点、生成图解。
**你的数据只存在你自己的电脑上。**

[![Node](https://img.shields.io/badge/Node-%E2%89%A522.5-339933?logo=node.js&logoColor=white&style=flat-square)](https://nodejs.org)
[![License](https://img.shields.io/badge/License-MIT-90e203?style=flat-square)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-171%20passing-brightgreen?style=flat-square)]()
[![GitHub stars](https://img.shields.io/github/stars/leeh22464-oss/trove?style=flat-square&logo=github)](https://github.com/leeh22464-oss/trove)

![Catch 主界面](docs/img/main-ui.png)

</div>

---

## 产品逻辑

<div align="center">

**抓取** &nbsp;→&nbsp; **清洗** &nbsp;→&nbsp; **AI 消化** &nbsp;→&nbsp; **可直接使用**

</div>

收藏夹的死穴是「收了就忘」。Catch 的思路不同：
抓取只是起点，AI 帮你把内容消化成可以直接用的东西——图解、观点报告、结构化标签。

---

## 功能

### 收集

| 渠道 | 方式 |
|---|---|
| 网页 | 粘贴链接自动抓正文（Readability 提取，保留标题/摘要/来源） |
| 浏览器扩展 | Chrome / Edge MV3：右键菜单、快捷键、页面浮球；存整页 / 选区 / **评论区**；选区暂存条可跨页累积合并 |
| 截图 | 任何位置 `Ctrl+V` 贴图入库，自动 OCR 识别文字 |
| 聊天记录 | ChatGPT / Claude 导出 JSON、纯文本对话，自动挑出 prompt 入库 |
| 批量 | `=====` 分隔多条一次入库 |
| 去重 | URL 规范化 + sha256 精确去重 + simhash 近似去重，重复内容自动提示 |

**评论抓取**（扩展「抓当前评论」）

- 平台专用提取：小红书、B 站（Shadow DOM / lit 组件 `__data` 直读）、知乎、微博、微信公众号
- 高赞优先：B 站按点赞数排序，限额内高赞评论优先进入总结
- 楼中楼展开：自动点开「共 N 条回复」，深层讨论不丢
- 可选自动滚动：懒加载评论区自动滚动（默认关闭，防卡顿）
- 抓完直达：toast 带「查看」按钮，一键跳到详情页看总结

适合看完视频想知道「大家都怎么说」、调研话题舆论风向、把评论区当用户调研素材。

### AI 加工（可选，OpenAI 兼容接口）

- **评论总结**：共识 / 分歧 / 经验建议 / 待核实问题 四段式报告
- **长文图解**：11 种结构化组件按内容自动选型——因果链、分组、时间线、矩阵、嵌套、表格、对比、统计、流程、循环、中心辐射；生成可全屏查看的 HTML 信息图
- **智能插图**：视觉模型分析配图，自动圈出图表/流程/代码等信息区，裁切插回正文「关键图示」
- **内容分类**：先生成分类方案、逐条确认后才落库，支持整体撤销
- **标签治理**：嵌套标签、别名合并、pending 审批队列，防止 AI 标签爆炸
- **防幻觉校验**：AI 改写需过重叠率 + 覆盖率双重校验，过度精简自动拒绝并保留原文

### 组织管理

- **集合**：自定义文件夹归类，卡片式封面视图，集合内可再分组
- **标签**：手动 + AI 建议双轨，支持嵌套层级
- **状态流转**：收藏 / 归档 / 回收站，删除进回收站可恢复或彻底清空
- **条目间链接**：笔记互相引用，详情页可跳转
- **版本历史**：每次 AI 改写 / 编辑 / 清洗自动快照，一键回滚任意版本；`raw` 原文永不丢，可随时还原
- **批量操作**：勾选多条 → 悬浮操作条批量打标签 / 归档 / 删除 / 合并
- **条目合并**：多条内容合并为一条，自动拼接正文与图片

### 检索与浏览

- **智能搜索**：中文子串匹配 + `tag:` `kind:` `source:` `is:favorite` `has:image` `"短语"` `-排除` 语法；搜索词可保存复用
- **命令面板** `Ctrl+K`：跳转页面、执行操作、按标签/集合/条目直达
- **三栏工作台**：导航 / 列表 / 详情，列表宽度可拖拽（双击还原），窄屏自动切换单栏
- **键盘流**：`/` 聚焦搜索、`j`/`k` 移动、`c` 复制、`s` 收藏、`Ctrl+V` 任何位置粘贴抓取
- **深浅主题**：跟随系统或手动切换，localStorage 持久化

### 导入导出

- **导出**：JSON 全量 / Obsidian vault / `prompts.md` 合集 / 单条 Skill zip / PDF / Word
- **导入**：JSON 备份恢复 / Obsidian vault 导入 / 聊天记录导入
- **设置页**：LLM、OCR、自动化开关、capture token 全部可视化配置，支持连接测试

### 工程细节

- **原文永不丢**：`raw` 全量保留，清洗 / AI 改写一键还原，版本历史可回溯
- **图片 OCR**：PaddleOCR 托管 → 自建服务 → 多模态 LLM 三级降级链
- **后台任务**：清洗 / 分类 / 总结 / OCR 走队列 + SSE 实时推送进度，指数退避重试，失败可手动重试
- **本地优先**：SQLite 单文件数据库，数据目录可整体备份迁移

---

## 快速开始

需要 **Node.js ≥ 22.5**（使用内置 `node:sqlite`）。

**Windows · 一键后台启动**

双击 `start-catch.bat` —— 服务后台运行，关掉任何窗口都不影响；
停止时双击 `stop-catch.bat`（按 PID 精确停止）。自动读取 `.env`。

**手动启动**

```bash
git clone https://github.com/leeh22464-oss/trove.git
cd trove
npm install
npm start
```

打开 `http://127.0.0.1:5173` —— 默认只监听本机，数据存在 `./data/`。

```bash
npm test        # 171 个测试
npm run dev     # 开发模式，文件变更自动重启
```

**浏览器扩展**（抓评论区 / 一键存网页）

1. 确保 Catch 服务在跑（默认 `http://127.0.0.1:5173`）
2. `chrome://extensions` → 开发者模式 → 加载已解压扩展 → 选 `extension/` 目录
3. 扩展图标 → 填服务地址 + token（Catch 网页 → 设置里复制 `capture_token`）→ 测试连接

然后在任何网页：右键 → 保存到 Catch，或点 Catch 浮球 →「抓当前评论」/「存当前页」。

**配置 LLM**（两种方式任选）

```bash
cp .env.example .env   # 填 CATCH_LLM_BASE_URL / CATCH_LLM_MODEL / CATCH_LLM_API_KEY
npm start              # 自动加载
```

或打开 `http://127.0.0.1:5173` → 设置页逐项填写。环境变量优先级高于网页配置。

---

## 实际效果

**AI 加工**

<table>
<tr>
<td width="50%" align="center">

**评论区 → 观点报告**

![评论总结](docs/img/detail-comments.png)

<sub>小红书视频下几百条评论 → 共识、分歧、经验、待核实问题。</sub>

</td>
<td width="50%" align="center">

**长文 → 结构化图解**

![图解查看器](docs/img/detail-diagram.png)

<sub>干货长文自动拆解为信息图，11 种组件按内容结构选版式。</sub>

</td>
</tr>
<tr>
<td width="50%" align="center">

**清洗后的正文**

![清洗详情](docs/img/detail-clean.png)

<sub>去掉点赞收藏等界面噪音，代码块完整保留，随时可一键还原原文。</sub>

</td>
<td width="50%" align="center">

**详情页全貌**

![详情页](docs/img/detail-full.png)

<sub>标题 / Meta / 标签 / 配图网格 / 图解入口 / Markdown 正文，一页看全。</sub>

</td>
</tr>
</table>

**界面与组织**

<table>
<tr>
<td width="50%" align="center">

**集合视图**

![集合视图](docs/img/collections.png)

<sub>自定义集合卡片封面，液态金属背景，集合内条目一览。</sub>

</td>
<td width="50%" align="center">

**命令面板**

![命令面板](docs/img/palette.png)

<sub>`Ctrl+K` 全局命令：跳转、操作、按标签/集合/条目直达。</sub>

</td>
</tr>
</table>

**设置页**

![设置页](docs/img/settings.png)

<sub>LLM、OCR、自动化开关、token 全部可视化配置，支持连接测试。</sub>

---

## 技术栈

| 层 | 技术 |
|---|---|
| 服务端 | Node.js + Fastify + 内置 `node:sqlite`（零原生依赖） |
| 前端 | 原生 HTML/CSS/JS，零构建 · Web Awesome + marked + DOMPurify |
| 扩展 | Chrome MV3 · Shadow DOM 穿透（B 站 lit 组件 `__data` 直读） |
| AI | OpenAI 兼容接口（DeepSeek / GPT / Claude 均可） |
| 图片 | sharp 裁切 + PaddleOCR / 多模态 LLM 识别 |

---

## 安全说明

- 默认仅监听 `127.0.0.1`，不要改成 `0.0.0.0`（数据无鉴权）
- SSRF 防护：拒绝内网 / 环回 / 链路本地地址，限制重定向与响应大小
- 写接口需同源或 `Authorization: Bearer <capture_token>`，密钥掩码存储
- 评论抓取只取公开可见内容，不绕过登录墙与付费墙

<details>
<summary>目录结构与已知限制</summary>

```
src/server.js      路由、鉴权、SSE 实时推送
src/capture.js     抓取入库（去重、图片资产）
src/clean.js       规则清洗（保留 raw 原文）
src/jobs.js        后台任务队列（指数退避重试）
src/llm.js         LLM 客户端 + 防幻觉校验
src/diagram.js     图解生成（内容驱动选型）
src/figures.js     智能插图（视觉模型+裁切）
src/plans.js       AI 分类方案（先方案后落库）
src/search.js      搜索语法
extension/         Chrome / Edge MV3 扩展
public/            三栏式 Web 界面
test/              171 个测试
```

**已知限制**

- 分类方案单次最多处理 50 条；评论抓取上限 100 条（LLM 上下文约束，高赞优先）
- 扩展为开发者模式安装（未上架商店）；Obsidian vault 导入未做界面
- 使用 Node 实验性 SQLite 模块（22.5+）

</details>

---

<div align="center">

**如果这个项目对你有用，欢迎 Star**

Made with care for people who actually read what they collect.

[MIT License](LICENSE) · [Issues](https://github.com/leeh22464-oss/trove/issues)

</div>
