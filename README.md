<div align="center">

# Catch · 捞干货

**本地优先的 AI 内容收集与再加工工具**

把散落在小红书、B 站、知乎、公众号里的干货 —— prompt、长文、**几百条评论** —— 一键收进本机数据库。
自动清洗、识别图片文字、AI 总结观点、生成图解。**你的数据只存在你自己的电脑上。**

[![Node](https://img.shields.io/badge/Node-%E2%89%A522.5-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-171%20passing-brightgreen)]()
[![Local-first](https://img.shields.io/badge/data-local--only-orange)]()

![Catch 主界面](docs/img/main-ui.png)

</div>

---

## 为什么是 Catch

收藏夹的死穴是「收了就忘」——链接躺在收藏夹里，你永远不会再点开。
Catch 的思路不同：**抓取只是起点，AI 帮你把内容「消化」成可直接用的东西**。

<table>
<tr>
<td width="50%">

### 💬 评论区一键变观点报告
浏览器扩展点一下，自动滚动加载、展开楼中楼、**高赞评论优先**，几百条评论 → AI 提炼出共识、分歧、经验、待核实问题。

适合：看完视频想知道「大家都怎么说」、调研一个话题的舆论风向、把评论区当用户调研素材。

</td>
<td width="50%">

### 📊 长文一键变图解
把干货长文变成结构化的信息图：因果链、分组归类、时间线、矩阵象限、流程图……按内容结构自动选版式，Apple 风排版，可直接当配图发。

适合：知识博主做配图、把长文变成一图流、整理学习笔记。

</td>
</tr>
<tr>
<td>

### 🖼️ 智能插图
选中正文任意位置，AI 视觉模型自动圈出信息区，裁切成精致配图插回原文。

</td>
<td>

### 🔒 本地优先，数据不出门
SQLite 存本机、图片存本地、可完全离线运行。配 LLM 用你自己的 API Key（DeepSeek / OpenAI 兼容），**没有中间商、没有账号体系、没有订阅**。

</td>
</tr>
</table>

---

## 核心功能

### 多渠道抓取
| 渠道 | 方式 |
|---|---|
| 🌐 网页 | 粘贴链接自动抓正文（Readability 正文提取） |
| 📱 浏览器扩展 | Chrome / Edge MV3：右键菜单、快捷键、浮球一键存页面 / 选区 / **评论区** |
| 📸 截图 | 直接 `Ctrl+V` 贴图入库，自动 OCR 识别文字 |
| 💬 聊天记录 | ChatGPT / Claude 导出、纯文本对话，自动挑出 prompt 入库 |
| 📋 批量 | `=====` 分隔多条一次入库 |

### 评论抓取（扩展「只抓评论区」）
- **平台专用提取**：小红书、B 站（含 Shadow DOM / lit 组件穿透）、知乎、微博、微信公众号
- **高赞优先**：B 站按点赞数排序，100 条限额内高赞评论优先进入 AI 总结
- **楼中楼展开**：自动点开「共 N 条回复」，深层讨论不丢
- **可选自动滚动**：懒加载评论区自动滚动加载（默认关闭，防卡顿）
- **抓完直达**：toast 带「查看」按钮，一键跳到 Catch 详情页看总结

### AI 能力（可选配置，OpenAI 兼容接口）
- **评论总结**：共识 / 分歧 / 经验建议 / 待核实问题 四段式报告
- **内容分类**：先生成方案、你逐条确认后才落库，支持整体撤销
- **标签治理**：嵌套标签、别名合并、pending 审批，防止 AI 标签爆炸
- **图解生成**：11 种结构化组件按内容自动选型
- **智能插图**：视觉模型圈信息区 → 裁切 → 插回正文

### 工程细节
- **原文永不丢**：`raw` 全量保留，清洗/AI 改写一键还原，版本历史可回溯
- **防幻觉校验**：AI 改写需通过重叠率 + 覆盖率双重校验，过度精简自动拒绝
- **图片 OCR**：PaddleOCR 托管 → 自建服务 → 多模态 LLM 三级降级链
- **智能搜索**：中文子串 + `tag:` `kind:` `source:` `is:favorite` `has:image` 语法
- **导出**：JSON / Obsidian vault / `prompts.md` / Skill zip

---

## 快速开始

需要 **Node.js ≥ 22.5**（使用内置 `node:sqlite`）。

### Windows 一键后台启动

双击 **`start-catch.bat`** —— 服务在后台运行，关掉任何窗口都不影响；
想停止时双击 **`stop-catch.bat`**（按 PID 精确停止，不误伤其他进程）。
自动读取 `.env`，无需其他操作。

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

### 安装浏览器扩展（评论抓取 / 一键存网页必备）

1. 确保 Catch 服务在跑（默认 `http://127.0.0.1:5173`）
2. `chrome://extensions` → 开启**开发者模式** → **加载已解压的扩展程序** → 选 `extension/` 目录
3. 点扩展图标 → 设置服务地址 `http://127.0.0.1:5173` 和 token（在 Catch 网页 → 设置里复制 `capture_token`）→ 测试连接

然后在任何网页：**右键 → 保存到 Catch**，或点页面上的 Catch 浮球 →「抓当前评论」/「存当前页」。

### 配置方式（两种，任选）

**方式一：`.env` 文件（推荐）** —— 复制 `.env.example` 为 `.env` 填好，`npm start` 自动加载，无需任何额外参数：

```bash
cp .env.example .env   # 填入 CATCH_LLM_BASE_URL / CATCH_LLM_MODEL / CATCH_LLM_API_KEY
npm start
```

已存在的同名环境变量优先于 `.env`；也可以直接在 shell 里 `export`。

**方式二：网页设置页** —— 打开 `http://127.0.0.1:5173` → 设置，逐项填写（LLM / OCR / 自动化开关 / token），保存即生效。环境变量会覆盖网页里保存的值。

---

## 实际效果

### 评论区 → AI 观点报告

![评论总结](docs/img/detail-comments.png)

*小红书视频下几百条评论 → 共识、分歧、经验、待核实问题，30 秒读完评论区的「水温」。*

### 长文 → 结构化图解

![图解详情](docs/img/detail-diagram.png)

*干货长文自动拆解为流程图 / 因果链 / 分组归类，按内容结构选版式，可直接当配图。*

### 清洗后的正文

![清洗详情](docs/img/detail-clean.png)

*去掉点赞收藏等界面噪音，代码块完整保留，随时可还原原文。*

---

## 技术栈

| 层 | 技术 |
|---|---|
| 服务端 | Node.js + Fastify + 内置 `node:sqlite`（零原生依赖） |
| 前端 | 原生 HTML/CSS/JS，零构建，Web Awesome + marked + DOMPurify |
| 扩展 | Chrome MV3，Shadow DOM 穿透（B 站 lit 组件 `__data` 直读） |
| AI | OpenAI 兼容接口（DeepSeek / GPT / Claude 均可） |
| 图片 | sharp 裁切 + PaddleOCR / 多模态 LLM 识别 |

## 安全说明

- 默认仅监听 `127.0.0.1`，**不要改成 `0.0.0.0`**（数据无鉴权）
- SSRF 防护：拒绝内网 / 环回 / 链路本地地址，限制重定向与响应大小
- 写接口需同源或 `Authorization: Bearer <capture_token>`，密钥掩码存储
- 评论抓取只取公开可见内容，不绕过登录墙与付费墙

## 目录结构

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

## 已知限制

- 分类方案单次最多处理 50 条；评论抓取上限 100 条（LLM 上下文约束，高赞优先）
- 扩展为开发者模式安装（未上架商店）；Obsidian vault 导入未做界面
- 使用 Node 实验性 SQLite 模块（22.5+）

## 许可证

[MIT](LICENSE)

---

<div align="center">

**如果这个项目对你有用，欢迎 ⭐ Star**

Made with ❤️ for people who actually read what they collect.

</div>
