// Catch 扩展后台：右键菜单 + 快捷键 + 调 capture API
const DEFAULT_SERVER = 'http://127.0.0.1:5173';

async function cfg() {
  const s = await chrome.storage.sync.get(['server', 'token']);
  return { server: (s.server || DEFAULT_SERVER).replace(/\/+$/, ''), token: s.token || '' };
}

async function capture(payload) {
  const { server, token } = await cfg();
  const r = await fetch(server + '/api/capture', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(payload),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'HTTP ' + r.status);
  return d;
}

function notify(title, msg, ok = true) {
  // 通知可能被系统/用户屏蔽，失败时退回角标，避免"点了没反应"
  try {
    chrome.notifications.create('', {
      type: 'basic', iconUrl: 'icons/icon48.png',
      title, message: msg, priority: 0,
    }, () => {
      if (chrome.runtime.lastError) flashBadge(ok ? '✓' : '!');
    });
  } catch { flashBadge(ok ? '✓' : '!'); }
}

// 通知不可用时，用工具栏角标做一次性反馈
function flashBadge(text) {
  try {
    chrome.action.setBadgeBackgroundColor({ color: text === '!' ? '#d93a2b' : '#90e203' });
    chrome.action.setBadgeText({ text });
    setTimeout(() => chrome.action.setBadgeText({ text: '' }), 2200);
  } catch { /* 无 action 时忽略 */ }
}

// 暂存数角标：让用户随时看到"到底存进去没有"
async function syncBadge() {
  try {
    const data = await chrome.storage.local.get('catch.selectionClips');
    const n = Array.isArray(data['catch.selectionClips']) ? data['catch.selectionClips'].length : 0;
    chrome.action.setBadgeBackgroundColor({ color: '#90e203' });
    chrome.action.setBadgeText({ text: n ? String(n) : '' });
  } catch { /* 忽略 */ }
}

async function savePage(tab) {
  if (!tab?.id) { notify('保存失败', '没有可保存的标签页', false); return; }
  try {
    // 优先问 content script 要渲染后正文+图片（含登录态）；拿不到退回只发链接
    let payload = { url: tab.url, title: tab.title };
    try {
      const c = await chrome.tabs.sendMessage(tab.id, { type: 'getContent' });
      if (c && (c.text || c.images?.length)) payload = { ...payload, text: c.text, images: c.images, source: 'extension-page' };
    } catch { /* 页面无 content script（如 chrome:// 页）→ 只发链接 */ }
    const r = await capture(payload);
    notify('已保存到 Catch', r.count ? '页面已入收件箱' : '已存在相同内容', true);
  } catch (e) { notify('保存失败', String(e.message || e), false); }
}

async function stashSelection(clip) {
  const value = String(clip?.text || '').trim();
  if (!value) return { error: '没有选中文本' };
  try {
    const data = await chrome.storage.local.get('catch.selectionClips');
    const clips = Array.isArray(data['catch.selectionClips']) ? data['catch.selectionClips'] : [];
    if (clips.some(c => c.text.trim() === value)) { void syncBadge(); return { count: clips.length, duplicate: true }; }
    clips.push({ text: value, url: clip.url || '', title: clip.title || '', addedAt: Date.now() });
    await chrome.storage.local.set({ 'catch.selectionClips': clips });
    void syncBadge();
    return { count: clips.length };
  } catch (e) { return { error: String(e.message || e) }; }
}

// 右键菜单给的 selectionText 可能为空或被截断（iframe 内选区、超长文本），
// 所以优先向页面要真实选区，拿不到再退回 info.selectionText。
async function readSelection(tab, fallback) {
  const fb = String(fallback || '').trim();
  if (!tab?.id) return fb;
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, func: () => window.getSelection()?.toString() || '',
    });
    const real = String(result || '').trim();
    // 页面里拿到的更完整时优先用它（selectionText 可能被截断）
    if (real && (real.length >= fb.length || !fb)) return real;
  } catch { /* chrome:// 页、PDF 查看器等无法注入 → 用 fallback */ }
  return fb;
}

async function saveSelection(tab, text) {
  const value = await readSelection(tab, text);
  if (!value) {
    notify('没有存到选区', '请先在页面上选中文字，再右键保存', false);
    return;
  }
  // 右键是「保存」，就直接入库；暂存是另一个显式动作（菜单里的「暂存选区」）
  const t = tab?.title || '';
  try {
    const r = await capture({
      text: value,
      url: tab?.url || '',
      title: value.length > 60 ? value.slice(0, 40) : (t || value.slice(0, 40)),
      source: 'extension-selection',
    });
    notify('已保存到 Catch', r.count ? '选区已入收件箱' : '已存在相同内容', true);
  } catch (e) {
    notify('保存失败', String(e.message || e), false);
  }
}

// 右键菜单里的「暂存选区」：攒多段后到扩展面板合并（原右键行为）
async function stashSelectionFromPage(tab, text) {
  const value = await readSelection(tab, text);
  if (!value) {
    notify('没有暂存到选区', '请先在页面上选中文字', false);
    return;
  }
  const r = await stashSelection({ text: value, url: tab?.url || '', title: tab?.title || '' });
  notify(r.error ? '暂存失败' : '选区已暂存', r.error || (r.duplicate ? '这段文字已经暂存' : `目前共 ${r.count} 段，可在扩展面板里勾选合并`), !r.error);
}

// 找到已打开的 Catch 标签页（同源即可，忽略路径和 query），避免每次抓取都新开一个
async function findCatchTab(server) {
  let target;
  try { target = new URL(server); } catch { return null; }
  // localhost 与 127.0.0.1 视为同一台机器——用户可能一边配 localhost、一边开 127.0.0.1
  const isLocal = (h) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  const sameHost = (a, b) => a === b || (isLocal(a) && isLocal(b));
  const tabs = await chrome.tabs.query({});
  return tabs.find((t) => {
    if (!t.url) return false;
    try {
      const u = new URL(t.url);
      return u.protocol === target.protocol && sameHost(u.hostname, target.hostname) && u.port === target.port;
    } catch { return false; }
  }) || null;
}

// 聚焦已有标签页（同一窗口内切换；不同窗口则把窗口提到前台）
async function focusTab(tab) {
  try {
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId != null) await chrome.windows.update(tab.windowId, { focused: true });
  } catch { /* 窗口已关闭等情况忽略 */ }
}

// 等标签页加载完成；已 complete 则立即返回
function waitTabComplete(tabId, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const done = () => { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(onUpdated); resolve(); };
    const timer = setTimeout(() => { chrome.tabs.onUpdated.removeListener(onUpdated); reject(new Error('打开 Catch 超时')); }, timeoutMs);
    const onUpdated = (id, info) => { if (id === tabId && info.status === 'complete') done(); };
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId, (current) => { if (current?.status === 'complete') done(); });
  });
}

// 把片段交给页面：轮询等前端就绪后派发事件
async function deliverClips(tabId, clips) {
  const [r] = await chrome.scripting.executeScript({
    target: { tabId }, world: 'MAIN', args: [clips],
    func: async (selected) => {
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        if (window.__catchClipsReady?.()) { window.dispatchEvent(new CustomEvent('catch-selection-clips', { detail: selected })); return true; }
        await new Promise(r => setTimeout(r, 100));
      }
      return false;
    },
  });
  return !!r?.result;
}

// 打开 Catch：有已打开的标签页就复用并聚焦，否则新建
async function openCatch() {
  const { server } = await cfg();
  const existing = await findCatchTab(server);
  if (existing) { await focusTab(existing); return { ok: true, reused: true }; }
  const tab = await chrome.tabs.create({ url: server });
  await focusTab(tab);
  return { ok: true, reused: false };
}

// 打开 Catch 并定位到指定条目（抓取后"查看"跳转）
async function openCatchItem(itemId) {
  const { server } = await cfg();
  const url = `${server}/?item=${itemId}`;
  const existing = await findCatchTab(server);
  if (existing) {
    // 复用已开标签页：先更新 URL 再聚焦，触发 ?item= 跳转逻辑
    await chrome.tabs.update(existing.id, { url });
    await focusTab(existing);
    return { ok: true, reused: true };
  }
  const tab = await chrome.tabs.create({ url });
  await focusTab(tab);
  return { ok: true, reused: false };
}

// deliverClips 包装：注入可能因页面是错误页/无权限而 reject，统一吞掉返回 false
async function tryDeliver(tabId, clips) {
  try { return await deliverClips(tabId, clips); } catch { return false; }
}

async function openCatchWithClips(clips) {
  const { server } = await cfg();
  // 优先复用已打开的 Catch 标签页，不再每次新开一个
  const existing = await findCatchTab(server);
  if (existing) {
    await focusTab(existing);
    // 页面已就绪就直接投递
    if (await tryDeliver(existing.id, clips)) return;
    // 投递失败：多半是服务重启后留下的错误页/旧缓存，刷新这一页再投，而不是新开
    try { await chrome.tabs.reload(existing.id); } catch { /* 忽略 */ }
    await waitTabComplete(existing.id).catch(() => {});
    if (await tryDeliver(existing.id, clips)) return;
    throw new Error('Catch 页面未就绪，请刷新后重试');
  }
  const tab = await chrome.tabs.create({ url: server + '/?captureClips=1' });
  await waitTabComplete(tab.id);
  if (!(await tryDeliver(tab.id, clips))) throw new Error('Catch 页面未就绪，请刷新后重试');
}

async function saveImage(tab, srcUrl) {
  try {
    const r = await capture({ url: srcUrl, title: tab.title, source: 'extension-image' });
    notify('已保存图片链接', '已入收件箱', true);
  } catch (e) { notify('保存失败', String(e.message || e), false); }
}

async function saveLink(tab, linkUrl) {
  const value = String(linkUrl || '').trim();
  if (!value) { notify('没有存到链接', '请右键点击链接本身再保存', false); return; }
  try {
    const r = await capture({ url: value, title: tab?.title || value, source: 'extension-link' });
    notify('已保存到 Catch', r.count ? '链接已入收件箱' : '已存在相同内容', true);
  } catch (e) { notify('保存失败', String(e.message || e), false); }
}

// 右键菜单
function setupMenus() {
  chrome.contextMenus.removeAll(() => {
    // 建菜单时逐个查错：id 冲突/权限缺失时给出可读原因，而不是静默消失
    const add = (opts) => chrome.contextMenus.create(opts, () => {
      if (chrome.runtime.lastError) console.warn('[catch] 菜单创建失败', opts.id, chrome.runtime.lastError.message);
    });
    add({ id: 'catch-page', title: '保存页面到 Catch', contexts: ['page'] });
    add({ id: 'catch-sel', title: '保存选区到 Catch', contexts: ['selection'] });
    add({ id: 'catch-sel-stash', title: '暂存选区（稍后合并）', contexts: ['selection'] });
    add({ id: 'catch-img', title: '保存图片到 Catch', contexts: ['image'] });
    add({ id: 'catch-link', title: '保存链接到 Catch', contexts: ['link'] });
  });
}

chrome.runtime.onInstalled.addListener(setupMenus);
chrome.runtime.onStartup.addListener(() => { setupMenus(); void syncBadge(); });

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === 'catch-page') await savePage(tab);
    else if (info.menuItemId === 'catch-sel') await saveSelection(tab, info.selectionText);
    else if (info.menuItemId === 'catch-sel-stash') await stashSelectionFromPage(tab, info.selectionText);
    else if (info.menuItemId === 'catch-img') await saveImage(tab, info.srcUrl);
    else if (info.menuItemId === 'catch-link') await saveLink(tab, info.linkUrl);
  } catch (e) {
    notify('保存失败', String(e.message || e), false);
  }
});

// 快捷键
chrome.commands.onCommand.addListener(async (cmd) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  if (cmd === 'save-page') await savePage(tab);
  else if (cmd === 'save-selection') {
    const sel = await readSelection(tab, '');
    if (sel) await saveSelection(tab, sel);
    else await savePage(tab);
  }
});

// 供 popup 调用
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'xhsNote') {
    // 在页面主世界读小红书状态：拿到当前帖子全部原图（无需翻页，不混入信息流）
    chrome.scripting.executeScript({
      target: { tabId: sender.tab.id }, world: 'MAIN', args: [msg.noteId],
      func: (noteId) => {
        const un = (v) => (v && typeof v === 'object' && ('_value' in v || '__v_isRef' in v)) ? (v._value ?? v.value) : v;
        const map = un(un(window.__INITIAL_STATE__?.note)?.noteDetailMap) || {};
        const entry = un(map[noteId]) || Object.values(map).map(un).reverse().find(e => un(e?.note)?.imageList);
        const note = un(entry?.note);
        if (!note) return null;
        const list = un(note.imageList) || [];
        const images = list.map((im) => {
          im = un(im) || {};
          const info = (un(im.infoList) || []).map(un);
          return im.urlDefault || info.find(i => i?.imageScene === 'WB_DFT')?.url || im.url || im.urlPre || info[0]?.url || '';
        }).filter(Boolean).map(u => u.replace(/^\/\//, 'https://').replace(/^http:/, 'https:'));
        return { title: note.title || '', desc: note.desc || '', images };
      },
    }).then(([r] = []) => sendResponse(r?.result || null)).catch(() => sendResponse(null));
    return true;
  }
  if (msg.type === 'capture') {
    capture(msg.payload).then(sendResponse).catch((e) => sendResponse({ error: String(e.message || e) }));
    return true;
  }
  if (msg.type === 'stashSelection') {
    stashSelection(msg.clip).then(sendResponse);
    return true;
  }
  if (msg.type === 'openCatchWithClips') {
    openCatchWithClips(msg.clips || []).then(() => sendResponse({ ok: true })).catch((e) => sendResponse({ error: String(e.message || e) }));
    return true;
  }
  if (msg.type === 'openCatch') {
    openCatch().then(sendResponse).catch((e) => sendResponse({ error: String(e.message || e) }));
    return true;
  }
  if (msg.type === 'openCatchItem') {
    openCatchItem(msg.itemId).then(sendResponse).catch((e) => sendResponse({ error: String(e.message || e) }));
    return true;
  }
  if (msg.type === 'test') {
    cfg().then(async ({ server, token }) => {
      try {
        const r = await fetch(server + '/api/settings', { headers: { Authorization: 'Bearer ' + token } });
        sendResponse({ ok: r.ok, status: r.status });
      } catch (e) { sendResponse({ ok: false, error: String(e.message || e) }); }
    });
    return true;
  }
});
