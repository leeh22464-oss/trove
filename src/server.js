// Catch 服务端：Fastify + 鉴权 + SSE + 静态资源。
import './env.js'; // 必须第一个：加载 .env 后再读 process.env
import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb, Store } from './db.js';
import { Capture, parseWikilinks } from './capture.js';
import { JobRunner } from './jobs.js';
import { Searcher } from './search.js';
import { TagService, normalizeTag } from './tags.js';
import { validateSkill, buildSkillMd, sanitizeName, parseFrontmatter } from './skill.js';
import { exportToObsidian, exportJson, importJson, promptsToMarkdown, makeZip, safeFilename } from './export.js';
import { originAllowed, IMAGE_MIMES, MAX_IMAGE_BYTES, fetchPage } from './security.js';
import { parseChatgptExport } from './importers/chatgpt.js';
import { parseClaudeExport } from './importers/claude.js';
import { parseTranscript } from './importers/transcript.js';
import { importVault } from './importers/obsidian.js';
import { candidatesFromSessions } from './importers/score.js';
import { LlmClient } from './llm.js';
import { PlanService } from './plans.js';
import { createOcrChain } from './ocr/index.js';
import { ASSETS_DIR, ensureDataDirs, DATA_DIR } from './config.js';
import { findDuplicates } from './dedupe.js';
import { cleanText } from './clean.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const ORIGIN_RE = /^https?:\/\//;

export async function buildApp({ db = null, store = null, llm = null, ocr = null, fetchImpl = fetch, serveStatic = true } = {}) {
  ensureDataDirs();
  const theDb = db || openDb();
  const theStore = store || new Store(theDb);
  const capture = new Capture(theStore, { fetchImpl });
  const tags = new TagService(theDb);
  const searcher = new Searcher(theDb);

  const app = Fastify({ logger: false, bodyLimit: 30 * 1024 * 1024 });
  await app.register(multipart, { limits: { fileSize: MAX_IMAGE_BYTES, files: 12 } });
  if (serveStatic && fs.existsSync(PUBLIC_DIR)) {
    // 开发/本地工具：禁用浏览器启发式缓存，界面修改刷新即生效
    await app.register(fastifyStatic, { root: PUBLIC_DIR, index: ['index.html'], maxAge: 0, etag: true, lastModified: true, cacheControl: false,
      setHeaders: (res) => { res.header('Cache-Control', 'no-store'); } });
  }

  // SSE 客户端
  const sseClients = new Set();
  const emit = (type, data) => {
    const line = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of sseClients) { try { res.raw.write(line); } catch { } }
  };
  const runner = new JobRunner(theStore, { llm, ocr, emit });
  const plans = new PlanService(theStore, { llm: llm || new LlmClient(theStore.settings, { fetchImpl }) });
  const aiJobType = (item) => item?.source_type === 'comments' ? 'summarize-comments' : 'classify';
  app.decorate('runner', runner);
  app.decorate('store', theStore);
  app.decorate('db', theDb);

  const captureToken = () => theStore.settings.ensureCaptureToken();
  captureToken();

  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    if (!body) return done(null, {});
    try { done(null, JSON.parse(body)); } catch (e) { e.statusCode = 400; done(e); }
  });

  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (req, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(body)));
  });

  // ---- 鉴权 / Origin / CSRF ----
  // GET/HEAD/OPTIONS 一律放行读接口；非 GET：同源浏览器免 token，
  // 跨源必须是白名单扩展 Origin 或带有效 Bearer token，其余 403。
  const bearerOk = (req) => {
    const h = req.headers.authorization || '';
    const m = h.match(/^Bearer\s+(.+)$/i);
    return m && m[1] === captureToken();
  };

  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin || '';
    // CORS：仅对扩展和本机开放
    if (origin && originAllowed(origin, req.headers.host)) {
      reply.header('Access-Control-Allow-Origin', origin);
      reply.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      reply.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      if (req.method === 'OPTIONS') return reply.code(204).send();
    } else if (req.method === 'OPTIONS') {
      return reply.code(403).send();
    }
    if (req.method === 'GET' || req.method === 'HEAD') return;
    // 非 GET
    if (bearerOk(req)) return;
    if (origin && !originAllowed(origin, req.headers.host)) {
      return reply.code(403).send({ error: 'Origin 不允许' });
    }
    // 无 Origin：允许（curl/本机脚本/同源表单），但浏览器跨站表单会带 Origin
  });

  app.setErrorHandler((err, req, reply) => {
    const status = err.statusCode || 500;
    reply.code(status).send({ error: err.message || 'internal error' });
  });

  // 预览拆分：返回分段结果不入库，供前端"先预览再拆"勾选
  app.post('/api/capture/preview', async (req) => {
    const text = String(req.body?.text || '').trim();
    if (!text) return { segments: [] };
    // 只按 ===== 分隔拆分（空行是用户拼一条的自然分隔，不拆）
    const segs = text.split(/^={5,}\s*$/m).map(s => s.trim()).filter(Boolean);
    return { segments: segs.map(s => ({ text: s, preview: s.replace(/\s+/g, ' ').slice(0, 60) })) };
  });

  // ---------- 抓取 ----------
  app.post('/api/capture', async (req, reply) => {
    let payload = {};
    const images = [];
    if (req.isMultipart()) {
      for await (const part of req.parts()) {
        if (part.file) {
          const buf = await part.toBuffer();
          if (IMAGE_MIMES.has(part.mimetype)) images.push({ buffer: buf, mime: part.mimetype });
        } else {
          if (part.fieldname === 'payload') Object.assign(payload, JSON.parse(part.value || '{}'));
          else payload[part.fieldname] = part.value;
        }
      }
    } else {
      payload = req.body || {};
      for (const img of payload.images || []) {
        if (typeof img === 'string' && img.startsWith('data:')) {
          const m = img.match(/^data:(image\/\w+);base64,(.*)$/s);
          if (m && IMAGE_MIMES.has(m[1])) images.push({ buffer: Buffer.from(m[2], 'base64'), mime: m[1] });
        } else if (typeof img === 'string' && ORIGIN_RE.test(img)) {
          try {
            const { buffer, contentType } = await fetchPage(img, { fetchImpl, maxBytes: MAX_IMAGE_BYTES, accept: 'image/*' });
            const mime = contentType.split(';')[0].trim();
            if (IMAGE_MIMES.has(mime)) images.push({ buffer, mime });
          } catch { }
        }
      }
    }
    const url = (payload.url || '').trim();
    const text = (payload.text || '').trim();
    // 粘贴纯 URL → 视为链接抓取
    const looksLikeUrl = /^https?:\/\/\S+$/.test(text) && !text.includes(' ');
    const finalUrl = url || (looksLikeUrl ? text : '');
    const finalText = looksLikeUrl ? '' : text;
    if (!finalUrl && !finalText && !images.length && !payload.title) {
      return reply.code(400).send({ error: '没有可抓取的内容' });
    }

    // 批量：仅当 split 开启时，用单独一行 ===== 分隔多条；默认整段作为一条，避免含空行或 --- 的 prompt/SKILL.md 被拆坏
    const wantSplit = payload.split === true || payload.split === '1' || payload.split === 'true';
    const segments = wantSplit && finalText && !finalUrl ? splitBatch(finalText) : [finalText];
    const results = [];
    for (const seg of segments) {
      const r = await capture.capture({
        text: seg, url: finalUrl, title: payload.title, source: payload.source,
        rawText: segments.length === 1 ? payload.raw_text : '',
        selection: payload.selection, html: payload.html, images: segments.length === 1 ? images : [],
        kindHint: payload.kind || '', sourceType: payload.source_type || '',
        splitImages: payload.split_images === true || payload.split_images === '1' || payload.split_images === 'true',
      });
      results.push(r);
      if (r.duplicate?.exact?.length) break;
    }
    const first = results[0];
    return reply.send({
      ok: true,
      items: results.flatMap(r => r.items),
      duplicate: first?.duplicate || null,
      count: results.reduce((n, r) => n + r.items.length, 0),
    });
  });

  app.post('/api/capture/confirm', async (req, reply) => {
    // 用户选择「仍然保存」或「合并」
    const { action, targetId, sourceId, payload } = req.body || {};
    if (action === 'merge' && targetId && sourceId) {
      capture.mergeItems(Number(targetId), Number(sourceId));
      return { ok: true };
    }
    return reply.code(400).send({ error: '未知操作' });
  });

  // ---------- 条目 ----------
  app.get('/api/items', async (req) => {
    const q = String(req.query.q || '');
    const status = req.query.status || 'active';
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const offset = parseInt(req.query.offset) || 0;
    const kind = req.query.kind;
    const favorite = req.query.favorite === '1';
    if (kind || favorite) {
      const where = [];
      const params = [];
      if (status === 'trash') where.push("status='trash'");
      else where.push("status!='trash'");
      if (kind) { where.push('kind=?'); params.push(kind); }
      if (favorite) where.push('favorite=1');
      if (status && status !== 'all' && status !== 'trash') {
        where.push('status IN (?,?)'); params.push('inbox', 'curated');
      }
      const rows = theDb.prepare(`SELECT * FROM items WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
      const total = theDb.prepare(`SELECT COUNT(*) c FROM items WHERE ${where.join(' AND ')}`).get(...params).c;
      const ids = rows.map(r => r.id);
      const tagMap = tagsForItems(theDb, ids);
      return { rows: rows.map(r => ({ ...r, tags: tagMap.get(r.id) || [] })), total };
    }
    const { rows, total } = searcher.search(q, { status, limit, offset });
    const tagMap = tagsForItems(theDb, rows.map(r => r.id));
    const assetCount = new Map(theDb.prepare(`SELECT item_id id, COUNT(*) c FROM assets WHERE item_id IN (${rows.map(() => '?').join(',') || 'NULL'}) GROUP BY item_id`).all(...rows.map(r => r.id)).map(r => [r.id, r.c]));
    return { rows: rows.map(r => ({ ...r, tags: tagMap.get(r.id) || [], asset_count: assetCount.get(r.id) || 0 })), total };
  });

  app.get('/api/items/:id', async (req) => {
    const it = capture.getItem(Number(req.params.id));
    if (!it) return { error: 'not found' };
    it.files = theDb.prepare('SELECT path,content FROM item_files WHERE item_id=?').all(it.id);
    const rel = searcher.related(it.id);
    it.related = rel.related;
    it.backlinks = rel.backlinks;
    it.collections = theDb.prepare('SELECT c.* FROM collection_items ci JOIN collections c ON c.id=ci.collection_id WHERE ci.item_id=?').all(it.id);
    it.links_out = theDb.prepare('SELECT l.dst_id id, i.title FROM links l JOIN items i ON i.id=l.dst_id WHERE l.src_id=?').all(it.id);
    return it;
  });

  app.patch('/api/items/:id', async (req) => {
    const id = Number(req.params.id);
    const it = theDb.prepare('SELECT * FROM items WHERE id=?').get(id);
    if (!it) return { error: 'not found' };
    const b = req.body || {};
    theStore.snapshot(id, 'edit');
    const fields = [];
    const params = [];
    for (const k of ['title', 'content', 'summary', 'kind', 'lang']) {
      if (b[k] !== undefined) { fields.push(`${k}=?`); params.push(String(b[k])); }
    }
    if (b.status !== undefined && ['inbox', 'curated', 'trash'].includes(b.status)) {
      fields.push('status=?'); params.push(b.status);
      if (b.status === 'trash') fields.push("deleted_at=datetime('now')");
      else fields.push('deleted_at=NULL');
    }
    if (b.favorite !== undefined) { fields.push('favorite=?'); params.push(b.favorite ? 1 : 0); }
    if (b.props !== undefined) { fields.push('props_json=?'); params.push(JSON.stringify(b.props)); }
    else if (b.title !== undefined && String(b.title) !== it.title) {
      // 手动改过的标题锁定，之后 AI 重新整理不再覆盖
      const props = JSON.parse(it.props_json || '{}');
      props.title_locked = true;
      fields.push('props_json=?'); params.push(JSON.stringify(props));
    }
    if (b.raw !== undefined) { fields.push('raw=?'); params.push(String(b.raw)); }
    if (fields.length) {
      theDb.prepare(`UPDATE items SET ${fields.join(',')}, updated_at=datetime('now') WHERE id=?`).run(...params, id);
    }
    if (b.tags !== undefined) {
      theDb.prepare('DELETE FROM item_tags WHERE item_id=?').run(id);
      for (const t of b.tags) {
        const tag = tags.create(t, { status: 'active' });
        if (tag) tags.tagItem(id, tag.id, { source: 'user' });
      }
    }
    capture.syncLinks(id);
    theStore.ftsUpdate(id);
    emit('item', { id });
    return capture.getItem(id);
  });

  app.post('/api/items/:id/restore-raw', async (req, reply) => {
    const id = Number(req.params.id);
    const it = theDb.prepare('SELECT raw FROM items WHERE id=?').get(id);
    if (!it) return reply.code(404).send({ error: 'not found' });
    theStore.snapshot(id, 'restore_raw');
    theDb.prepare("UPDATE items SET content=raw, updated_at=datetime('now') WHERE id=?").run(id);
    capture.syncLinks(id);
    theStore.ftsUpdate(id);
    emit('item', { id });
    return capture.getItem(id);
  });

  // 重新清洗：从抓取原文 + 全部图片识别文字重建正文，规则清洗后再排队 AI 排版
  app.post('/api/items/:id/reclean', async (req, reply) => {
    const id = Number(req.params.id);
    const it = theDb.prepare('SELECT * FROM items WHERE id=?').get(id);
    if (!it) return reply.code(404).send({ error: 'not found' });
    if (it.source_type === 'comments') {
      theStore.snapshot(id, 'reclean');
      const content = it.raw || it.content;
      const notes = JSON.parse(it.ai_notes || '{}');
      delete notes.comment_summary_truncated;
      theDb.prepare("UPDATE items SET content=?, summary='', ai_notes=?, updated_at=datetime('now') WHERE id=?")
        .run(content, JSON.stringify(notes), id);
      theStore.ftsUpdate(id);
      runner.enqueue(id, 'summarize-comments');
      emit('item', { id });
      return capture.getItem(id);
    }
    const ocr = theDb.prepare("SELECT ocr_text FROM assets WHERE item_id=? AND ocr_text!='' ORDER BY id").all(id).map(a => a.ocr_text);
    const { cleaned, removed, hashtagCandidates } = cleanText(it.raw || '');
    const ocrPart = ocr.length ? cleanText(ocr.join('\n\n')).cleaned : '';
    const content = [cleaned, ocrPart && (cleaned ? '图片内容\n\n' : '') + ocrPart].filter(Boolean).join('\n\n') || it.content;
    theStore.snapshot(id, 'reclean');
    const notes = JSON.parse(it.ai_notes || '{}');
    delete notes.llm; delete notes.llm_removed;
    Object.assign(notes, { removed, hashtagCandidates });
    theDb.prepare("UPDATE items SET content=?, ai_notes=?, updated_at=datetime('now') WHERE id=?").run(content, JSON.stringify(notes), id);
    theStore.ftsUpdate(id);
    runner.enqueue(id, 'classify');
    emit('item', { id });
    return capture.getItem(id);
  });

  app.post('/api/items/merge', async (req, reply) => {
    const ids = [...new Set((req.body?.ids || []).map(Number).filter(Boolean))];
    if (ids.length < 2) return reply.code(400).send({ error: '至少选择 2 条' });
    const rows = ids.map(id => theDb.prepare("SELECT * FROM items WHERE id=? AND status!='trash'").get(id)).filter(Boolean);
    if (rows.length < 2) return reply.code(404).send({ error: '可合并条目不足 2 条' });
    const sources = rows.map((it, i) => ({
      id: it.id, title: it.title || '(未命名)', url: it.source_url || '', platform: it.source_platform || '',
      kind: it.kind || '', status: it.status || '', content: it.content || '', raw: it.raw || '', summary: it.summary || '', created_at: it.created_at || '', order: i,
    }));
    const text = req.body?.content || rows.map((it, i) => `【来源 ${i + 1}｜${it.title || '未命名'}${it.source_platform ? `｜${it.source_platform}` : ''}】\n\n${it.raw || it.content}`).join('\n\n');
    const title = req.body?.title || `${rows[0].title || '合并条目'} 等 ${rows.length} 条`;
    const r = await capture.capture({
      text, url: '', title,
      source: 'manual', sourceType: 'merge', kindHint: req.body?.kind || '',
    });
    const item = r.items?.[0];
    if (!item) return reply.code(400).send({ error: '合并失败', duplicate: r.duplicate });
    const props = JSON.parse(item.props_json || '{}');
    props.merge_sources = sources;
    props.merged_from_ids = ids;
    props.merge_created_at = new Date().toISOString();
    theDb.prepare('UPDATE items SET props_json=? WHERE id=?').run(JSON.stringify(props), item.id);
    for (const src of rows) {
      theDb.prepare("UPDATE items SET status='trash', deleted_at=datetime('now'), updated_at=datetime('now') WHERE id=?").run(src.id);
      theDb.prepare('INSERT OR IGNORE INTO links(src_id,dst_id) VALUES(?,?)').run(src.id, item.id);
      theStore.ftsUpdate(src.id);
    }
    theStore.ftsUpdate(item.id);
    runner.enqueue(item.id, 'classify');
    emit('items', { ids: [...ids, item.id] });
    emit('item', { id: item.id });
    return { ok: true, item: capture.getItem(item.id), trashed: ids };
  });

  app.post('/api/classify/plans', async (req) => plans.create(req.body || {}));
  // 快速应用：把条目里 AI 已经给出的 suggested_tags 直接写入，无需生成方案。
  // 解决「有建议标签但一直没打上」——之前必须走完整方案流程才会落库。
  app.post('/api/classify/apply-suggested', async (req, reply) => {
    const onlyUntagged = req.body?.onlyUntagged !== false;
    const regenerate = req.body?.regenerate === true; // 重跑 LLM 覆盖旧建议（洗掉旧泛标签）
    const rows = theDb.prepare(`
      SELECT i.id, i.title, i.content, i.ai_notes, i.props_json FROM items i
      WHERE i.status!='trash' ${onlyUntagged ? 'AND NOT EXISTS(SELECT 1 FROM item_tags it WHERE it.item_id=i.id)' : ''}
    `).all();
    const tagIdOf = (name) => {
      const t = tags.resolve(name);
      return t ? { id: t.id, isNew: false } : { id: tags.create(name, { status: 'active' }).id, isNew: true };
    };
    const rowState = new Map(theDb.prepare('SELECT id,status FROM items WHERE status!=\'trash\'').all().map((x) => [x.id, x.status]));
    const collections = theDb.prepare('SELECT id,name,parent_id FROM collections').all();
    const done = [];
    const failed = [];
    const skipped = [];
    const classifyError = (error) => {
      const s = String(error || '');
      if (/402|insufficient_balance/i.test(s)) return { code: 'insufficient_balance', label: 'AI 服务余额不足', detail: '请检查 LLM 服务商账户余额或更换 API Key。' };
      if (/401|403|invalid api key|unauthorized|forbidden/i.test(s)) return { code: 'auth', label: 'API Key 无效或没有权限', detail: '请检查设置里的 Base URL、模型名和 API Key。' };
      if (/429|rate.?limit/i.test(s)) return { code: 'rate_limit', label: 'AI 服务限流', detail: '请求过快或服务繁忙，稍后重试。' };
      if (/timeout|timed out|etimedout/i.test(s)) return { code: 'timeout', label: 'AI 请求超时', detail: '网络或服务响应过慢，稍后重试。' };
      if (/fetch failed|enotfound|econnrefused|econnreset|network/i.test(s)) return { code: 'network', label: '网络连接失败', detail: '无法连接 AI 服务，请检查网络、代理或重启 Catch。' };
      if (/json/i.test(s)) return { code: 'bad_json', label: 'AI 返回格式异常', detail: '模型没有按要求返回 JSON，稍后重试或更换模型。' };
      return { code: 'unknown', label: 'AI 调用失败', detail: s.slice(0, 240) || '未知错误' };
    };
    const processRow = async (r) => {
      let notes = {};
      try { notes = JSON.parse(r.ai_notes || '{}'); } catch { /* 忽略坏 JSON */ }
      let suggested = Array.isArray(notes.suggested_tags) ? notes.suggested_tags.filter(Boolean) : [];
      let hint = null;
      let promptCat = null;
      let error = '';
      // 重新生成：调 LLM 出最新建议并回写 ai_notes，洗掉旧泛标签
      if (regenerate) {
        try {
          const { LlmClient } = await import('./llm.js');
          const client = llm || new LlmClient(theStore.settings, { fetchImpl });
          // regenerate 不传 relatedTags：旧标签池可能含泛词/串味词，让模型基于本文重新打，再经 cleanTags 归并到已有标签
          const { parsed } = await client.extract(r.content || '', {
            relatedTags: tags.frequent(20), // 只给高频池做归并参考，不给内容相似池（避免串味）
            maxTags: parseInt(theStore.settings.get('ai_tags_per_item')) || 5,
            collections,
          });
          suggested = Array.isArray(parsed?.tags) ? parsed.tags.filter(Boolean) : [];
          hint = parsed?.collection_hint || null;
          promptCat = parsed?.prompt_category || null;
          notes.suggested_tags = suggested;
          theDb.prepare('UPDATE items SET ai_notes=? WHERE id=?').run(JSON.stringify(notes), r.id);
        } catch (e) {
          error = String(e.message || e).slice(0, 240);
        }
      }
      // 过滤垃圾/泛标签，复用 plans 的规则
      suggested = plans.cleanTags(suggested);
      if (error) {
        const err = classifyError(error);
        failed.push({ id: r.id, title: r.title || '(未命名)', error: err.detail, code: err.code, label: err.label });
        return;
      }
      if (!suggested.length && !hint) {
        skipped.push({ id: r.id, title: r.title || '(未命名)', reason: 'AI 没有给出可用标签或集合' });
        return;
      }
      const props = (() => { try { return JSON.parse(r.props_json || '{}'); } catch { return {}; } })();
      if (promptCat) { props.prompt_cat = promptCat; theDb.prepare('UPDATE items SET props_json=? WHERE id=?').run(JSON.stringify(props), r.id); }
      theStore.snapshot(r.id, 'batch_tag');
      if (regenerate && rowState.get(r.id) === 'inbox') {
        theDb.prepare("UPDATE items SET status='curated', updated_at=datetime('now') WHERE id=?").run(r.id);
      }
      // regenerate 时先清掉 AI 之前打的旧标签（保留 user 手打的），避免新旧泛标签堆叠
      if (regenerate) theDb.prepare("DELETE FROM item_tags WHERE item_id=? AND source='ai'").run(r.id);
      for (const name of suggested) {
        const { id } = tagIdOf(String(name).trim().slice(0, 60));
        tags.tagItem(r.id, id, { source: 'ai', confidence: 0.7 });
      }
      // 集合建议一并落地：regenerate 的新 hint 优先，否则用 props 里的旧值
      const colPath = hint || props.collection_hint;
      // regenerate 覆盖旧归类：先清掉该条目所有集合挂载，只留最新建议，避免新旧叠加挂多个集合
      if (regenerate) theDb.prepare('DELETE FROM collection_items WHERE item_id=?').run(r.id);
      if (colPath) {
        const parts = String(colPath).split('/').map((s) => s.trim()).filter(Boolean).slice(0, 4);
        let parentId = null;
        for (const name of parts) {
          let c = theDb.prepare('SELECT id FROM collections WHERE name=? AND (parent_id IS ? OR parent_id=?)').get(name, parentId, parentId);
          if (!c) { const ins = theDb.prepare('INSERT INTO collections(name,parent_id) VALUES(?,?)').run(name, parentId); c = { id: Number(ins.lastInsertRowid) }; }
          parentId = c.id;
        }
        if (parentId) theDb.prepare('INSERT INTO collection_items(collection_id,item_id) VALUES(?,?) ON CONFLICT DO NOTHING').run(parentId, r.id);
      }
      done.push(r.id);
    };
    const workers = Array.from({ length: Math.min(3, rows.length) }, async () => {
      while (rows.length) {
        const r = rows.shift();
        if (r) await processRow(r);
      }
    });
    await Promise.all(workers);
    if (done.length) emit('items', { count: done.length });
    const failureSummary = Object.groupBy ? Object.groupBy(failed, (x) => x.code) : {};
    return {
      ok: true,
      count: done.length,
      failed: failed.length,
      skipped: skipped.length,
      failures: failed.slice(0, 20),
      skipped_items: skipped.slice(0, 20),
      failure_summary: Object.fromEntries(Object.entries(failureSummary).map(([k, v]) => [k, v.length])),
      ids: done,
    };
  });
  app.get('/api/classify/plans/:id', async (req) => plans.view(req.params.id));
  app.patch('/api/classify/plans/:id', async (req) => plans.patch(req.params.id, req.body || {}));
  app.post('/api/classify/plans/:id/apply', async (req) => {
    const r = plans.apply(req.params.id);
    emit('items', { plan: r.id });
    return r;
  });
  app.post('/api/classify/plans/:id/undo', async (req) => {
    const r = plans.undo(req.params.id);
    emit('items', { plan: r.id });
    return r;
  });
  app.post('/api/classify/plans/:id/discard', async (req) => plans.discard(req.params.id));

  app.post('/api/items/:id/copy', async (req) => {
    const id = Number(req.params.id);
    theDb.prepare("UPDATE items SET use_count=use_count+1, updated_at=datetime('now') WHERE id=?").run(id);
    return { ok: true, use_count: theDb.prepare('SELECT use_count FROM items WHERE id=?').get(id)?.use_count || 0 };
  });

  // 批量
  app.post('/api/items/batch', async (req) => {
    const { ids = [], action, tag, status } = req.body || {};
    const undo = [];
    for (const id of ids) {
      const it = theDb.prepare('SELECT * FROM items WHERE id=?').get(id);
      if (!it) continue;
      theStore.snapshot(id, 'batch_' + action);
      undo.push({ id, status: it.status, deleted_at: it.deleted_at });
      if (action === 'tag' && tag) {
        const t = tags.create(tag, { status: 'active' });
        if (t) tags.tagItem(id, t.id, { source: 'user' });
      } else if (action === 'untag' && tag) {
        const t = tags.resolve(tag);
        if (t) tags.untagItem(id, t.id);
      } else if (action === 'status' && status) {
        theDb.prepare('UPDATE items SET status=?, deleted_at=? WHERE id=?')
          .run(status, status === 'trash' ? new Date().toISOString() : null, id);
      } else if (action === 'delete') {
        if (it.status === 'trash') theDb.prepare('DELETE FROM items WHERE id=?').run(id); // 仅回收站可永久删除
        continue;
      } else if (action === 'favorite') {
        theDb.prepare('UPDATE items SET favorite=1-favorite WHERE id=?').run(id);
      }
      theStore.ftsUpdate(id);
    }
    emit('items', { ids });
    return { ok: true, undo };
  });

  // 恢复单个
  app.post('/api/items/:id/restore', async (req) => {
    const id = Number(req.params.id);
    theDb.prepare("UPDATE items SET status='inbox', deleted_at=NULL, updated_at=datetime('now') WHERE id=?").run(id);
    theStore.ftsUpdate(id);
    return { ok: true };
  });

  // 回收站清空（二次确认参数 confirm=YES）
  app.post('/api/trash/empty', async (req, reply) => {
    if (req.body?.confirm !== 'YES') return reply.code(400).send({ error: '需要 confirm=YES' });
    const n = theDb.prepare("DELETE FROM items WHERE status='trash'").run();
    return { ok: true, deleted: n.changes };
  });

  // 版本
  app.get('/api/items/:id/versions', async (req) => {
    return theDb.prepare('SELECT id,reason,created_at,title FROM item_versions WHERE item_id=? ORDER BY id DESC LIMIT 50').all(Number(req.params.id));
  });
  app.get('/api/versions/:vid', async (req) => {
    const v = theDb.prepare('SELECT * FROM item_versions WHERE id=?').get(Number(req.params.vid));
    if (!v) return { error: 'not found' };
    const cur = theDb.prepare('SELECT title,content FROM items WHERE id=?').get(v.item_id);
    return { version: v, current: cur, diff: diffLines(JSON.parse(v.snapshot_json).content || '', cur?.content || '') };
  });
  app.post('/api/versions/:vid/restore', async (req) => {
    const v = theDb.prepare('SELECT * FROM item_versions WHERE id=?').get(Number(req.params.vid));
    if (!v) return { error: 'not found' };
    const snap = JSON.parse(v.snapshot_json);
    theStore.snapshot(v.item_id, 'pre-rollback');
    theDb.prepare(`UPDATE items SET title=?, content=?, kind=?, props_json=?, summary=?, updated_at=datetime('now') WHERE id=?`)
      .run(snap.title, snap.content, snap.kind, snap.props_json, snap.summary, v.item_id);
    capture.syncLinks(v.item_id);
    theStore.ftsUpdate(v.item_id);
    return { ok: true };
  });

  // ---------- 标签 ----------
  app.get('/api/tags', async () => {
    return { tags: tags.all(), pending: tags.pending() };
  });
  app.post('/api/tags', async (req) => {
    const { name, color, description } = req.body || {};
    const t = tags.create(name, { status: 'active', color, description });
    return t || { error: 'invalid name' };
  });
  app.post('/api/tags/:id/approve', async (req) => { tags.approve(Number(req.params.id)); return { ok: true }; });
  app.post('/api/tags/:id/reject', async (req) => { tags.reject(Number(req.params.id)); return { ok: true }; });
  app.post('/api/tags/merge', async (req) => {
    const { from, to } = req.body || {};
    const fromId = typeof from === 'number' ? from : tags.resolve(from)?.id;
    const toId = typeof to === 'number' ? to : tags.create(to, { status: 'active' })?.id;
    if (!fromId || !toId) return { error: 'tag not found' };
    tags.merge(fromId, toId);
    return { ok: true };
  });
  app.patch('/api/tags/:id', async (req) => {
    const id = Number(req.params.id);
    const { name, color, description } = req.body || {};
    if (name) {
      const n = normalizeTag(name);
      const conflict = tags.getByName(n);
      if (conflict && conflict.id !== id) return { error: '已存在同名标签' };
      theDb.prepare('UPDATE tags SET name=? WHERE id=?').run(n, id);
    }
    if (color !== undefined) theDb.prepare('UPDATE tags SET color=? WHERE id=?').run(color, id);
    if (description !== undefined) theDb.prepare('UPDATE tags SET description=? WHERE id=?').run(description, id);
    return { ok: true };
  });

  // ---------- 集合 ----------
  app.get('/api/collections', async () => {
    const cols = theDb.prepare('SELECT c.*, (SELECT COUNT(*) FROM collection_items ci WHERE ci.collection_id=c.id) own FROM collections c ORDER BY c.name').all();
    // count 递归累计：父级显示含所有后代集合的总条数
    const kids = new Map();
    for (const c of cols) {
      const p = c.parent_id || 0;
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p).push(c.id);
    }
    const memo = new Map();
    const total = (id) => {
      if (memo.has(id)) return memo.get(id);
      let n = cols.find((c) => c.id === id)?.own || 0;
      for (const k of kids.get(id) || []) n += total(k);
      memo.set(id, n);
      return n;
    };
    for (const c of cols) c.count = total(c.id);
    return cols;
  });
  app.post('/api/collections', async (req) => {
    const { name, parent_id, description, cover } = req.body || {};
    if (!name?.trim()) return { error: 'name required' };
    const r = theDb.prepare('INSERT INTO collections(name,parent_id,description,cover) VALUES(?,?,?,?)').run(name.trim(), parent_id || null, description || '', cover || '');
    return { id: r.lastInsertRowid };
  });
  app.patch('/api/collections/:id', async (req) => {
    const { name, parent_id, description, cover } = req.body || {};
    const id = Number(req.params.id);
    if (name !== undefined) theDb.prepare('UPDATE collections SET name=? WHERE id=?').run(name, id);
    if (parent_id !== undefined) theDb.prepare('UPDATE collections SET parent_id=? WHERE id=?').run(parent_id, id);
    if (description !== undefined) theDb.prepare('UPDATE collections SET description=? WHERE id=?').run(description, id);
    if (cover !== undefined) theDb.prepare('UPDATE collections SET cover=? WHERE id=?').run(cover, id);
    return { ok: true };
  });
  app.delete('/api/collections/:id', async (req) => {
    theDb.prepare('DELETE FROM collections WHERE id=?').run(Number(req.params.id));
    return { ok: true };
  });
  app.post('/api/collections/:id/items', async (req) => {
    const { item_id, add = true } = req.body || {};
    const cid = Number(req.params.id);
    if (add) theDb.prepare('INSERT OR IGNORE INTO collection_items(collection_id,item_id) VALUES(?,?)').run(cid, item_id);
    else theDb.prepare('DELETE FROM collection_items WHERE collection_id=? AND item_id=?').run(cid, item_id);
    return { ok: true };
  });
  app.get('/api/collections/:id/items', async (req) => {
    const rows = theDb.prepare('SELECT i.* FROM collection_items ci JOIN items i ON i.id=ci.item_id WHERE ci.collection_id=? ORDER BY i.updated_at DESC').all(Number(req.params.id));
    const tagMap = tagsForItems(theDb, rows.map(r => r.id));
    return rows.map(r => ({ ...r, tags: tagMap.get(r.id) || [] }));
  });

  // ---------- 导入 ----------
  app.post('/api/import/chat', async (req) => {
    const { format = 'auto', data } = req.body || {};
    let sessions = [];
    if (format === 'chatgpt' || (format === 'auto' && looksLikeChatgpt(data))) sessions = parseChatgptExport(data);
    else if (format === 'claude' || (format === 'auto' && looksLikeClaude(data))) sessions = parseClaudeExport(data);
    else sessions = parseTranscript(typeof data === 'string' ? data : JSON.stringify(data));
    const candidates = candidatesFromSessions(sessions);
    return { sessions: sessions.length, candidates };
  });

  app.post('/api/import/chat/commit', async (req) => {
    const { candidates = [], saveContext = true } = req.body || {};
    const created = [];
    for (const c of candidates) {
      const ctx = saveContext && c.context ? '\n\n<!-- context: ' + c.context.map(m => `${m.role}: ${m.text.slice(0, 200)}`).join(' | ').slice(0, 1500) + ' -->' : '';
      const r = await capture.capture({ text: c.text + ctx, title: c.title, sourceType: 'import', kindHint: 'prompt' });
      if (r.items?.length) created.push(r.items[0].id);
    }
    return { ok: true, created };
  });

  app.post('/api/import/obsidian', async (req) => {
    const { dir } = req.body || {};
    if (!dir || !fs.existsSync(dir)) return { error: '目录不存在' };
    const files = importVault(dir);
    const created = [];
    for (const f of files) {
      const r = await capture.capture({ text: f.content, title: f.title, sourceType: 'import' });
      const item = r.items?.[0];
      if (!item) continue;
      created.push(item.id);
      for (const t of f.tags) {
        const tag = tags.create(t, { status: 'active' });
        if (tag) tags.tagItem(item.id, tag.id, { source: 'user' });
      }
      theDb.prepare('UPDATE items SET props_json=? WHERE id=?')
        .run(JSON.stringify({ ...JSON.parse(item.props_json || '{}'), obsidian_path: f.path }), item.id);
    }
    // 双链
    for (const id of created) capture.syncLinks(id);
    return { ok: true, imported: created.length };
  });

  // ---------- 导出 ----------
  app.get('/api/export/json', async (req, reply) => {
    reply.header('Content-Disposition', 'attachment; filename="catch-export.json"');
    return exportJson(theStore);
  });
  app.post('/api/import/json', async (req) => {
    const n = importJson(theStore, req.body);
    return { ok: true, imported: n };
  });
  app.get('/api/export/obsidian', async (req, reply) => {
    const dir = theStore.settings.get('obsidian_vault');
    const onlyCurated = req.query.curated === '1';
    const zip = req.query.zip === '1';
    if (dir && !zip) {
      const entries = exportToObsidian(theStore, { onlyCurated, outDir: dir });
      return { ok: true, count: entries.length, dir };
    }
    const entries = exportToObsidian(theStore, { onlyCurated });
    const buf = makeZip(entries);
    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', 'attachment; filename="catch-obsidian.zip"');
    return reply.send(buf);
  });
  app.get('/api/export/prompts.md', async (req, reply) => {
    reply.header('Content-Type', 'text/markdown; charset=utf-8');
    reply.header('Content-Disposition', 'attachment; filename="prompts.md"');
    return promptsToMarkdown(theStore);
  });
  app.get('/api/items/:id/export-skill', async (req, reply) => {
    const it = theDb.prepare('SELECT * FROM items WHERE id=?').get(Number(req.params.id));
    if (!it) return reply.code(404).send({ error: 'not found' });
    const files = theDb.prepare('SELECT path,content FROM item_files WHERE item_id=?').all(it.id);
    const name = sanitizeName(it.title || 'skill');
    const skillMd = files.find(f => f.path === 'SKILL.md')?.content
      || buildSkillMd({ name, description: it.summary || it.title || 'A captured skill', body: it.content });
    const entries = [{ name: `${name}/SKILL.md`, data: skillMd }];
    for (const f of files) {
      if (f.path !== 'SKILL.md') entries.push({ name: `${name}/${f.path.replace(/\.\./g, '')}`, data: f.content });
    }
    const buf = makeZip(entries);
    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', `attachment; filename="${name}.zip"`);
    return reply.send(buf);
  });

  // ---------- skill ----------
  app.post('/api/skill/validate', async (req) => {
    const { content = '' } = req.body || {};
    return validateSkill(content);
  });
  app.put('/api/items/:id/files', async (req) => {
    const id = Number(req.params.id);
    const { files = [] } = req.body || {};
    theDb.prepare('DELETE FROM item_files WHERE item_id=?').run(id);
    for (const f of files) {
      if (!f.path || /\.\./.test(f.path)) continue;
      theDb.prepare('INSERT INTO item_files(item_id,path,content) VALUES(?,?,?)').run(id, f.path, f.content || '');
    }
    return { ok: true };
  });

  // ---------- jobs ----------
  app.get('/api/jobs', async () => {
    return {
      counts: theDb.prepare('SELECT state, COUNT(*) c FROM jobs GROUP BY state').all(),
      recent: theDb.prepare('SELECT * FROM jobs ORDER BY id DESC LIMIT 30').all(),
    };
  });
  app.post('/api/jobs/retry-failed', async () => {
    return { ok: true, count: runner.retryFailed() };
  });
  app.post('/api/items/:id/reclassify', async (req, reply) => {
    const id = Number(req.params.id);
    const item = theDb.prepare('SELECT id,source_type FROM items WHERE id=?').get(id);
    if (!item) return reply.code(404).send({ error: 'not found' });
    const type = aiJobType(item);
    runner.enqueue(id, type);
    return { ok: true, type };
  });
  app.post('/api/reclassify', async (req) => {
    const onlyInbox = req.body?.inbox !== false;
    const rows = theDb.prepare(`SELECT id,source_type FROM items WHERE status ${onlyInbox ? '=' : '!='} 'inbox'`).all();
    for (const r of rows) runner.enqueue(r.id, aiJobType(r));
    return { ok: true, count: rows.length };
  });

  // dry-run 试运行：预览 AI 结果不落库
  app.post('/api/dryrun', async (req, reply) => {
    const { item_id, text = '', instruction = '' } = req.body || {};
    let cleaned = text;
    if (item_id) {
      const it = theDb.prepare('SELECT content FROM items WHERE id=?').get(Number(item_id));
      cleaned = it?.content || '';
    }
    if (!cleaned) return reply.code(400).send({ error: '没有内容' });
    const client = llm || new LlmClient(theStore.settings, { fetchImpl });
    if (!client.available()) return reply.code(400).send({ error: '未配置 LLM，无法试运行' });
    const related = tags.suggestRelevant(cleaned, parseInt(theStore.settings.get('tag_suggest_topk')) || 30);
    const seen = new Set(related.map(t => t.id));
    for (const t of tags.frequent(40)) if (!seen.has(t.id)) { related.push(t); seen.add(t.id); }
    const { parsed } = await client.extract(cleaned, {
      relatedTags: related,
      maxTags: parseInt(theStore.settings.get('ai_tags_per_item')) || 5,
      customPrompt: instruction || theStore.settings.get('llm_custom_prompt'),
    });
    return { preview: parsed, relatedTags: related.map(t => t.name) };
  });

  // ---------- 设置 ----------
  app.get('/api/settings', async () => theStore.settings.publicView());
  app.put('/api/settings', async (req) => {
    theStore.settings.setMany(req.body || {});
    return { ok: true };
  });
  app.post('/api/settings/reset-token', async () => {
    return { token: theStore.settings.resetCaptureToken() };
  });
  app.post('/api/settings/test-llm', async (req) => {
    const client = llm || new LlmClient(theStore.settings, { fetchImpl });
    if (!client.available()) return { ok: false, error: '未配置' };
    try { return await client.test(); } catch (e) { return { ok: false, error: e.message }; }
  });
  app.post('/api/settings/test-ocr', async (req) => {
    const chain = ocr || createOcrChain(theStore.settings, { fetchImpl });
    return { results: await chain.testAll() };
  });

  // ---------- 资产 ----------
  app.get('/assets/:file', async (req, reply) => {
    const fname = path.basename(req.params.file);
    if (!/^[a-f0-9]{24}\.(png|jpg|webp|gif)$/.test(fname)) return reply.code(400).send();
    const p = path.join(ASSETS_DIR, fname);
    if (!fs.existsSync(p)) return reply.code(404).send();
    const ext = fname.split('.').pop();
    reply.header('Content-Type', `image/${ext === 'jpg' ? 'jpeg' : ext}`);
    return reply.send(fs.readFileSync(p));
  });
  // 给已有条目加配图（辅助理解；kind=inline 为正文插图）
  app.post('/api/items/:id/assets', async (req, reply) => {
    const it = theDb.prepare('SELECT id FROM items WHERE id=?').get(Number(req.params.id));
    if (!it) return reply.code(404).send({ error: '条目不存在' });
    const kind = req.query?.kind === 'inline' ? 'inline' : 'gallery';
    const added = [];
    if (req.isMultipart()) {
      for await (const part of req.parts()) {
        if (!part.file) continue;
        const buf = await part.toBuffer();
        if (!IMAGE_MIMES.has(part.mimetype)) continue;
        if (buf.length > MAX_IMAGE_BYTES) continue;
        const id = capture.saveAsset(it.id, { buffer: buf, mime: part.mimetype, kind });
        if (id) added.push(id);
      }
    } else return reply.code(400).send({ error: '需要 multipart 图片' });
    // 正文插图不做 OCR（只辅助理解，不入识别区）
    if (kind !== 'inline' && added.length && theStore.settings.get('auto_ocr') !== '0') runner.enqueue(it.id, 'ocr');
    return { ok: true, added: added.length, ids: added };
  });

  // 智能插图：vision LLM 圈出图里的信息区（图表/流程图/代码…），裁出来插进正文。
  // 手动触发，不在抓取管线里默认跑。body: { assetIds?: number[] } 限定只处理某些图。
  app.post('/api/items/:id/smart-figures', async (req, reply) => {
    const id = Number(req.params.id);
    const it = theDb.prepare('SELECT id FROM items WHERE id=?').get(id);
    if (!it) return reply.code(404).send({ error: '条目不存在' });
    try {
      const { extractFigures } = await import('./figures.js');
      const r = await extractFigures(theStore, id, { fetchImpl });
      if (r.reason === 'no_llm') return reply.code(400).send({ error: '未配置视觉模型（需要 LLM 多模态）' });
      if (r.reason === 'no_sharp') return reply.code(400).send({ error: '缺少图像处理依赖 sharp' });
      if (r.reason === 'no_images') return { ok: true, added: [], message: '该条目没有可分析的配图' };
      if (r.reason === 'no_regions') return { ok: true, added: [], message: '图中没有识别到可裁切的信息区域（图表/流程图/代码等）' };
      if (r.added.length) { theStore.ftsUpdate(id); emit('item', { id }); }
      return { ok: true, added: r.added, message: `裁出 ${r.added.filter(a=>!a.dup).length} 张图示已插入正文` };
    } catch (e) {
      return reply.code(500).send({ error: String(e.message || e) });
    }
  });

  // 图解：把长文本笔记生成结构化 HTML infographic，存为 asset（kind='diagram'）。
  // 手动触发。重复生成会替换旧图解（幂等）。
  app.post('/api/items/:id/diagram', async (req, reply) => {
    const id = Number(req.params.id);
    const it = theDb.prepare('SELECT * FROM items WHERE id=?').get(id);
    if (!it) return reply.code(404).send({ error: '条目不存在' });
    if ((it.content || '').trim().length < 100) return reply.code(400).send({ error: '内容太短，没必要图解' });
    const client = llm || new LlmClient(theStore.settings, { fetchImpl });
    if (!client.available()) return reply.code(400).send({ error: '未配置 LLM，请在设置里填写' });
    try {
      const { buildDiagramMessages, wrapDiagram } = await import('./diagram.js');
      const { content: raw } = await client.chat(buildDiagramMessages(it.title, it.content || ''), { json: false, temperature: 0.4, timeoutMs: 150000 });
      // 服务端注入设计系统 CSS 拼成完整 HTML（LLM 只输出 wrap 片段）
      const html = wrapDiagram(raw, it.title);
      if (!/class="wrap"/.test(html) || html.length < 800) throw new Error('生成的图解无效，请重试');
      // 幂等：删旧图解 asset（文件+记录），只留最新一版
      const crypto = await import('node:crypto');
      const fname = 'diagram-' + id + '-' + crypto.createHash('sha256').update(html).digest('hex').slice(0, 10) + '.html';
      for (const old of theDb.prepare("SELECT id,path FROM assets WHERE item_id=? AND kind='diagram'").all(id)) {
        theDb.prepare('DELETE FROM assets WHERE id=?').run(old.id);
        if (old.path) { try { fs.unlinkSync(path.join(ASSETS_DIR, path.basename(old.path))); } catch { /* 已删 */ } }
      }
      fs.writeFileSync(path.join(ASSETS_DIR, fname), html, 'utf8');
      const sha = crypto.createHash('sha256').update(html).digest('hex');
      const ins = theDb.prepare("INSERT INTO assets(item_id,path,sha256,mime,ocr_state,kind) VALUES(?,?,?,?,?,?)")
        .run(id, fname, sha, 'text/html', 'skipped', 'diagram');
      emit('item', { id });
      return { ok: true, assetId: Number(ins.lastInsertRowid), message: '图解已生成' };
    } catch (e) {
      return reply.code(500).send({ error: String(e.message || e) });
    }
  });

  app.get('/api/assets/:id/file', async (req, reply) => {
    const a = theDb.prepare('SELECT * FROM assets WHERE id=?').get(Number(req.params.id));
    if (!a || !a.path) return reply.code(404).send();
    const p = path.join(ASSETS_DIR, path.basename(a.path));
    if (!fs.existsSync(p)) return reply.code(404).send();
    reply.header('Content-Type', a.mime || 'image/png');
    // LLM 生成的 HTML 不可全信：禁脚本+禁联网，只允许内联样式，防 XSS/数据外泄
    if (a.mime === 'text/html') {
      reply.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:");
      if (a.kind === 'diagram') {
        const { loadDesignCss } = await import('./diagram.js');
        const css = loadDesignCss();
        const html = fs.readFileSync(p, 'utf8');
        reply.header('Cache-Control', 'no-store');
        return reply.send(css ? html.replace(/<style>\s*\*\s*\{[^}]*box-sizing:\s*border-box;[^}]*\}[\s\S]*?<\/style>/i, () => `<style>\n${css}\n</style>`) : html);
      }
    }
    return reply.send(fs.readFileSync(p));
  });

  app.put('/api/assets/:id/file', async (req, reply) => {
    const a = theDb.prepare("SELECT * FROM assets WHERE id=? AND kind='diagram'").get(Number(req.params.id));
    if (!a || !a.path) return reply.code(404).send({ error: '图解不存在' });
    const html = String(req.body?.html || '');
    if (html.length < 800 || html.length > 2 * 1024 * 1024) return reply.code(400).send({ error: '图解内容长度无效' });
    if (/<script\b/i.test(html) || /<iframe\b/i.test(html)) return reply.code(400).send({ error: '图解不能包含脚本或嵌套页面' });
    const crypto = await import('node:crypto');
    const sha = crypto.createHash('sha256').update(html).digest('hex');
    const p = path.join(ASSETS_DIR, path.basename(a.path));
    fs.writeFileSync(p, html, 'utf8');
    theDb.prepare('UPDATE assets SET sha256=? WHERE id=?').run(sha, a.id);
    return { ok: true, assetId: a.id, message: '图解已保存' };
  });
  app.delete('/api/assets/:id', async (req, reply) => {
    const a = theDb.prepare('SELECT * FROM assets WHERE id=?').get(Number(req.params.id));
    if (!a) return reply.code(404).send();
    theDb.prepare('DELETE FROM assets WHERE id=?').run(a.id);
    const p = path.join(ASSETS_DIR, path.basename(a.path));
    if (fs.existsSync(p)) fs.unlinkSync(p);
    return { ok: true };
  });

  // ---------- SSE ----------
  app.get('/api/events', (req, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    reply.raw.write('event: hi\ndata: {}\n\n');
    sseClients.add(reply);
    req.raw.on('close', () => sseClients.delete(reply));
    return reply;
  });

  // /capture 页面回退（bookmarklet fallback）：静态页
  app.get('/capture', (req, reply) => {
    reply.type('text/html');
    return `<!doctype html><meta charset="utf-8"><title>保存到 Catch</title><style>body{font-family:system-ui;max-width:640px;margin:40px auto;padding:0 16px}</style><h1>保存到 Catch</h1><form method="post" action="/api/capture"><textarea name="text" rows="10" style="width:100%"></textarea><br><button style="margin-top:8px;padding:8px 16px">保存</button></form><script>const t=new URLSearchParams(location.search).get('text');if(t)document.querySelector('textarea').value=t;</script>`;
  });

  return app;
}

function tagsForItems(db, ids) {
  const map = new Map();
  if (!ids.length) return map;
  const rows = db.prepare(`SELECT it.item_id, t.* FROM item_tags it JOIN tags t ON t.id=it.tag_id WHERE it.item_id IN (${ids.map(() => '?').join(',')})`).all(...ids);
  for (const r of rows) {
    if (!map.has(r.item_id)) map.set(r.item_id, []);
    map.get(r.item_id).push(r);
  }
  return map;
}

function looksLikeChatgpt(data) {
  const arr = Array.isArray(data) ? data : [data];
  return arr[0] && arr[0].mapping !== undefined;
}
function looksLikeClaude(data) {
  const arr = Array.isArray(data) ? data : [data];
  return arr[0] && arr[0].chat_messages !== undefined;
}

function splitBatch(text) {
  const parts = text.split(/^={5,}\s*$/m).map(s => s.trim()).filter(Boolean);
  return parts.length ? parts : [text];
}

// 简易行 diff（LCS），供版本对比
export function diffLines(a, b) {
  const A = String(a).split('\n'), B = String(b).split('\n');
  const dp = Array.from({ length: A.length + 1 }, () => new Uint32Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--)
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { out.push({ type: 'same', text: A[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ type: 'del', text: A[i] }); i++; }
    else { out.push({ type: 'add', text: B[j] }); j++; }
  }
  while (i < A.length) out.push({ type: 'del', text: A[i++] });
  while (j < B.length) out.push({ type: 'add', text: B[j++] });
  return out;
}

// ---- 独立启动 ----
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

// 出站网络自检：失败时给出可操作提示，而不是让用户在无数条 "fetch failed" 里猜
async function probeOutbound(settings) {
  const base = String(settings.get('llm_base_url') || '').replace(/\/+$/, '');
  const key = settings.get('llm_api_key') || '';
  if (!base || !key) return;
  try {
    const r = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(12000),
    });
    // 4xx 也说明网络通（只是鉴权/路径问题），这里只关心"连不上"
    if (r.status >= 500) console.warn(`[网络自检] LLM 返回 HTTP ${r.status}，AI 分类可能失败`);
  } catch (e) {
    console.warn('');
    console.warn('⚠️  [网络自检] 当前进程无法访问外网：' + (e.cause?.code || e.message));
    console.warn('    影响：AI 分类 / OCR 会全部报 "fetch failed"，但抓取本身仍然可用。');
    console.warn('    处理：重启 Catch 服务（npm start）即可恢复，数据不受影响。');
    console.warn('');
  }
}

if (isMain) {
  const host = process.env.HOST || '127.0.0.1';
  const port = parseInt(process.env.PORT) || 5173;
  const app = await buildApp();
  // 预置 AI 行业常用集合（仅真实启动时；测试用 buildApp 不触发）
  if (!app.store.db.prepare('SELECT 1 FROM collections LIMIT 1').get()) {
    const seed = [
      ['写作与文案', '✍️', '各类写作、改写、润色、文案生成 prompt'],
      ['编程与代码', '💻', '代码生成、审查、重构、调试类 prompt/skill'],
      ['绘画与设计', '🎨', 'Midjourney / SD / 视觉设计类提示词'],
      ['学习与效率', '📚', '学习方法、总结、效率工具类 prompt'],
      ['产品与分析', '📊', '产品需求、数据分析、商业分析类'],
      ['翻译与润色', '🌐', '翻译、中英互译、语言润色类'],
    ];
    const ins = app.store.db.prepare('INSERT INTO collections(name,description,cover) VALUES(?,?,?)');
    for (const [n, c, d] of seed) ins.run(n, d, c);
  }
  app.runner.start();
  await app.listen({ host, port });
  console.log(`Catch 已启动: http://${host}:${port}`);
  console.log(`Capture token 见设置页 /api/settings`);
  // 进程内网络自检：长时间运行的进程（尤其 --watch 反复重启）偶尔会失去出站网络能力，
  // 表现为所有 AI 调用都报 "fetch failed"，但外部命令行正常。启动时探一次，早发现早提示。
  void probeOutbound(app.store.settings);
}
