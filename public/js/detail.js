import { $, $$, esc, icon, get, post, patch, put, api, renderMd, markdownToText, copyText, toast, timeAgo, KIND_LABEL, confirmDialog } from './lib.js';
import { state, emit } from './state.js';

let item = null;
let editing = false;
let draft = '';
let previewMode = false;

export const current = () => item;

const SOURCE_TYPE = { manual: '手动', web: '网页', image: '图片', comments: '评论区', import: '导入', merge: '合并' };

function placeholders(text) {
  const set = new Set();
  for (const m of String(text).matchAll(/\{\{\s*([^{}\n]{1,40}?)\s*\}\}|\[([^\[\]\n]{1,20})\]|\{([^{}\n]{1,20})\}/g)) set.add((m[1] || m[2] || m[3]).trim());
  return [...set].slice(0, 12);
}

export function renderEmpty() {
  item = null; editing = false;
  $('#detail').innerHTML = `<div class="detail-empty"><div>
    <h2>选一条看看</h2>
    <p>左侧选中条目后，这里显示正文，并可以一键复制。</p>
    <div class="hints">
      <div><kbd>j</kbd><kbd>k</kbd><span>上下切换</span></div>
      <div><kbd>c</kbd><span>复制当前正文</span></div>
      <div><kbd>/</kbd><span>聚焦搜索</span></div>
      <div><kbd>Ctrl</kbd><kbd>V</kbd><span>在任何位置粘贴即可抓取</span></div>
    </div></div></div>`;
}

export async function showItem(id) {
  let it;
  try { it = await get(`/api/items/${id}`); } catch (e) { toast(e.message, { error: true }); return; }
  if (it.error) { renderEmpty(); toast('该条目已不存在', { error: true }); emit('refresh'); return; }
  item = it; editing = false;
  render();
}

export async function refreshCurrent() {
  if (!item) return;
  const id = item.id;
  try {
    const it = await get(`/api/items/${id}`);
    if (it.error || (item && item.id !== id)) return;
    if (editing) { item = { ...item, processing: it.processing }; return; }
    // 没有实质变化就不重渲，避免详情栏动画每轮轮询重放
    const same = it.updated_at === item.updated_at && it.processing === item.processing
      && (it.content || '') === (item.content || '') && (it.title || '') === (item.title || '');
    if (same) { item = it; return; }
    item = it; render(false);
  } catch { /* 忽略瞬时失败 */ }
}

function tagChip(t) {
  const ai = t.source === 'ai';
  return `<span class="tag-chip${ai ? ' ai' : ''}" title="${ai ? 'AI 建议并经你确认' : '手动添加'}">#${esc(t.name)}<button class="x" type="button" data-untag="${esc(t.name)}" aria-label="移除标签 ${esc(t.name)}">${icon('x', 'ico-sm')}</button></span>`;
}

function removedHtml(list) {
  if (!list.length) return '';
  const WHY = { llm: 'AI 识别为冗余', trailing_hashtags: '末尾话题标签', tracking_params: '链接追踪参数', ui_noise: '界面残留（点赞收藏等）', interaction_count: '互动数字', social_header: '作者/社媒抬头', timestamp: '时间戳', decoration: '分隔装饰' };
  return `<details class="sect" id="secRemoved"><summary><span class="twirl">${icon('chevron-right')}</span><span class="grow">已清洗掉 ${list.length} 处</span><button class="btn sm" type="button" id="btnRestoreRaw">还原原文</button></summary>
    <div class="inner"><ul class="removed-list">${list.map((r) => `<li><span class="why">${esc(WHY[r.reason] || r.reason || '冗余')}</span>${esc(r.text)}</li>`).join('')}</ul>
    <p class="hint" style="margin-top:8px;color:var(--c-text-3);font-size:12px">原文始终保留。「还原原文」会把正文换回抓取时的原始内容，并保存一个版本，可以再回滚。</p></div></details>`;
}

function mergeSourcesHtml(it) {
  const props = typeof it.props_json === 'string' ? JSON.parse(it.props_json || '{}') : (it.props || {});
  const sources = props.merge_sources || [];
  if (!sources.length) return '';
  return `<details class="sect" id="secMerge"><summary><span class="twirl">${icon('chevron-right')}</span><span class="grow">合并来源 · ${sources.length} 条</span></summary><div class="inner"><ul class="rows">${sources.map((s, i) => `<li><span class="grow"><strong>来源 ${i + 1}</strong> ${esc(s.title || '(未命名)')}${s.platform ? `<small style="color:var(--c-text-3)">${esc(s.platform)}</small>` : ''}<br><span style="color:var(--c-text-3);font-size:12px">${esc((s.content || '').slice(0, 140))}${(s.content || '').length > 140 ? '…' : ''}</span></span>${s.id ? `<button class="btn sm ghost" type="button" data-open="${s.id}">打开</button>` : ''}${s.url ? `<a class="btn sm ghost" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">原帖</a>` : ''}</li>`).join('')}</ul></div></details>`;
}

function render(animate = true) {
  const it = item;
  const trash = it.status === 'trash';
  const vars = placeholders(it.content);
  const src = it.source_url ? `${it.source_type === 'comments' ? '评论区 · ' : ''}<a href="${esc(it.source_url)}" target="_blank" rel="noopener noreferrer">${esc(it.source_platform || it.source_url)}</a>` : (SOURCE_TYPE[it.source_type] || '');
  const imgs = (it.assets || []).filter((a) => a.sha256 && a.kind !== 'inline' && a.kind !== 'diagram');
  const diagram = (it.assets || []).find((a) => a.kind === 'diagram');
  const processingLabel = { classify: 'AI 整理', clean: '清洗', ocr: '图片识别', 'summarize-comments': '评论总结' };
  const processing = it.processing ? `<span class="busy">${icon('loader', 'ico-sm')} 正在处理：${esc(it.processing.split(',').map((type) => processingLabel[type] || type).join('、'))}</span>` : '';

  $('#detail').innerHTML = `<div class="d-wrap${animate ? ' d-enter' : ''}">
    <div class="d-top">
      <button class="icon-btn only-narrow" type="button" id="btnBack" aria-label="返回列表">${icon('arrow-left')}</button>
      ${editing ? `<input class="d-title-input" id="edTitle" value="${esc(it.title)}" aria-label="标题">` : `<h1 id="dTitle"${trash ? '' : ' class="editable" tabindex="0" title="点击修改标题"'}>${esc(it.title || '(未命名)')}</h1>`}
      <div class="d-actions">
        ${trash ? `<button class="btn primary" type="button" id="btnRestore">${icon('undo-2')}恢复</button>`
          : `<button class="icon-btn" type="button" id="btnFav" aria-pressed="${!!it.favorite}" aria-label="收藏">${icon('star')}</button>
        <button class="btn primary" type="button" id="btnCopy">${icon('copy')}复制</button>
        <button class="icon-btn" type="button" id="btnMore" aria-label="更多操作" aria-haspopup="true">${icon('ellipsis')}</button>`}
      </div>
    </div>
    <div class="d-meta">
      <span class="kind" data-k="${esc(it.kind)}">${esc(KIND_LABEL[it.kind] || it.kind)}</span>
      ${src ? `<span>${src}</span>` : ''}
      <span>更新于 ${timeAgo(it.updated_at)}</span>
      ${it.use_count ? `<span>已复制 ${it.use_count} 次</span>` : ''}
      ${processing}
    </div>
    ${it.summary && !editing ? `<p class="d-summary">${esc(it.summary)}</p>` : ''}
    <div class="d-tags" id="dTags">${(it.tags || []).map(tagChip).join('')}${trash ? '' : `<input class="tag-add" id="tagAdd" placeholder="+ 添加标签" aria-label="添加标签" maxlength="60">`}</div>
    ${imgs.length ? `<div class="d-images">${imgs.map((a, i) => `<figure><button type="button" class="img-open" data-i="${i}" aria-label="查看大图"><img src="/api/assets/${a.id}/file" alt="${esc(it.title)} 的配图" loading="lazy"></button><figcaption>${a.ocr_state === 'done' ? '已识别文字' : a.ocr_state === 'pending' ? '识别中…' : esc(a.ocr_state || '')}</figcaption><button type="button" class="img-del" data-asset="${a.id}" aria-label="删除图片" title="删除图片">${icon('x', 'ico-sm')}</button></figure>`).join('')}</div>` : ''}
    <div class="body-box">
      <div class="bar"><span class="grow">正文</span>
        ${diagram && !trash ? `<button class="btn sm ghost" type="button" id="btnViewDiagram" title="查看 AI 生成的图解">${icon('bar-chart-3', 'ico-sm')}查看图解</button>` : ''}
        ${trash ? '' : editing
          ? `<button class="btn sm ghost" type="button" id="btnInsImg" title="在光标处插入图片">${icon('image', 'ico-sm')}插图</button><button class="btn sm" type="button" id="btnPreview">${icon('eye', 'ico-sm')}${previewMode ? '编辑' : '预览'}</button><button class="btn sm" type="button" id="btnCancelEdit">取消</button><button class="btn sm primary" type="button" id="btnSaveEdit">保存</button>`
          : `<button class="btn sm ghost" type="button" id="btnEdit">${icon('pencil', 'ico-sm')}编辑</button>`}
      </div>
      ${editing ? (previewMode ? `<div class="md" id="mdBody">${renderMd(draft || it.content)}</div>` : `<textarea class="md-edit" id="edBody" aria-label="正文">${esc(draft || it.content)}</textarea>`) : `<div class="md" id="mdBody">${renderMd(it.content)}</div>`}
    </div>
    ${vars.length && !editing ? `<div class="vars"><span>变量</span>${vars.map((v) => `<code>${esc(v)}</code>`).join('')}</div>` : ''}
    ${it.kind === 'skill' ? `<div id="skillCheck"></div>` : ''}
    ${mergeSourcesHtml(it)}
    ${removedHtml(it.removed || [])}
    <details class="sect" id="secVer"><summary><span class="twirl">${icon('chevron-right')}</span><span class="grow">版本历史</span></summary><div class="inner" id="verBox"><span class="hint">展开后加载…</span></div></details>
    ${(it.related?.length || it.backlinks?.length) ? `<details class="sect" open><summary><span class="twirl">${icon('chevron-right')}</span><span class="grow">相关条目</span></summary><div class="inner"><ul class="rows">
      ${(it.related || []).map((r) => `<li><button class="linklike grow" type="button" data-open="${r.id}">${esc(r.title)}</button><span class="kind" data-k="${esc(r.kind)}">${esc(KIND_LABEL[r.kind] || r.kind)}</span><span style="font-size:12px;color:var(--c-text-3)">共 ${r.shared} 个标签</span></li>`).join('')}
      ${(it.backlinks || []).map((r) => `<li><button class="linklike grow" type="button" data-open="${r.id}">${esc(r.title)}</button><span style="font-size:12px;color:var(--c-text-3)">引用了本条</span></li>`).join('')}
    </ul></div></details>` : ''}
    ${it.collections?.length ? `<div class="d-meta" style="margin-top:16px">集合：${it.collections.map((c) => esc(c.name)).join('、')}</div>` : ''}
  </div>`;
  bind();
  if (it.kind === 'skill') checkSkill();
}

async function checkSkill() {
  const box = $('#skillCheck');
  if (!box || !item) return;
  try {
    const r = await post('/api/skill/validate', { content: item.content });
    const errs = r.errors || [], warns = r.warnings || [];
    box.innerHTML = `<div class="sect" style="padding:12px 16px"><strong>SKILL.md 校验</strong>
      ${!errs.length && !warns.length ? `<p class="status-line ok" style="margin-top:6px">${icon('circle-check')}结构合规</p>`
        : `<ul class="skill-issues">${errs.map((e) => `<li class="e">${icon('triangle-alert', 'ico-sm')} ${esc(e.message || e)}</li>`).join('')}${warns.map((w) => `<li class="w">${icon('info', 'ico-sm')} ${esc(w.message || w)}</li>`).join('')}</ul>`}
      <div style="margin-top:8px"><a class="btn sm" href="/api/items/${item.id}/export-skill">${icon('download', 'ico-sm')}导出 zip</a></div></div>`;
  } catch { box.innerHTML = ''; }
}

async function loadVersions() {
  const box = $('#verBox');
  if (!box || !item) return;
  const list = await get(`/api/items/${item.id}/versions`);
  if (!list.length) { box.innerHTML = '<span class="hint">暂无历史版本。每次编辑或应用方案前都会自动保存。</span>'; return; }
  const REASON = { edit: '编辑', plan_apply: '应用分类方案', restore_raw: '还原原文', reclean: '重新清洗', classify: 'AI 整理', comment_summary: 'AI 评论总结', 'pre-rollback': '回滚前', batch_tag: '批量打标签', batch_status: '批量改状态' };
  box.innerHTML = `<ul class="rows">${list.map((v) => `<li><span class="grow">${esc(REASON[v.reason] || v.reason)} · ${timeAgo(v.created_at)}</span><button class="btn sm" type="button" data-rollback="${v.id}">回滚到此</button><button class="btn sm ghost" type="button" data-ver="${v.id}">对比</button></li>`).join('')}</ul><div id="verDiff"></div>`;
}

async function showDiff(vid) {
  const d = await get(`/api/versions/${vid}`);
  const lines = d.diff.map((l) => `<div class="${l.type === 'add' ? 'add' : l.type === 'del' ? 'del' : ''}">${esc(l.text) || '&nbsp;'}</div>`).join('');
  $('#verDiff').innerHTML = `<p style="margin:12px 0 4px;font-size:12px;color:var(--c-text-3)">删除线为该版本有、当前没有的内容；绿色为当前新增。</p><div class="diff">${lines}</div>
    <div style="margin-top:8px"><button class="btn sm" type="button" id="btnRollback" data-ver="${vid}">回滚到这个版本</button></div>`;
}

function bind() {
  const it = item;
  const on = (sel, fn) => { const el = $(sel); if (el) el.onclick = fn; };

  on('#btnBack', () => emit('back'));
  on('#btnCopy', () => copyItem());
  on('#btnFav', async () => {
    const next = !it.favorite;
    await patch(`/api/items/${it.id}`, { favorite: next });
    it.favorite = next ? 1 : 0;
    const b = $('#btnFav'); if (b) b.setAttribute('aria-pressed', String(next));
    emit('refresh');
  });
  on('#btnRestore', async () => { await post(`/api/items/${it.id}/restore`); toast('已恢复到收件箱'); emit('refresh'); await showItem(it.id); });
  on('#btnEdit', () => { editing = true; draft = ''; render(); $('#edBody')?.focus(); });
  on('#btnCancelEdit', () => { editing = false; draft = ''; render(); });
  on('#btnPreview', () => { previewMode = !previewMode; render(); });
  on('#btnViewDiagram', () => {
    // diagram 在 render 作用域，bind 里访问不到——现场从 item.assets 查
    const dg = (it.assets || []).find((a) => a.kind === 'diagram');
    if (!dg) { toast('还没有生成图解，可在「更多 → 生成图解」创建', { error: true }); return; }
    try { openDiagram(dg.id, it.title); } catch (e) { toast('打开失败：' + e.message, { error: true }); console.error(e); }
  });
  on('#btnInsImg', () => {
    pickImages(async (files) => {
      const ta = $('#edBody');
      if (!ta) return;
      await insertImages(ta, files);
    });
  });
  // 粘贴 / 拖拽图片直接插图
  const ta = $('#edBody');
  if (ta) {
    ta.onpaste = (e) => {
      const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      insertImages(ta, files);
    };
    ta.ondrop = (e) => {
      const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      insertImages(ta, files);
    };
    ta.ondragover = (e) => e.preventDefault();
    ta.oninput = () => { draft = ta.value; };
  }
  on('#btnSaveEdit', async () => {
    const edEl = $('#edBody');
    const content = edEl ? edEl.value : draft, title = $('#edTitle').value.trim();
    // [[条目名]] 自动补全：输入 [[ 时提示已有条目标题
    const ed = $('#edBody');
    let suggestBox = null;
    const closeSuggest = () => { suggestBox?.remove(); suggestBox = null; };
    const showSuggest = async (rect, query) => {
      closeSuggest();
      const r = await get(`/api/items?limit=50&status=all`);
      const titles = r.rows.map(x => x.title).filter(t => t && t.toLowerCase().includes(query.toLowerCase())).slice(0, 8);
      if (!titles.length) return;
      suggestBox = document.createElement('div');
      suggestBox.className = 'wikilinks-suggest';
      suggestBox.style.left = rect.left + 'px';
      suggestBox.style.top = (rect.bottom + 4) + 'px';
      suggestBox.innerHTML = titles.map(t => `<button type="button" data-title="${esc(t)}">${esc(t)}</button>`).join('');
      suggestBox.onclick = (e) => {
        const b = e.target.closest('[data-title]');
        if (!b) return;
        const before = ed.value.slice(0, ed.selectionStart);
        const after = ed.value.slice(ed.selectionStart);
        const link = `[[${b.dataset.title}]]`;
        ed.value = before + link + after;
        ed.selectionStart = ed.selectionEnd = before.length + link.length;
        ed.dispatchEvent(new Event('input'));
        closeSuggest();
      };
      document.body.append(suggestBox);
    };
    ed.addEventListener('input', async () => {
      const before = ed.value.slice(0, ed.selectionStart);
      const m = before.match(/\[\[([^\[\]]*)$/);
      if (m) {
        const r = ed.getBoundingClientRect();
        const sel = ed.selectionStart;
        const line = ed.value.slice(0, sel).split('\n').length;
        const lh = parseInt(getComputedStyle(ed).lineHeight) || 22;
        showSuggest({ left: r.left + 12, bottom: r.top + 8 + line * lh, width: r.width }, m[1]);
      } else closeSuggest();
    });
    ed.addEventListener('blur', closeSuggest);
    await patch(`/api/items/${it.id}`, title && title !== it.title ? { content, title } : { content });
    editing = false; draft = '';
    toast('已保存，旧版本在「版本历史」里'); emit('refresh'); await showItem(it.id);
  });
  on('#btnRestoreRaw', async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!(await confirmDialog('还原原文', '正文会换回抓取时的原始内容，当前内容会存为一个版本，可再回滚。', '还原'))) return;
    await post(`/api/items/${it.id}/restore-raw`);
    toast('已还原原文', { action: '撤销', onAction: async () => { await rollbackLatest(it.id); } });
    emit('refresh'); await showItem(it.id);
  });
  on('#btnMore', (e) => openMore(e.currentTarget));

  // 标题原地编辑：点击变输入框，回车/失焦保存，Esc 取消
  const h1 = $('#dTitle.editable');
  const editTitle = () => {
    const inp = document.createElement('input');
    inp.className = 'd-title-input'; inp.value = it.title || ''; inp.setAttribute('aria-label', '标题'); inp.maxLength = 200;
    h1.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const finish = async (save) => {
      if (done) return; done = true;
      const v = inp.value.trim();
      if (save && v && v !== it.title) {
        await patch(`/api/items/${it.id}`, { title: v });
        it.title = v; toast('标题已修改，之后 AI 整理不会再改它');
        emit('refresh');
      }
      render(false);
    };
    inp.onkeydown = (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') finish(false);
    };
    inp.onblur = () => finish(true);
  };
  if (h1) { h1.onclick = editTitle; h1.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); editTitle(); } }; }

  const add = $('#tagAdd');
  if (add) add.onkeydown = async (e) => {
    if (e.key !== 'Enter' || !add.value.trim() || e.isComposing) return;
    const tags = [...(it.tags || []).map((t) => t.name), add.value.trim()];
    await patch(`/api/items/${it.id}`, { tags });
    emit('refresh'); await showItem(it.id);
  };
  $('#dTags').onclick = async (e) => {
    const b = e.target.closest('[data-untag]');
    if (!b) return;
    await patch(`/api/items/${it.id}`, { tags: (it.tags || []).map((t) => t.name).filter((n) => n !== b.dataset.untag) });
    emit('refresh'); await showItem(it.id);
  };
  $$('[data-open]').forEach((b) => { b.onclick = () => emit('select', Number(b.dataset.open)); });
  $('#secVer')?.addEventListener('toggle', (e) => { if (e.target.open) loadVersions(); });
  $('#detail').onclick = async (e) => {
    const del = e.target.closest('.img-del');
    if (del) {
      e.preventDefault(); e.stopPropagation();
      if (!(await confirmDialog('删除图片', '删除后无法恢复。', '删除'))) return;
      await api('DELETE', `/api/assets/${del.dataset.asset}`);
      toast('已删除'); emit('refresh'); await showItem(it.id);
      return;
    }
    const io = e.target.closest('.img-open');
    if (io) { openViewer((it.assets || []).filter((a) => a.sha256 && a.kind !== 'diagram'), Number(io.dataset.i) || 0); return; }
    // 正文内嵌图（裁切图/手动插图）点击放大
    const inlineImg = e.target.closest('.md img');
    if (inlineImg && inlineImg.src) {
      const m = inlineImg.src.match(/\/api\/assets\/(\d+)\/file/);
      if (m) {
        const assets = (it.assets || []).filter((a) => a.sha256 && a.kind !== 'diagram');
        const idx = assets.findIndex((a) => String(a.id) === m[1]);
        if (idx >= 0) { openViewer(assets, idx); return; }
        // asset 不在当前列表（可能inline未返回），单独打开这一张
        openViewer([{ id: m[1] }], 0);
        return;
      }
    }
    const rb = e.target.closest('[data-rollback]');
    if (rb) {
      await post(`/api/versions/${rb.dataset.rollback}/restore`);
      toast('已回滚到该版本'); emit('refresh'); await showItem(it.id);
      return;
    }
    const v = e.target.closest('[data-ver]');
    if (v) await showDiff(v.dataset.ver);
  };
}

// 图解查看器：全屏对话框内嵌 sandboxed iframe 渲染 HTML 图解（禁脚本，安全隔离）
function openDiagram(assetId, title = '') {
  const ov = document.createElement('div');
  ov.className = 'viewer diagram-viewer';
  ov.innerHTML = `
    <div class="dg-bar">
      <span class="dg-title">${esc(title || '图解')}</span>
      <span class="dg-spacer"></span>
      <button type="button" class="btn sm ghost dg-edit" data-edit="0">${icon('pencil', 'ico-sm')}编辑</button>
      <button type="button" class="btn sm primary dg-save" hidden>${icon('save', 'ico-sm')}保存</button>
      <a class="btn sm ghost dg-open" href="/api/assets/${assetId}/file" target="_blank" rel="noopener">${icon('external-link', 'ico-sm')}新窗口打开</a>
      <button type="button" class="v-x" aria-label="关闭">${icon('x')}</button>
    </div>
    <iframe class="dg-frame" sandbox="allow-same-origin" src="/api/assets/${assetId}/file" title="图解"></iframe>`;
  const frame = ov.querySelector('.dg-frame');
  const edit = ov.querySelector('.dg-edit');
  const save = ov.querySelector('.dg-save');
  let editingDiagram = false, dirty = false;
  edit.disabled = true;
  const markDirty = () => { dirty = true; save.hidden = false; save.textContent = '保存修改'; };
  const blocks = '.section, .overview, .section > :is(.stats,.flow,.tl,.chain,.matrix,.loop,.hub,.pyramid,.grid2,.cluster,.vs-grid,.nest,.panel,.foot,.donut-wrap), .takeaway, .overview-node, .feature, .vs-card, .tl-item, .stat';
  const setEditing = (on) => {
    const doc = frame.contentDocument;
    if (!doc?.body) return;
    editingDiagram = on;
    doc.querySelectorAll('.wrap, .wrap *').forEach((el) => {
      if (el.closest('svg') || el.matches('.dg-delete')) return;
      if (!on) el.removeAttribute('contenteditable');
      else if ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) el.contentEditable = 'plaintext-only';
    });
    doc.documentElement.classList.toggle('dg-editing', on);
    edit.dataset.edit = on ? '1' : '0';
    edit.innerHTML = on ? `${icon('eye', 'ico-sm')}预览` : `${icon('pencil', 'ico-sm')}编辑`;
    save.hidden = !on && !dirty;
    if (on) {
      doc.querySelectorAll(blocks).forEach((el) => {
        if (el.querySelector(':scope > .dg-delete')) return;
        const b = doc.createElement('button');
        b.className = 'dg-delete'; b.type = 'button'; b.contentEditable = 'false';
        b.textContent = el.matches('.section,.overview') ? '删除区块' : '删除组件';
        el.append(b);
      });
      doc.addEventListener('click', onDelete);
    } else {
      doc.querySelectorAll('.dg-delete').forEach((b) => b.remove());
      doc.removeEventListener('click', onDelete);
    }
  };
  const onDelete = (e) => {
    const b = e.target.closest?.('.dg-delete');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const target = b.parentElement;
    if (!target.matches(blocks) || !window.confirm(`确定${b.textContent}？保存前可关闭图解放弃修改。`)) return;
    target.remove();
    markDirty();
  };
  edit.onclick = () => setEditing(!editingDiagram);
  save.onclick = async () => {
    try {
      const doc = frame.contentDocument;
      setEditing(false);
      const copy = doc.documentElement.cloneNode(true);
      copy.querySelectorAll('style').forEach((s) => { if (s.textContent.includes('.dg-delete')) s.remove(); });
      copy.querySelectorAll('[contenteditable]').forEach((el) => el.removeAttribute('contenteditable'));
      const html = '<!DOCTYPE html>\n' + copy.outerHTML;
      edit.disabled = save.disabled = true;
      await put(`/api/assets/${assetId}/file`, { html });
      dirty = false;
      save.hidden = true;
      toast('图解已保存');
    } catch (e) { setEditing(true); toast(e.message || '图解保存失败', { error: true }); }
    finally { edit.disabled = save.disabled = false; }
  };
  const close = () => {
    if (save.disabled || (dirty && !window.confirm('还有未保存的修改，放弃并关闭？'))) return;
    document.removeEventListener('keydown', onKey, true); ov.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  ov.querySelector('.v-x').onclick = close;
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    if (!doc?.querySelector('.wrap')) return toast('图解加载失败，请重新打开', { error:true });
    edit.disabled = false;
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('input', markDirty);
    doc.head.insertAdjacentHTML('beforeend', `<style>
      .dg-editing [contenteditable="plaintext-only"] { outline:1px dashed #73904380; outline-offset:2px; cursor:text; }
      .dg-editing [contenteditable="plaintext-only"]:focus { outline:2px solid #60910b; }
      .dg-editing :is(${blocks}) { position:relative; margin-top:38px; }
      .dg-editing .dg-delete { position:absolute; right:0; top:-30px; z-index:10; border:1px solid #ddd; border-radius:99px; background:white; color:#703423; padding:4px 9px; font:12px system-ui; cursor:pointer; }
    </style>`);
  });
  document.addEventListener('keydown', onKey, true);
  document.body.append(ov);
}

// 图片查看器：点击放大，×/Esc/点击空白关闭，←→或点击左右按钮切换
function openViewer(assets, startIdx) {
  if (!assets?.length) return;
  let i = Math.max(0, Math.min(startIdx, assets.length - 1));
  const ov = document.createElement('div');
  ov.className = 'viewer';
  ov.innerHTML = `
    <button type="button" class="v-x" aria-label="关闭">${icon('x')}</button>
    <button type="button" class="v-prev" aria-label="上一张">${icon('chevron-left')}</button>
    <figure class="v-stage"><img alt="配图预览"><figcaption class="v-cap"></figcaption></figure>
    <button type="button" class="v-next" aria-label="下一张">${icon('chevron-right')}</button>
    <div class="v-count"></div>`;
  const img = ov.querySelector('img');
  const cap = ov.querySelector('.v-cap');
  const count = ov.querySelector('.v-count');
  const prev = ov.querySelector('.v-prev');
  const next = ov.querySelector('.v-next');
  const show = () => {
    const a = assets[i];
    img.src = `/api/assets/${a.id}/file`;
    cap.textContent = a.ocr_state === 'done' ? '已识别文字' : '';
    count.textContent = `${i + 1} / ${assets.length}`;
    prev.style.display = next.style.display = assets.length > 1 ? '' : 'none';
  };
  const go = (d) => { i = (i + d + assets.length) % assets.length; show(); };
  const close = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  };
  ov.querySelector('.v-x').onclick = close;
  prev.onclick = (e) => { e.stopPropagation(); go(-1); };
  next.onclick = (e) => { e.stopPropagation(); go(1); };
  ov.onclick = (e) => { if (e.target === ov || e.target.closest('.v-stage') === null) close(); };
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(ov);
  show();
}

async function rollbackLatest(id) {
  const list = await get(`/api/items/${id}/versions`);
  const pre = list.find((v) => v.reason === 'restore_raw');
  if (pre) { await post(`/api/versions/${pre.id}/restore`); emit('refresh'); await showItem(id); }
}

export async function copyItem() {
  if (!item || item.status === 'trash') return;
  const ok = await copyText(markdownToText(item.content));
  if (!ok) { toast('浏览器拒绝了复制，请手动选中复制', { error: true }); return; }
  const r = await post(`/api/items/${item.id}/copy`);
  item.use_count = r.use_count;
  toast('已复制到剪贴板');
  const btn = $('#btnCopy');
  if (btn) { btn.innerHTML = `${icon('check')}已复制`; setTimeout(() => { if ($('#btnCopy')) $('#btnCopy').innerHTML = `${icon('copy')}复制`; }, 1500); }
}

export async function toggleFavorite() { $('#btnFav')?.click(); }

function pickImages(cb) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp,image/gif'; inp.multiple = true; inp.hidden = true;
  document.body.append(inp);
  inp.onchange = () => { cb([...inp.files]); inp.remove(); };
  inp.click();
}

// 上传图片并在 textarea 光标处插入 markdown 图片语法
async function insertImages(ta, files) {
  const it = item;
  const fd = new FormData();
  for (const f of files) fd.append('images', f, f.name || 'img.png');
  toast('上传图片中…');
  const r = await api('POST', `/api/items/${it.id}/assets?kind=inline`, fd);
  const ids = r.ids || [];
  if (!ids.length) { toast('没加成功', { error: true }); return; }
  const md = ids.map((id) => `![](/api/assets/${id}/file)`).join('\n');
  const s = ta.selectionStart ?? ta.value.length;
  const before = ta.value.slice(0, s), after = ta.value.slice(ta.selectionEnd ?? s);
  const sep = before && !before.endsWith('\n') ? '\n' : '';
  ta.value = `${before}${sep}${md}\n${after}`;
  ta.focus();
  ta.selectionStart = ta.selectionEnd = s + sep.length + md.length + 1;
  draft = ta.value;
  toast(`已插入 ${ids.length} 张图`);
}

function openMore(anchor) {
  document.getElementById('moreMenu')?.remove();
  const it = item;
  const menu = document.createElement('div');
  menu.id = 'moreMenu';
  menu.setAttribute('role', 'menu');
  menu.style.cssText = 'position:fixed;z-index:70;min-width:200px;padding:6px;background:var(--c-raised);border:.5px solid var(--c-line);border-radius:var(--r-l);box-shadow:0 1px 6px rgba(0,0,0,.12)';
  const r = anchor.getBoundingClientRect();
  menu.style.top = `${r.bottom + 6}px`; menu.style.right = `${innerWidth - r.right}px`;
  const isComments = it.source_type === 'comments';
  const items = [
    ['kind', '改类型…', 'tag'], ['collection', '加入集合…', 'folder'], ['addimg', '添加图片…', 'image'], ['reclean', isComments ? '重新清洗评论…' : '重新清洗…', 'sparkles'], ['reclassify', isComments ? '重新总结评论' : '重新生成建议标签', 'refresh-cw'],
    ['exportPdf', '导出 PDF', 'download'], ['exportDoc', '导出 Word', 'file-text'],
    ['smartfig', '智能插图…', 'image'], ['diagram', '生成图解…', 'sparkles'], ['archive', it.status === 'archived' ? '取消归档' : '归档', 'archive'], ['trash', '移到回收站', 'trash-2'],
  ];
  menu.innerHTML = items.map(([k, l, ic]) => `<button class="nav-item" role="menuitem" type="button" data-act="${k}">${icon(ic)}<span>${l}</span></button>`).join('');
  document.body.append(menu);
  const close = () => { menu.remove(); document.removeEventListener('click', away, true); };
  const away = (e) => { if (!menu.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener('click', away, true));
  menu.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    close();
    const act = b.dataset.act;
    if (act === 'trash') {
      await patch(`/api/items/${it.id}`, { status: 'trash' });
      toast('已移到回收站', { action: '撤销', onAction: async () => { await post(`/api/items/${it.id}/restore`); emit('refresh'); } });
      emit('deselect'); emit('refresh');
    } else if (act === 'archive') {
      await patch(`/api/items/${it.id}`, { status: it.status === 'archived' ? 'inbox' : 'archived' });
      toast(it.status === 'archived' ? '已取消归档' : '已归档'); emit('refresh'); await showItem(it.id);
    } else if (act === 'reclassify') {
      await post(`/api/items/${it.id}/reclassify`);
      toast(isComments ? '已排队，正在总结评论…' : '已排队，完成后可在「分类方案」里查看建议'); emit('refresh');
    } else if (act === 'reclean') {
      const message = isComments
        ? '从清洗后的评论原文重新生成观点总结。当前总结会存为一个版本，可在「版本历史」回滚。'
        : '用抓取时的原文和全部图片识别文字重新生成正文，去掉噪音后再让 AI 重新排版。当前正文会存为一个版本，可在「版本历史」回滚。';
      if (!(await confirmDialog(isComments ? '重新清洗评论' : '重新清洗', message, '重新清洗'))) return;
      await post(`/api/items/${it.id}/reclean`);
      toast(isComments ? '已重新清洗，正在总结评论…' : '已重新清洗，AI 排版中…', { action: '撤销', onAction: async () => {
        const v = (await get(`/api/items/${it.id}/versions`)).find((x) => x.reason === 'reclean');
        if (v) { await post(`/api/versions/${v.id}/restore`); emit('refresh'); await showItem(it.id); }
      } });
      emit('refresh'); await showItem(it.id);
    } else if (act === 'smartfig') {
      const hasImgs = (it.assets || []).some((a) => a.sha256 && a.kind !== 'inline' && a.kind !== 'diagram');
      if (!hasImgs) { toast('该条目没有可分析的配图', { error: true }); return; }
      if (!(await confirmDialog('智能插图', '让视觉模型分析配图，把里面的图表、流程图、代码块等关键信息区域裁出来插入正文末尾的「关键图示」一节。当前正文会存为版本，可回滚。', '开始裁切'))) return;
      toast('正在分析并裁切…');
      try {
        const r = await post(`/api/items/${it.id}/smart-figures`);
        if (r.added?.length) {
          toast(r.message || `已插入 ${r.added.filter(a=>!a.dup).length} 张图示`, { action: '撤销', onAction: async () => {
            const v = (await get(`/api/items/${it.id}/versions`)).find((x) => x.reason === 'smart_figures');
            if (v) { await post(`/api/versions/${v.id}/restore`); emit('refresh'); await showItem(it.id); }
          } });
          emit('refresh'); await showItem(it.id);
        } else toast(r.message || '没有识别到可裁切的信息区域');
      } catch (e) { toast(e.message || '裁切失败', { error: true }); }
    } else if (act === 'diagram') {
      if ((it.content || '').trim().length < 100) { toast('内容太短，没必要图解', { error: true }); return; }
      const existing = (it.assets || []).find((a) => a.kind === 'diagram');
      const msg = existing
        ? '已有一版图解，重新生成会覆盖它。用 AI 把这篇笔记提炼成结构化的 HTML 图解（流程/分层/对比/要点），便于快速理解。'
        : '用 AI 把这篇笔记提炼成结构化的 HTML 图解（流程/分层/对比/要点），色调统一、便于快速理解。';
      if (!(await confirmDialog('生成图解', msg, existing ? '重新生成' : '开始生成'))) return;
      toast('正在生成图解…（内容较长时需要十几秒）');
      try {
        const r = await post(`/api/items/${it.id}/diagram`);
        if (r.assetId) {
          toast('图解已生成', { action: '查看', onAction: () => openDiagram(r.assetId, it.title) });
          emit('refresh'); await showItem(it.id);
        } else toast(r.message || '生成失败', { error: true });
      } catch (e) { toast(e.message || '生成图解失败', { error: true }); }
    } else if (act === 'exportPdf') {
      exportPdf(it);
    } else if (act === 'exportDoc') {
      exportDoc(it);
    } else if (act === 'addimg') {
      pickImages(async (files) => {
        const fd = new FormData();
        for (const f of files) fd.append('images', f, f.name || 'img.png');
        const r = await api('POST', `/api/items/${it.id}/assets`, fd);
        toast(r.added ? `已加 ${r.added} 张图` : '没加成功', r.added ? {} : { error: true });
        emit('refresh'); await showItem(it.id);
      });
    } else if (act === 'kind') emit('dialog', 'kind');
    else if (act === 'collection') emit('dialog', 'collection');
  };
}

// 导出 PDF：打开打印视图，浏览器打印成 PDF
function exportPdf(it) {
  const w = window.open('', '_blank', 'width=800,height=1000');
  if (!w) { toast('弹窗被拦截，请允许弹窗', { error: true }); return; }
  const title = it.title || '(未命名)';
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:-apple-system,"Segoe UI",system-ui,sans-serif;max-width:700px;margin:40px auto;padding:0 20px;color:#1c1c1e;line-height:1.7}
h1{font-size:22px;margin-bottom:8px} .meta{color:#86868b;font-size:13px;margin-bottom:24px}
img{max-width:100%;height:auto} pre,code{background:#f5f5f7;padding:2px 6px;border-radius:4px;font-size:13px}
@media print{body{margin:0} h1{page-break-after:avoid}}</style></head><body>
<h1>${esc(title)}</h1><div class="meta">${esc(KIND_LABEL[it.kind]||it.kind)} · ${new Date(it.updated_at).toLocaleDateString('zh-CN')}</div>
<div class="content">${renderMd(it.content||'')}</div></body></html>`;
  w.document.write(html); w.document.close();
  w.onload = () => { w.print(); };
}

// 导出 Word：生成 .doc HTML 文件（Word 可直接打开）
function exportDoc(it) {
  const title = it.title || '(未命名)';
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:"Segoe UI",system-ui,sans-serif;max-width:700px;margin:40px auto;line-height:1.7}
h1{font-size:20px} .meta{color:#86868b;font-size:12px;margin-bottom:20px}
img{max-width:100%;height:auto} pre,code{background:#f5f5f7;padding:2px 6px}</style></head><body>
<h1>${esc(title)}</h1><div class="meta">${esc(KIND_LABEL[it.kind]||it.kind)} · ${new Date(it.updated_at).toLocaleDateString('zh-CN')}</div>
<div class="content">${renderMd(it.content||'')}</div></body></html>`;
  const blob = new Blob(['\ufeff' + html], { type: 'application/msword' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${title.replace(/[\\/:*?"<>|]/g, '_')}.doc`;
  a.click(); URL.revokeObjectURL(a.href);
  toast('已导出 Word');
}
