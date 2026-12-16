import { $, $$, esc, icon, get, post, patch, toast, confirmDialog } from './lib.js';
import { state, emit } from './state.js';

let plan = null;
let busy = false;

const host = () => {
  let el = $('#plan');
  if (!el) { el = document.createElement('section'); el.id = 'plan'; el.className = 'plan'; el.setAttribute('aria-label', '分类方案'); $('#app').append(el); }
  return el;
};

export function closePlan() { $('#plan')?.remove(); plan = null; }

export async function openPlan() {
  host().innerHTML = shell(`<div class="empty"><h3>正在读取…</h3></div>`, '');
  try {
    const rows = await get('/api/items?q=' + encodeURIComponent('status:inbox') + '&limit=1');
    renderStart(rows.total);
  } catch (e) { toast(e.message, { error: true }); }
}

function shell(body, foot) {
  return `<header class="plan-head">
    <button class="icon-btn only-narrow" type="button" id="plBack" aria-label="返回">${icon('arrow-left')}</button>
    <h1>分类方案</h1>${plan?.state === 'draft' ? `<button class="btn" type="button" id="plRegen">重新生成</button><button class="btn ghost" type="button" id="plDiscard">丢弃</button>` : ''}
    <button class="btn ghost" type="button" id="plClose">${icon('x')}关闭</button>
  </header>
  <div class="plan-body">${body}</div>${foot ? `<footer class="plan-foot">${foot}</footer>` : ''}`;
}

function renderRunResult(r, { mode = 'regenerate' } = {}) {
  const failed = r.failures || [];
  const title = mode === 'regenerate' ? '重新分类结果' : '补打标签结果';
  const first = failed[0];
  const detail = first
    ? `<div class="classify-result-error"><strong>${esc(first.label || '处理失败')}</strong><span>${esc(first.error || '未知错误')}</span><small>${esc(first.detail || '')}</small></div>`
    : '';
  const skipped = r.skipped ? `<span class="classify-result-skip"><b>${r.skipped}</b> 条跳过</span>` : '';
  const box = `<aside class="classify-result${r.failed ? ' has-error' : ''}" role="status">
    <div class="classify-result-head"><strong>${title}</strong><span>${r.failed ? '部分失败' : '已完成'}</span></div>
    <div class="classify-result-stats"><span><b>${r.count || 0}</b>已处理</span><span><b>${r.failed || 0}</b>失败</span>${skipped}</div>
    ${detail}${r.failed > 1 ? `<small class="classify-result-more">另有 ${r.failed - 1} 条失败，可查看服务设置或稍后重试。</small>` : ''}
  </aside>`;
  $('.plan-body', host())?.insertAdjacentHTML('afterbegin', box);
}

function renderStart(inboxTotal) {
  host().innerHTML = shell(`<div class="empty" style="margin-top:48px">
    <h3>让 AI 给收件箱出一份分类方案</h3>
    <p>生成时<strong>不会修改任何数据</strong>。你可以逐条改标签、改集合、排除不想动的条目，确认后一次应用，应用后还能整体撤销。</p>
    <p>当前收件箱有 <strong>${inboxTotal}</strong> 条，一次最多处理 ${50} 条，超过时可分批生成。${state.settings.llm_api_key_set === '1' ? '' : '<br>还没配置 LLM，将使用关键词启发式生成建议，质量一般，可在「设置」里填写。'}</p>
    <div class="plan-start-actions">
      <button class="btn primary big" type="button" id="plGen" ${inboxTotal ? '' : 'disabled'}>${icon('wand-sparkles')}生成方案</button>
      <button class="btn" type="button" id="plQuickTag">${icon('tag')}一键打上已有建议标签</button>
      <button class="btn" type="button" id="plReTag">${icon('wand-sparkles')}重新生成并打标签</button>
    </div>
    <p class="sub-note" style="margin-top:10px">「一键打标签」直接把 AI 抓取时已生成的建议标签写入，跳过方案确认；「重新生成」会重跑 AI 覆盖旧建议，适合洗掉以前的泛标签。两者都会归入建议集合。</p></div>`, '');
  bindShell();
  $('#plGen').onclick = () => generate({ scope: 'inbox' });
  const qt = $('#plQuickTag');
  if (qt) qt.onclick = async () => {
    if (!(await confirmDialog('一键打标签', '把收件箱里还没有标签的条目，按 AI 已有的建议标签直接写入，并归入建议集合。可逐条在详情页调整。', '开始'))) return;
    qt.disabled = true; qt.textContent = '处理中…';
    try {
      const r = await post('/api/classify/apply-suggested', { onlyUntagged: true });
      toast(r.count ? `已给 ${r.count} 条打上标签` : '没有可补打标签的条目');
      emit('refresh');
      renderStart(Math.max(0, inboxTotal - r.count));
      renderRunResult(r, { mode: 'quick' });
    } catch (e) { toast(e.message, { error: true }); qt.disabled = false; qt.textContent = '一键打上已有建议标签'; }
  };
  const rt = $('#plReTag');
  if (rt) rt.onclick = async () => {
    if (!(await confirmDialog('重新生成并打标签', '对收件箱所有条目重跑 AI，用最新的分类规则覆盖旧建议并写入标签与集合。比「一键打标签」慢，但能洗掉旧的泛标签（学习/提示词 这类大词）。', '开始'))) return;
    rt.disabled = true; rt.textContent = 'AI 处理中…';
    try {
      const r = await post('/api/classify/apply-suggested', { onlyUntagged: false, regenerate: true });
      const msg = r.count ? `已重新分类并打标签 ${r.count} 条` : '没有生成可应用的分类';
      if (r.failed) toast(`${msg}；${r.failed} 条失败：${r.failures?.[0]?.error || '请检查 LLM 配置和网络'}`, { error: true });
      else toast(msg);
      emit('refresh');
      renderStart(Math.max(0, inboxTotal - r.count));
      renderRunResult(r);
    } catch (e) {
      toast(e.message, { error: true });
    } finally {
      rt.disabled = false; rt.textContent = '重新生成并打标签';
    }
  };
}

async function generate(body) {
  if (busy) return;
  busy = true;
  host().innerHTML = shell(`<div class="empty" style="margin-top:48px"><h3>正在生成方案…</h3><p>每条约 1 到 3 秒，请稍候。</p></div>`, '');
  try { plan = await post('/api/classify/plans', body); renderPlan(); }
  catch (e) { toast(e.message, { error: true }); renderStart(0); }
  finally { busy = false; }
}

function stats() {
  const items = plan.plan.items.filter((i) => !i.exclude);
  const newTags = new Set(items.flatMap((i) => i.new_tags));
  const cols = new Set(items.map((i) => i.collection).filter(Boolean));
  const oldCols = new Set(state.collections.map((c) => c.name));
  return { n: items.length, newTags: newTags.size, newCols: [...cols].filter((c) => !oldCols.has(c)).length };
}

export function renderPlan() {
  const p = plan;
  if (p.state === 'applied') return renderApplied();
  const s = stats();
  const items = p.plan.items.map((it) => `<div class="plan-item${it.exclude ? ' off' : ''}" data-id="${it.item_id}">
    <div class="top"><input type="checkbox" ${it.exclude ? '' : 'checked'} data-inc="${it.item_id}" aria-label="包含：${esc(it.title)}">
      <span class="grow">${esc(it.title)}</span><span class="kind" data-k="${esc(it.kind)}">${esc(it.kind)}</span></div>
    ${it.error ? `<p class="status-line bad" style="margin-top:8px">${icon('triangle-alert', 'ico-sm')}生成失败：${esc(it.error)}</p>` : ''}
    <div class="plan-meta">
      <span class="pl-tags">${it.add_tags.map((t) => `<span class="tag-chip">#${esc(t)}${it.new_tags.includes(t) ? '<span class="new-dot" title="新建标签"></span>' : ''}<button class="x" type="button" data-rm="${it.item_id}" data-t="${esc(t)}" aria-label="移除 ${esc(t)}">${icon('x', 'ico-sm')}</button></span>`).join('')}
      <input class="tag-add" data-add="${it.item_id}" placeholder="+ 标签" aria-label="给 ${esc(it.title)} 添加标签"></span>
      <input class="tag-add col-in" style="border-style:solid" list="colList" data-col="${it.item_id}" value="${esc(it.collection || '')}" placeholder="集合" aria-label="集合"></div></div>`).join('');

  const merges = p.plan.merges.map((m, i) => `<div class="merge-row">${icon('merge')}<span class="grow">合并标签：<strong>#${esc(m.from)}</strong> 合并进 <strong>#${esc(m.to)}</strong></span><button class="btn sm" type="button" data-nomerge="${i}">忽略</button></div>`).join('');

  host().innerHTML = shell(`
    ${p.plan.truncated ? `<div class="merge-row" style="margin-bottom:12px">${icon('info')}<span class="grow">收件箱超过一次上限（${p.plan.items.length} 条），本方案只含其中一批。应用后可继续生成下一批。</span><button class="btn sm" type="button" id="plNextBatch">生成下一批</button></div>` : ''}
    ${merges ? `<div style="margin-bottom:16px"><div class="sec-title" style="margin-top:0">合并建议</div>${merges}</div>` : ''}
    <datalist id="colList">${state.collections.map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>
    ${items || '<div class="empty"><h3>收件箱没有可分类的条目</h3></div>'}`,
    `<span class="grow">将处理 <strong>${s.n}</strong> 条，新建 <strong>${s.newTags}</strong> 个标签、<strong>${s.newCols}</strong> 个集合。<span style="color:var(--c-text-3)">带 <span class="new-dot"></span> 的是新标签。</span></span>
     <button class="btn primary big" type="button" id="plApply" ${s.n ? '' : 'disabled'}>确认并应用</button>`);
  bindShell();
  bindEdit();
}

function renderApplied() {
  const s = stats();
  const usedCols = [...new Set(plan.plan.items.filter((i) => !i.exclude && i.collection).map((i) => i.collection))];
  const colChips = usedCols.map((c) => {
    const col = state.collections.find((x) => x.name === c);
    return `<button class="col-chip" type="button" data-col-view="${col ? col.id : ''}" data-col-name="${esc(c)}">${icon('folder', 'ico-sm')}${esc(c)}</button>`;
  }).join('');
  host().innerHTML = shell(`<div class="empty" style="margin-top:40px">
    <h3>已应用</h3>
    <p class="applied-sum">已处理 <strong>${s.n}</strong> 条 · 新建 <strong>${s.newTags}</strong> 个标签 · 归入 <strong>${usedCols.length}</strong> 个集合。每条在应用前都存了版本，可整体撤销。</p>
    ${usedCols.length ? `<div class="applied-cols">${colChips}</div>` : ''}
    <div class="applied-next"><button class="btn" type="button" id="plGoAll">${icon('layers')}查看全部条目</button>${plan.plan.truncated ? `<button class="btn primary" type="button" id="plNextBatch2">${icon('wand-sparkles')}继续分类下一批</button>` : ''}<button class="btn ghost" type="button" id="plUndo">${icon('undo-2')}撤销这次方案</button></div></div>`, '');
  bindShell();
  const nb = $('#plNextBatch2');
  if (nb) nb.onclick = () => generate({ scope: 'inbox' });
  $('#plUndo').onclick = async () => {
    try {
      const r = await post(`/api/classify/plans/${plan.id}/undo`);
      plan = r;
      toast(r.merge_reverted ? '已撤销' : '已撤销标签和集合；被合并掉的标签不会恢复');
      emit('refresh'); closePlan(); emit('go', { type: 'inbox' });
    } catch (e) { toast(e.message, { error: true }); }
  };
  $('#plGoAll').onclick = () => emit('go', { type: 'all' });
  $$('[data-col-view]', host()).forEach((b) => { b.onclick = () => emit('go', { type: 'collection', id: Number(b.dataset.colView), name: b.dataset.colName }); });
}

function bindShell() {
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  on('#plClose', () => emit('go', { type: 'inbox' }));
  on('#plBack', () => emit('go', { type: 'inbox' }));
  on('#plRegen', async () => { if (await confirmDialog('重新生成', '当前的修改会丢失，重新向 AI 要一份方案。', '重新生成')) generate({ scope: 'inbox' }); });
  on('#plNextBatch', async () => {
    if (await confirmDialog('生成下一批', '当前方案未应用的修改会丢失。建议先应用本批，再生成下一批。仍要继续吗？', '继续生成')) generate({ scope: 'inbox' });
  });
  on('#plDiscard', async () => { await post(`/api/classify/plans/${plan.id}/discard`); toast('已丢弃方案'); emit('go', { type: 'inbox' }); });
}

// 局部修改后的重绘：保留滚动位置和焦点，避免整页弹回顶部
function rerender() {
  const body = host().querySelector('.plan-body');
  const st = body ? body.scrollTop : 0;
  const a = document.activeElement;
  const sel = a?.dataset?.add ? `[data-add="${a.dataset.add}"]`
    : a?.dataset?.col ? `[data-col="${a.dataset.col}"]`
    : a?.dataset?.inc ? `[data-inc="${a.dataset.inc}"]` : '';
  const caret = a?.selectionStart ?? null;
  renderPlan();
  const nb = host().querySelector('.plan-body');
  if (nb) nb.scrollTop = st;
  if (sel) {
    const el = host().querySelector(sel);
    if (el) { el.focus(); try { if (caret != null) el.setSelectionRange(caret, caret); } catch { } }
  }
}

async function save(items, merges) {
  try { plan = await patch(`/api/classify/plans/${plan.id}`, { items, merges }); rerender(); }
  catch (e) { toast(e.message, { error: true }); }
}

function bindEdit() {
  const root = host();
  const find = (id) => plan.plan.items.find((i) => i.item_id === Number(id));
  root.onchange = (e) => {
    const inc = e.target.closest('[data-inc]');
    if (inc) return save([{ item_id: Number(inc.dataset.inc), exclude: !inc.checked }]);
    const col = e.target.closest('[data-col]');
    if (col) save([{ item_id: Number(col.dataset.col), collection: col.value.trim() }]);
  };
  root.onclick = (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { const it = find(rm.dataset.rm); return save([{ item_id: it.item_id, add_tags: it.add_tags.filter((t) => t !== rm.dataset.t) }]); }
    const nm = e.target.closest('[data-nomerge]');
    if (nm) return save([], plan.plan.merges.filter((_, i) => i !== Number(nm.dataset.nomerge)));
    if (e.target.closest('#plApply')) apply();
  };
  root.onkeydown = (e) => {
    const add = e.target.closest('[data-add]');
    if (!add || e.key !== 'Enter' || e.isComposing || !add.value.trim()) return;
    const it = find(add.dataset.add);
    save([{ item_id: it.item_id, add_tags: [...it.add_tags, add.value.trim()] }]);
  };
}

async function apply() {
  const s = stats();
  const btn = $('#plApply');
  btn.disabled = true; btn.textContent = '应用中…';
  try {
    plan = await post(`/api/classify/plans/${plan.id}/apply`);
    emit('refresh');
    toast(`已应用：处理 ${s.n} 条，新建 ${s.newTags} 个标签`, { action: '撤销', onAction: async () => {
      await post(`/api/classify/plans/${plan.id}/undo`); emit('refresh'); closePlan(); emit('go', { type: 'inbox' });
    }, ms: 10000 });
    renderApplied();
  } catch (e) { toast(e.message, { error: true }); btn.disabled = false; btn.textContent = '确认并应用'; }
}
