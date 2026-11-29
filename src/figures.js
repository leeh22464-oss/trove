// 智能插图：vision LLM 圈出图片里"承载关键信息的视觉区域"（图表/流程图/代码/表格等），
// 用 sharp 裁出来作为正文插图。不是默认流程——由用户在详情页手动触发。

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ASSETS_DIR } from './config.js';

// sharp 可选依赖：缺失时整个功能不可用，返回友好错误
let sharp = null;
try { sharp = (await import('sharp')).default; } catch { /* sharp 不可用 */ }

// 圈区提示：要求归一化坐标，但模型有时返回像素或 ```json 围栏，parse 时兜底
const FIGURE_PROMPT = `分析这张图片。圈出其中"必须靠视觉才能传达信息"的区域：图表(chart)、流程图/架构图(diagram)、信息图(infographic)、界面/网页截图(screenshot)、对比图。
**不要圈**：纯文字的表格(table)、代码块/配置(code)——这些正文已能用文字和 markdown 表达，裁图是冗余。也不要圈纯文字段落和普通配图。
严格只输出 JSON 数组，每个元素：{"box":[x1,y1,x2,y2] 归一化0-1坐标, "kind":"chart|diagram|screenshot|infographic", "caption":"该区域内容的一句话中文说明"}。
坐标必须是 0 到 1 之间的归一化值（相对图片宽高）。如果没有这类区域，输出 []。不要输出其他任何文字。`;

// 剥离 ```json 围栏、定位首个 [ 与末个 ]，容忍模型多话
function extractJsonArray(raw) {
  let s = String(raw || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = s.indexOf('[');
  const end = s.lastIndexOf(']');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch { return null; }
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// 把一个 box 归一化成 0-1：值>1 视为像素，需除以图片宽/高
function normBox(box, width, height) {
  if (!Array.isArray(box) || box.length !== 4) return null;
  let [x1, y1, x2, y2] = box.map(Number);
  if ([x1, y1, x2, y2].some((v) => !Number.isFinite(v))) return null;
  // 像素坐标检测：任一值 >1.5 说明不是归一化
  if (Math.max(x1, y1, x2, y2) > 1.5 && width && height) {
    x1 /= width; x2 /= width; y1 /= height; y2 /= height;
  }
  x1 = clamp01(x1); y1 = clamp01(y1); x2 = clamp01(x2); y2 = clamp01(y2);
  if (x2 <= x1 || y2 <= y1) return null;
  return { x1, y1, x2, y2 };
}

// 过滤：区域过小（<3%宽 或 <3%高）或过大（>98%整图，等于没裁）都不要
function validRegion(r) {
  const w = r.x2 - r.x1, h = r.y2 - r.y1;
  return w >= 0.03 && h >= 0.03 && !(w >= 0.98 && h >= 0.98);
}

// 纯文字可转写类型：表格/代码 类区域，正文 AI 排版时已转成 markdown 表格/代码块，
// 再裁成图就是冗余。这些类型默认跳过不裁。
const SKIP_KINDS = new Set(['table', 'code']);

export function parseFigures(raw, width, height) {
  const arr = extractJsonArray(raw);
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const it of arr) {
    const kind = String(it?.kind || 'figure').toLowerCase();
    if (SKIP_KINDS.has(kind)) continue; // 表格/代码：正文已转写成文字，不裁
    const box = normBox(it?.box, width, height);
    if (!box || !validRegion(box)) continue;
    out.push({ ...box, kind, caption: String(it.caption || '').slice(0, 80) });
    if (out.length >= 6) break; // 单图最多 6 个区域，防止刷屏
  }
  return out;
}

async function llmFetchFigures(settings, buffer, mime, fetchImpl) {
  const base = String(settings.get('llm_base_url') || '').replace(/\/+$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), (parseInt(settings.get('llm_timeout_ms')) || 30000) * 2);
  try {
    const res = await fetchImpl(`${base}/chat/completions`, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.get('llm_api_key')}` },
      body: JSON.stringify({
        model: settings.get('llm_model'),
        messages: [{ role: 'user', content: [
          { type: 'text', text: FIGURE_PROMPT },
          { type: 'image_url', image_url: { url: `data:${mime || 'image/png'};base64,${buffer.toString('base64')}` } },
        ] }],
        temperature: 0, stream: false,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`vision LLM 失败 HTTP ${res.status}`);
    return data?.choices?.[0]?.message?.content ?? '';
  } finally { clearTimeout(timer); }
}

// 主入口：对一条目的所有 gallery 图跑圈区+裁切，返回裁出的 asset id 列表
// 归一化：去空格/标点/井号/数字编号前缀，只留可比较的"核心词"
export function coreText(s) {
  return String(s || '')
    .replace(/[#*`>\-—–·|｜:：,，.。;；!！?？()\[\]{}「」【】\s]/g, '')
    .replace(/^[一二三四五六七八九十\d]+/, '') // 去开头编号 2.3 / 五、
    .toLowerCase();
}

// 在正文里找"该图对应的位置"：用原图 OCR 前几行与正文标题做核心词匹配。
// 返回插入点（正文字符串 index），匹配不到返回 -1。
export function findAnchor(content, ocrText) {
  if (!content || !ocrText) return -1;
  // 正文标题行（## / ### ...），记 char 偏移
  const heads = [];
  let off = 0;
  for (const line of content.split('\n')) {
    if (/^#{1,4}\s/.test(line)) heads.push({ idx: off, line, core: coreText(line) });
    off += line.length + 1;
  }
  if (!heads.length) return -1;
  // 取 OCR 前 5 行做指纹（图顶部通常是章节标题）
  const probes = String(ocrText).split('\n').map((l) => l.trim()).filter((l) => l.length >= 3).slice(0, 5);
  let best = null, bestScore = 0;
  for (const probe of probes) {
    const pc = coreText(probe);
    if (pc.length < 3) continue;
    for (const h of heads) {
      if (!h.core) continue;
      // 双向包含 / 最长公共前缀打分
      let score = 0;
      if (h.core === pc) score = pc.length * 2;
      else if (h.core.includes(pc) || pc.includes(h.core)) score = Math.min(h.core.length, pc.length) * 1.5;
      else {
        let i = 0; while (i < h.core.length && i < pc.length && h.core[i] === pc[i]) i++;
        score = i; // 公共前缀长度
      }
      if (score > bestScore) { bestScore = score; best = h; }
    }
  }
  // 要求达到一定相似度才采信（避免乱插）
  return best && bestScore >= 4 ? best.idx : -1;
}

// 幂等清理：去掉正文里旧的裁切图引用和重复的「关键图示」节，让重跑结果一致。
// inlineIds：本条目所有 kind=inline 的 asset id —— 只清这些（裁切图）的散落引用，
// 用户手动插入的图（gallery 或未被追踪的）不受影响。
// 返回 { content, removedIds } —— removedIds 是被移除引用对应的 asset id（供后续删除孤儿文件）
export function cleanOldFigures(content, inlineIds = null) {
  const removedIds = new Set();
  const lines = String(content || '').split('\n');
  const out = [];
  const imgRe = /\/api\/assets\/(\d+)\/file/;
  const loneImg = /^\s*!\[[^\]]*\]\(\/api\/assets\/(\d+)\/file\)\s*$/;
  // 该散落的裁切图引用行是否要清：是 inline 裁切图（重跑要替换的），或引用已失效（asset 不存在）的才清。
  // inlineIds=null 时一律保留（防误删手动插图）。
  const shouldCleanScattered = (id) => inlineIds instanceof Set && inlineIds.has(id);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    // 「## 关键图示」标题行：吞掉它以及紧随的空行和连续图片行（整个兜底节）
    if (/^#{1,4}\s*关键图示\s*$/.test(line.trim())) {
      i++;
      // 吞掉该节内容：空行 + 图片行，直到遇到非图片的正文/标题
      while (i < lines.length) {
        const l = lines[i];
        if (loneImg.test(l)) { const m = l.match(imgRe); if (m) removedIds.add(Number(m[1])); i++; continue; }
        if (l.trim() === '') { i++; continue; }
        break; // 正文或标题，停
      }
      continue;
    }
    // 散落的裁切图引用行（在正文中间的）：是 inline 裁切图才清
    const sm = line.match(loneImg);
    if (sm && shouldCleanScattered(Number(sm[1]))) { removedIds.add(Number(sm[1])); i++; continue; }
    out.push(line);
    i++;
  }
  return { content: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(), removedIds };
}

// 用 caption 在正文里找"对应内容行"的位置：caption 里的关键名词（如 光合作用/苏东坡/咖啡）
// 与正文「提示词：…」或要素行匹配。返回该行 char index，找不到 -1。
export function findCaptionAnchor(content, caption) {
  if (!content || !caption) return -1;
  // caption 里的中文长词是连续的（"光合作用输入输出转化关系示意图"），正文提示词措辞不同。
  // 用 3-4 字滑窗子串做匹配：caption 的每个 n-gram 出现在正文行即计分。
  const STOP = new Set(['包含','展示','效果','信息','设计','示意','风格','以及','一个','一张','系列','高清','写实','渲染']);
  const grams = new Set();
  const cjk = String(caption).replace(/[^\u4e00-\u9fa5a-zA-Z]/g, '');
  for (const n of [4, 3]) {
    for (let i = 0; i + n <= cjk.length; i++) {
      const g = cjk.slice(i, i + n);
      if (![...STOP].some((s) => g.includes(s))) grams.add(g);
    }
  }
  // 英文单词整取
  for (const w of String(caption).match(/[a-zA-Z]{3,}/g) || []) grams.add(w);
  if (!grams.size) return -1;
  const lines = String(content).split('\n');
  let off = 0, best = -1, bestScore = 0;
  for (const line of lines) {
    const idx = off;
    off += line.length + 1;
    if (!line.trim() || /^#{1,4}\s/.test(line) || /!\[/.test(line)) continue;
    let hit = 0;
    for (const g of grams) if (line.includes(g)) hit++;
    if (!hit) continue;
    // 命中子串占比 + 提示词行加权
    let score = hit / Math.max(1, grams.size) * 10;
    if (/提示词|生成一张|设计一|设计个|设计一张/.test(line)) score *= 1.5;
    if (score > bestScore) { bestScore = score; best = idx; }
  }
  return bestScore >= 1.2 ? best : -1;
}

// deps: { sharp, fetchImpl } 便于测试注入
export async function extractFigures(store, itemId, { fetchImpl = fetch } = {}) {
  const db = store.db;
  const settings = store.settings;
  if (!sharp) return { added: [], reason: 'no_sharp' };
  const assets = db.prepare(
    "SELECT * FROM assets WHERE item_id=? AND kind!='inline' AND path!='' AND ocr_state!='duplicate'"
  ).all(itemId);
  if (!assets.length) return { added: [], reason: 'no_images' };
  if (!settings.get('llm_base_url') || !settings.get('llm_api_key') || !settings.get('llm_model')) {
    return { added: [], reason: 'no_llm' };
  }

  const added = [];
  for (const asset of assets) {
    const fpath = path.join(ASSETS_DIR, path.basename(asset.path));
    if (!fs.existsSync(fpath)) continue;
    const buffer = fs.readFileSync(fpath);
    let meta;
    try { meta = await sharp(buffer).metadata(); } catch { continue; }
    const W = meta.width || 0, H = meta.height || 0;
    if (!W || !H) continue;

    let raw;
    try { raw = await llmFetchFigures(settings, buffer, asset.mime, fetchImpl); }
    catch (e) { throw new Error(`图片分析失败：${e.message}`); }
    const regions = parseFigures(raw, W, H);
    for (const r of regions) {
      // 外扩一点边距（1.5%），避免贴边裁切太紧
      const pad = 0.015;
      const left = Math.max(0, Math.floor((r.x1 - pad) * W));
      const top = Math.max(0, Math.floor((r.y1 - pad) * H));
      const right = Math.min(W, Math.ceil((r.x2 + pad) * W));
      const bottom = Math.min(H, Math.ceil((r.y2 + pad) * H));
      const w = right - left, h = bottom - top;
      if (w < 30 || h < 30) continue;
      // 缩放：正文阅读宽度有限，裁图按原分辨率会撑满栏宽显得过大。
      // 缩到最长边 MAX_EDGE（只缩不放），清晰够用又省体积。
      const MAX_EDGE = 640;
      const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
      const outW = Math.round(w * scale), outH = Math.round(h * scale);
      let crop;
      try {
        crop = await sharp(buffer)
          .extract({ left, top, width: w, height: h })
          .resize(outW, outH, { fit: 'fill' })
          .png({ compressionLevel: 9 })
          .toBuffer();
      } catch { continue; }
      const sha = createHash('sha256').update(crop).digest('hex');
      // 同一区域可能重复裁（多次触发）：sha 相同就复用已存的 asset，不重复插入正文
      const existing = db.prepare('SELECT id FROM assets WHERE item_id=? AND sha256=?').get(itemId, sha);
      if (existing) { added.push({ id: existing.id, caption: r.caption, dup: true, anchor: asset.ocr_text }); continue; }
      const fname = sha.slice(0, 24) + '.png';
      fs.writeFileSync(path.join(ASSETS_DIR, fname), crop);
      const ins = db.prepare(
        'INSERT INTO assets(item_id,path,sha256,mime,ocr_state,width,height,kind) VALUES(?,?,?,?,?,?,?,?)'
      ).run(itemId, fname, sha, 'image/png', 'skipped', outW, outH, 'inline');
      added.push({ id: Number(ins.lastInsertRowid), caption: r.caption, kind: r.kind, anchor: asset.ocr_text });
    }
  }

  // 幂等插入：先清掉旧的「关键图示」节，再按位置重插，点几次结果都一样。
  const fresh = added.filter((a) => !a.dup);
  if (!fresh.length) return { added, reason: added.length ? 'ok' : 'no_regions' };
  store.snapshot?.(itemId, 'smart_figures'); // 留版本，可回滚
  const item = db.prepare('SELECT content FROM items WHERE id=?').get(itemId);
  // 清理范围：本条目现存 inline 裁切图 id + 正文引用了但 asset 已不存在的失效 id（失效引用本就该清）
  const inlineIds = new Set(db.prepare("SELECT id FROM assets WHERE item_id=? AND kind='inline'").all(itemId).map((r) => r.id));
  for (const m of (item?.content || '').matchAll(/\/api\/assets\/(\d+)\/file/g)) {
    const aid = Number(m[1]);
    if (!db.prepare('SELECT 1 FROM assets WHERE id=?').get(aid)) inlineIds.add(aid); // 失效引用
  }
  const cleaned = cleanOldFigures(item?.content || '', inlineIds);
  let content = cleaned.content;
  // 清掉的旧裁切图引用：删除对应孤儿 inline asset（文件+记录），避免越积越多
  for (const aid of cleaned.removedIds) {
    const row = db.prepare("SELECT id,path FROM assets WHERE id=? AND kind='inline' AND item_id=?").get(aid, itemId);
    if (!row) continue; // 不是本条目的 inline 图（可能是用户手动引用），不删
    db.prepare('DELETE FROM assets WHERE id=?').run(aid);
    if (row.path) { try { fs.unlinkSync(path.join(ASSETS_DIR, path.basename(row.path))); } catch { /* 已不存在 */ } }
  }

  // 给每张图找插入点：优先 caption 内容匹配（效果图跟它的提示词），再 OCR 章节指纹（文章类）。
  const located = fresh.map((a) => {
    let at = findCaptionAnchor(content, a.caption);
    let mode = 'caption';
    if (at < 0) { at = findAnchor(content, a.anchor); mode = 'ocr'; }
    return { a, at, mode };
  });
  const inserts = located.filter((x) => x.at >= 0).sort((x, y) => y.at - x.at); // 从后往前插
  const placed = new Set();
  for (const { a, at } of inserts) {
    // 插到匹配行末尾（该行是提示词/标题，图紧随其后）
    const lineEnd = content.indexOf('\n', at);
    const pos = lineEnd === -1 ? content.length : lineEnd;
    const md = `\n\n![${a.caption || '图示'}](/api/assets/${a.id}/file)`;
    content = content.slice(0, pos) + md + content.slice(pos);
    placed.add(a.id);
  }
  // 定位不到的归入末尾「## 关键图示」兜底
  const rest = fresh.filter((a) => !placed.has(a.id));
  if (rest.length) {
    const imgs = rest.map((a) => `![${a.caption || '图示'}](/api/assets/${a.id}/file)`).join('\n\n');
    const section = `## 关键图示\n\n${imgs}`;
    const markIdx = content.indexOf('图片内容');
    if (markIdx > 0) content = content.slice(0, markIdx).trimEnd() + '\n\n' + section + '\n\n' + content.slice(markIdx);
    else content = content.trimEnd() + '\n\n' + section;
  }
  db.prepare("UPDATE items SET content=?, updated_at=datetime('now') WHERE id=?").run(content, itemId);
  store.ftsUpdate?.(itemId);
  return { added, reason: 'ok' };
}
