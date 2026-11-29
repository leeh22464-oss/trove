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

# Catch · 捞干货

**本地优先的 AI 内容收集与再加工工具**

把散落在小红书、B 站、知乎、公众号里的干货 —— prompt、长文、**几百条评论** —— 一键收进本机数据库。
自动清洗、图片 OCR、AI 总结观点、生成图解。**你的数据只存在你自己的电脑上。**

[![Node](https://img.shields.io/badge/Node-%E2%89%A522.5-339933?logo=node.js&logoColor=white&style=flat-square)](https://nodejs.org)
[![License](https://img.shields.io/badge/License-MIT-90e203?style=flat-square)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-171%20passing-brightgreen?style=flat-square)]()
[![Platforms](https://img.shields.io/badge/platforms-5%20%E4%B8%AD%E6%96%87%E7%AB%99-f59b14?style=flat-square)]()
[![Stars](https://img.shields.io/github/stars/leeh22464-oss/trove?style=flat-square&logo=github)](https://github.com/leeh22464-oss/trove)

![Catch 主界面](docs/img/main-ui.png)

**[→ 快速开始](#-快速开始)** · [核心功能](#-核心功能) · [实际效果](#-实际效果) · [技术栈](#-技术栈)

</div>

---

## ⚡ 30 秒看懂 Catch

<div align="center">

`🔗 任意网页 / 评论区`
&nbsp;→&nbsp;
`🧹 Catch 自动抓取 · 清洗 · OCR`
&nbsp;→&nbsp;
`🤖 AI 消化`
&nbsp;→&nbsp;
`📊 图解 · 💬 观点报告 · 🖼️ 配图 · 🏷️ 标签`

</div>

收藏夹的死穴是「**收了就忘**」——链接躺在那儿，你永远不会再点开。
Catch 的思路不同：**抓取只是起点，AI 帮你把内容消化成可直接用的东西**。

---

## ✨ 核心功能

### 💬 评论区一键变观点报告

浏览器扩展点一下，自动展开楼中楼、**高赞评论优先**，几百条评论 → AI 提炼共识、分歧、经验、待核实问题。

> 适合：看完视频想知道「大家都怎么说」、调研话题舆论风向、把评论区当用户调研素材。

<details>
<summary><b>支持的平台与抓取细节</b></summary>

- **平台专用提取**：小红书、B 站（Shadow DOM / lit 组件 `__data` 直读）、知乎、微博、微信公众号
- **高赞优先**：B 站按点赞数排序，100 条限额内高赞评论优先进入 AI 总结
- **楼中楼展开**：自动点开「共 N 条回复」，深层讨论不丢
- **可选自动滚动**：懒加载评论区自动滚动（默认关闭，防卡顿）
- **抓完直达**：toast 带「查看」按钮，一键跳到详情页看总结

</details>

### 📊 长文一键变图解

干货长文 → 结构化信息图：因果链、分组归类、时间线、矩阵象限、嵌套包含、对比表格……**按内容结构自动选版式**，Apple 风排版，可直接当配图发。

> 适合：知识博主做配图、长文变一图流、整理学习笔记。

### 🖼️ 智能插图

选中正文任意位置，AI 视觉模型自动圈出信息区，裁切成精致配图插回原文。

### 🔒 本地优先，数据不出门

SQLite 存本机、图片存本地、可完全离线运行。配 LLM 用你自己的 API Key（DeepSeek / OpenAI 兼容）——**没有中间商、没有账号体系、没有订阅**。

### 📥 多渠道抓取

| 渠道 | 方式 |
|---|---|
| 🌐 网页 | 粘贴链接自动抓正文（Readability 提取） |
| 📱 扩展 | Chrome / Edge MV3：右键菜单、快捷键、浮球一键存页面 / 选区 / 评论区 |
| 📸 截图 | `Ctrl+V` 直接贴图入库，自动 OCR |
| 💬 聊天记录 | ChatGPT / Claude 导出、纯文本对话，自动挑出 prompt |
| 📋 批量 | `=====` 分隔多条一次入库 |

### 🤖 AI 能力（可选，OpenAI 兼容接口）

- **评论总结**：共识 / 分歧 / 经验建议 / 待核实问题 四段式报告
- **内容分类**：先生成方案、逐条确认后才落库，支持整体撤销
- **标签治理**：嵌套标签、别名合并、pending 审批，防止 AI 标签爆炸
- **防幻觉校验**：AI 改写需过重叠率 + 覆盖率双重校验，过度精简自动拒绝

### 🛠️ 工程细节

- **原文永不丢**：`raw` 全量保留，清洗 / AI 改写一键还原，版本历史可回溯
- **图片 OCR**：PaddleOCR 托管 → 自建服务 → 多模态 LLM 三级降级链
- **智能搜索**：中文子串 + `tag:` `kind:` `source:` `is:favorite` `has:image` 语法
- **导出**：JSON / Obsidian vault / `prompts.md` / Skill zip

---

## 🚀 快速开始

需要 **Node.js ≥ 22.5**（使用内置 `node:sqlite`）。

### Windows · 一键后台启动

双击 **`start-catch.bat`** —— 服务后台运行，关掉任何窗口都不影响；
想停止时双击 **`stop-catch.bat`**（按 PID 精确停止，不误伤其他进程）。自动读取 `.env`。

### 手动启动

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

### 安装浏览器扩展（抓评论区必备）

1. 确保 Catch 服务在跑（默认 `http://127.0.0.1:5173`）
2. `chrome://extensions` → 开**开发者模式** → **加载已解压的扩展程序** → 选 `extension/` 目录
3. 点扩展图标 → 填服务地址 + token（Catch 网页 → 设置里复制 `capture_token`）→ 测试连接

然后在任何网页：**右键 → 保存到 Catch**，或点 Catch 浮球 →「抓当前评论」/「存当前页」。

### 配置 LLM（两种方式任选）

**方式一：`.env` 文件（推荐）**

```bash
cp .env.example .env   # 填 CATCH_LLM_BASE_URL / CATCH_LLM_MODEL / CATCH_LLM_API_KEY
npm start              # 自动加载，无需额外参数
```

**方式二：网页设置页** —— 打开 `http://127.0.0.1:5173` → 设置逐项填写，保存即生效。
环境变量优先级高于网页配置。

---

## 🖼️ 实际效果

<table>
<tr>
<td width="50%" align="center">

### 💬 评论区 → 观点报告

![评论总结](docs/img/detail-comments.png)

<sub>小红书视频下几百条评论 → 共识、分歧、经验、待核实问题，30 秒读完评论区的「水温」。</sub>

</td>
<td width="50%" align="center">

### 📊 长文 → 结构化图解

![图解详情](docs/img/detail-diagram.png)

<sub>干货长文自动拆解为流程图 / 因果链 / 分组归类，按内容结构选版式，可直接当配图。</sub>

</td>
</tr>
</table>

### 🧼 清洗后的正文

![清洗详情](docs/img/detail-clean.png)

<sub>去掉点赞收藏等界面噪音，代码块完整保留，随时可一键还原原文。</sub>

---

## 🧱 技术栈

| 层 | 技术 |
|---|---|
| 服务端 | Node.js + Fastify + 内置 `node:sqlite`（**零原生依赖**） |
| 前端 | 原生 HTML/CSS/JS，零构建 · Web Awesome + marked + DOMPurify |
| 扩展 | Chrome MV3 · Shadow DOM 穿透（B 站 lit 组件 `__data` 直读） |
| AI | OpenAI 兼容接口（DeepSeek / GPT / Claude 均可） |
| 图片 | sharp 裁切 + PaddleOCR / 多模态 LLM 识别 |

---

## 🔐 安全说明

- 默认仅监听 `127.0.0.1`，**不要改成 `0.0.0.0`**（数据无鉴权）
- SSRF 防护：拒绝内网 / 环回 / 链路本地地址，限制重定向与响应大小
- 写接口需同源或 `Authorization: Bearer <capture_token>`，密钥掩码存储
- 评论抓取只取公开可见内容，不绕过登录墙与付费墙

<details>
<summary><b>目录结构与已知限制</b></summary>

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

### 如果这个项目对你有用，欢迎 ⭐ Star

**Made with ❤️ for people who actually read what they collect.**

[MIT License](LICENSE) · [报告问题](https://github.com/leeh22464-oss/trove/issues)

</div>
