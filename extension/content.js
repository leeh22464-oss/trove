// Catch 页面浮球：右下角小圆钮，可拖拽，抓当前页正文+图片（含登录态）
(() => {
  if (window.top !== window) return; // 只在顶层框架注入，iframe 不挂（防重影）
  if (document.getElementById('__catch-fab')) return;

  const HOST = location.hostname;
  if (['127.0.0.1', 'localhost'].includes(HOST)) return; // Catch 自身页不挂浮球

  // 扩展更新/重载后，旧页面里的 content script 上下文会失效；统一包装成可读提示
  const sendRuntime = (msg) => chrome.runtime.sendMessage(msg).catch((e) => {
    if (/invalidated|receiving end does not exist|context invalidated/i.test(String(e?.message || e))) {
      return { error: '扩展上下文已失效，请刷新本页后重试' };
    }
    throw e;
  });

  const fab = document.createElement('button');
  fab.id = '__catch-fab';
  fab.title = '保存到 Catch（可拖拽）';
  fab.setAttribute('aria-label', '保存到 Catch');
  fab.innerHTML = `<svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#161615"/><path d="M21.7 11.2A7.4 7.4 0 1 0 21.7 20.8" fill="none" stroke="#fafafa" stroke-width="2.8" stroke-linecap="round"/><circle cx="22.6" cy="16" r="2.3" fill="#90e203"/></svg>`;
  document.documentElement.appendChild(fab);

  // ---- 拖拽（PointerEvent，移动 <5px 视为点击）----
  let drag = null, moved = false;
  fab.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, r: fab.getBoundingClientRect() };
    moved = false;
    fab.setPointerCapture(e.pointerId);
  });
  fab.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) moved = true;
    if (!moved) return;
    const left = Math.min(Math.max(drag.r.left + dx, 4), innerWidth - 44);
    const top = Math.min(Math.max(drag.r.top + dy, 4), innerHeight - 44);
    fab.style.left = left + 'px'; fab.style.top = top + 'px';
    fab.style.right = 'auto'; fab.style.bottom = 'auto';
  });
  fab.addEventListener('pointerup', () => { drag = null; });

  // ---- 选区暂存条：出现在选区附近，可拖拽，不挡继续选择 ----
  let stashBar = null, stashText = '', stashDrag = null;
  const removeStashBar = () => { stashBar?.remove(); stashBar = null; stashText = ''; };
  const positionStashBar = (rect) => {
    if (!stashBar) return;
    const w = 224, h = 44;
    const left = Math.min(Math.max(rect.left + (rect.width - w) / 2, 8), innerWidth - w - 8);
    let top = rect.top - h - 10;
    if (top < 8) top = Math.min(rect.bottom + 10, innerHeight - h - 8);
    stashBar.style.left = left + 'px';
    stashBar.style.top = top + 'px';
  };
  const updateStashBar = async () => {
    const sel = window.getSelection();
    const text = (sel?.toString() || '').trim();
    if (!text || !sel.rangeCount) { if (stashBar && !stashBar.classList.contains('dragging')) removeStashBar(); return; }
    stashText = text;
    const preview = text.slice(0, 34) + (text.length > 34 ? '…' : '');
    if (!stashBar) {
      stashBar = document.createElement('div');
      stashBar.id = '__catch-stashbar';
      stashBar.innerHTML = `<button type="button" class="__catch-stash-add">暂存</button><span class="__catch-stash-preview"></span><button type="button" class="__catch-stash-close" aria-label="关闭暂存条">×</button>`;
      document.documentElement.appendChild(stashBar);
      stashBar.querySelector('.__catch-stash-add').onclick = async (e) => {
        e.preventDefault(); e.stopPropagation();
        const r = await sendRuntime({ type: 'stashSelection', clip: { text: stashText, url: location.href, title: document.title } });
        toast(r?.error ? '暂存失败：' + r.error : r?.duplicate ? '这段文字已经暂存' : `已暂存，共 ${r.count} 段`);
        removeStashBar();
      };
      stashBar.querySelector('.__catch-stash-close').onclick = (e) => { e.preventDefault(); e.stopPropagation(); removeStashBar(); };
      stashBar.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        stashBar.classList.add('dragging');
        stashDrag = { x: e.clientX, y: e.clientY, r: stashBar.getBoundingClientRect() };
        stashBar.setPointerCapture(e.pointerId);
      });
      stashBar.addEventListener('pointermove', (e) => {
        if (!stashDrag) return;
        stashBar.style.left = Math.min(Math.max(stashDrag.r.left + e.clientX - stashDrag.x, 8), innerWidth - stashBar.offsetWidth - 8) + 'px';
        stashBar.style.top = Math.min(Math.max(stashDrag.r.top + e.clientY - stashDrag.y, 8), innerHeight - stashBar.offsetHeight - 8) + 'px';
      });
      stashBar.addEventListener('pointerup', () => { stashDrag = null; stashBar.classList.remove('dragging'); });
      stashBar.addEventListener('mousedown', e => e.preventDefault()); // 不让点击按钮清空网页选区
    }
    stashBar.querySelector('.__catch-stash-preview').textContent = preview;
    positionStashBar(sel.getRangeAt(0).getBoundingClientRect());
  };
  document.addEventListener('selectionchange', () => requestAnimationFrame(updateStashBar));

  // ---- 菜单 ----
  let menu = null, lastSel = '';
  const closeMenu = () => { menu?.remove(); menu = null; };
  document.addEventListener('click', (e) => { if (menu && !menu.contains(e.target) && e.target !== fab) closeMenu(); }, true);
  // 记录最近一次有效选区：点浮球/菜单会让浏览器清空选区，事后再读就空了
  document.addEventListener('selectionchange', () => {
    const t = (window.getSelection()?.toString() || '').trim();
    if (t) lastSel = t;
  });
  fab.addEventListener('pointerdown', () => {
    const t = (window.getSelection()?.toString() || '').trim();
    if (t) lastSel = t;
  }, true);

  function openMenu() {
    closeMenu();
    menu = document.createElement('div');
    menu.id = '__catch-menu';
    const r = fab.getBoundingClientRect();
    menu.style.left = Math.min(r.left, innerWidth - 190) + 'px';
    menu.style.top = Math.max(r.top - 140, 8) + 'px'; // 初始占位，渲染后按实际高度修正
    const sel = (window.getSelection()?.toString() || lastSel || '').trim();
    menu.innerHTML = `
      <button data-a="page">存当前页（正文+图）</button>
      <button data-a="comments">抓当前评论</button>
      <button data-a="comments-scroll">滚动加载后抓评论</button>
      ${sel ? `<button data-a="sel">存选中 ${sel.length > 10 ? sel.slice(0, 10) + '…' : sel}</button>` : ''}
      <button data-a="open">打开 Catch</button>`;
    document.documentElement.appendChild(menu);
    // 按菜单实际高度定位：贴浮球上方，不预留空白
    requestAnimationFrame(() => {
      const mh = menu.getBoundingClientRect().height;
      menu.style.top = Math.max(r.top - mh - 8, 8) + 'px';
    });
    menu.onclick = async (e) => {
      const a = e.target.dataset?.a;
      if (!a) return;
      closeMenu();
      if (a === 'open') {
        // 交给后台复用已打开的 Catch 标签页，避免开出一堆重复窗口
        const r = await sendRuntime({ type: 'openCatch' }).catch(() => null);
        if (r?.error) toast('打开失败：' + r.error);
        return;
      }
      if (a === 'comments') { await saveComments(false); return; }
      if (a === 'comments-scroll') { await saveComments(true); return; }
      if (a === 'sel') {
        const text = sel;
        if (!text) { toast('没有可保存的选区'); return; }
        const r = await sendRuntime({ type: 'stashSelection', clip: { text, url: location.href, title: document.title } });
        toast(r?.error ? '暂存失败：' + r.error : r?.duplicate ? '这段文字已经暂存' : `已暂存，共 ${r.count} 段`);
        lastSel = '';
        return;
      }
      toast('抓取中…');
      try {
        const payload = await buildPayload(a);
        toast(`抓取中…（${payload.images.length} 张图）`);
        const r = await sendRuntime({ type: 'capture', payload });
        toast(r?.error ? '保存失败：' + r.error : (r?.count ? '已保存到 Catch' : '已存在相同内容'));
      } catch (e) {
        console.error('[Catch] 存当前页出错:', e);
        toast('抓取出错：' + String(e?.message || e).slice(0, 80));
      }
    };
  }

  // ---- 页面内容提取（浏览器渲染后的 DOM，含登录态内容）----
  const MAX_IMGS = 50;
  const isXhs = /(^|\.)xiaohongshu\.com$/.test(HOST);
  const xhsNoteId = () => (location.pathname.match(/\/(?:explore|discovery\/item|user\/profile\/[^/]+)\/([0-9a-f]{24})/) || [])[1] || '';

  // 自动滚动评论区触发懒加载：滚动容器到底部 + 点开"展开回复"，直到没有新评论或达到上限
  async function autoScrollComments() {
    const root = scope();
    const pickScroller = () => {
      const containers = [
        // 小红书评论弹层的滚动容器是 .note-scroller
        ...root.querySelectorAll('.note-scroller, .comment-list, .comments-container, .comment-container, [class*="comment-list"], [class*="comments-list"], .list_box, .comment_list'),
      ].filter((el) => el.scrollHeight > el.clientHeight + 50);
      return containers[0] || null;
    };
    // 点开"展开 N 条回复"，加载楼中楼
    // 小红书等普通 DOM 用选择器；B 站需定点穿透 shadow 点 #view-more「共 N 条回复」
    const clickShowMore = () => {
      let clicked = 0;
      for (const el of root.querySelectorAll('.show-more, [class*="show-more"], .expand-reply, .view-more-btn')) {
        if (el.offsetWidth > 0 && clicked < 30) { try { el.click(); clicked++; } catch {} }
      }
      // B 站：定点从 bili-comments 容器穿透 shadow 找 #view-more（只在用户选滚动加载时执行，性能可接受）
      let budget = 3000;
      const deepClick = (node) => {
        if (!node || budget-- <= 0 || clicked >= 30) return;
        // 楼中楼"共 N 条回复"按钮在 bili-comment-replies-renderer shadow 的 #view-more
        if (node.id === 'view-more' || /view-more/.test((node.className || '') + (node.id || ''))) {
          if (node.offsetWidth > 0 || node.tagName?.toLowerCase().includes('button')) {
            try { node.click(); clicked++; } catch {}
            return;
          }
        }
        if (node.shadowRoot) for (const ch of [...(node.shadowRoot.children || [])]) deepClick(ch);
        for (const ch of [...(node.children || [])]) deepClick(ch);
      };
      for (const bc of root.querySelectorAll ? root.querySelectorAll('bili-comments') : []) deepClick(bc);
      return clicked;
    };
    const count = () => (globalThis.CatchCommentExtractor?.extractComments(root) || []).length;
    let last = count();
    let stableRounds = 0;
    const MAX_ROUNDS = 14;
    const deadline = Date.now() + 12000; // 总超时 12s，避免在复杂页面卡死
    for (let round = 0; round < MAX_ROUNDS && stableRounds < 2; round++) {
      if (Date.now() > deadline) break;
      try { clickShowMore(); } catch {}
      const scroller = pickScroller();
      if (scroller) {
        scroller.scrollTop = scroller.scrollHeight;
      } else {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      }
      await new Promise((res) => setTimeout(res, 900));
      let now = last;
      try { now = count(); } catch {}
      if (now > last) { last = now; stableRounds = 0; }
      else stableRounds++;
      if (last >= 100) break; // 已到抓取上限
    }
    return last;
  }

  async function saveComments(withScroll) {
    try {
    const extractor = globalThis.CatchCommentExtractor;
    const scopeEl = scope();
    let comments = extractor?.extractComments(scopeEl) || [];
    console.log('[Catch] 首次识别评论数:', comments.length, 'scope:', scopeEl === document ? 'document' : 'modal', 'withScroll:', withScroll);
    // 只有用户明确选"滚动加载后抓"才自动滚动（避免默认路径在复杂页面卡死）
    if (withScroll) {
      toast(`已加载 ${comments.length} 条，正在滚动加载更多评论…`);
      await autoScrollComments();
      comments = extractor?.extractComments(scope()) || [];
      console.log('[Catch] 滚动后评论数:', comments.length);
    }
    const useful = extractor?.filterUsefulComments(comments) || [];
    console.log('[Catch] 过滤后有用评论数:', useful.length, '样本:', useful.slice(0, 2));
    if (!comments.length) {
      toast('没有识别到已加载评论，请先展开或滚动评论区后重试');
      return;
    }
    if (!useful.length) {
      toast(`已读取 ${comments.length} 条评论，但没有发现实质内容`);
      return;
    }
    const payload = {
      text: useful.map((text, i) => `[${i + 1}] ${text}`).join('\n\n'),
      raw_text: useful.map((text, i) => `[${i + 1}] ${text}`).join('\n\n'),
      url: location.href,
      title: `评论区 · ${document.title}`,
      source: 'extension-comments',
      source_type: 'comments',
    };
    toast(`正在保存 ${useful.length} 条有用评论（共读取 ${comments.length} 条）…`);
    const r = await sendRuntime({ type: 'capture', payload });
    console.log('[Catch] capture 响应:', r);
    // 取 item id：新建的在 r.items[0].id，重复的在 r.duplicate.exact[0].id
    const itemId = r?.items?.[0]?.id || r?.duplicate?.exact?.[0]?.id || null;
    const openIt = () => { if (itemId) sendRuntime({ type: 'openCatchItem', itemId }); };
    if (r?.error) toast('保存失败：' + r.error);
    else if (r?.count) {
      toastWithAction(`已保存 ${useful.length} 条评论，AI 总结生成中`, '查看', openIt);
    }
    else if (r?.duplicate?.exact?.length) {
      toastWithAction('这条评论已经抓过了', '查看', openIt);
    }
    else toast('相同评论内容已存在');
    } catch (e) {
      console.error('[Catch] 评论抓取出错:', e);
      toast('抓取出错：' + String(e?.message || e).slice(0, 80));
    }
  }

  async function buildPayload(mode) {
    const url = location.href, title = document.title;
    const sel = (window.getSelection()?.toString() || lastSel || '').trim();
    if (isXhs) {
      // 小红书：读页面状态里当前帖子的完整图片列表（不用翻页，也不会混入背后信息流）
      // 加 3s 超时：background executeScript 偶尔不返回会导致 await 永久卡死
      const note = await Promise.race([
        sendRuntime({ type: 'xhsNote', noteId: xhsNoteId() }).catch(() => null),
        new Promise((res) => setTimeout(() => res(null), 3000)),
      ]);
      const root = scope();
      const nTitle = note?.title || root.querySelector('#detail-title')?.innerText || title;
      const nDesc = note?.desc || root.querySelector('#detail-desc')?.innerText || '';
      const images = note?.images?.length ? note.images.slice(0, MAX_IMGS) : collectImgs(root);
      return { text: mode === 'sel' && sel ? sel : [nTitle, nDesc].filter(Boolean).join('\n\n'), url, title: nTitle, source: 'extension-xhs', images };
    }
    const root = scope();
    if (mode === 'sel') return { text: sel, url, title, source: 'extension-selection', images: collectImgs(root) };
    return { text: extractText(root), url, title, source: 'extension-page', images: collectImgs(root) };
  }

  // 有弹窗（帖子详情浮层）时只在弹窗内取内容，避免抓到背后列表页
  function scope() {
    const modal = [...document.querySelectorAll('#noteContainer, .note-container, .note-detail-mask, [role="dialog"], [aria-modal="true"]')]
      .find(el => el.offsetWidth > 300 && el.offsetHeight > 300);
    return modal || document;
  }

  function extractText(root) {
    const base = root === document ? document.body : root;
    const cand = base.querySelector('article, main, [role="main"], #content, .content, .note-content, .desc');
    const t = (cand || base).innerText || '';
    return t.replace(/\n{3,}/g, '\n\n').trim().slice(0, 30000);
  }

  function collectImgs(root) {
    const urls = new Set();
    const add = (u) => { if (u && /^https?:/i.test(u)) urls.add(u); };
    if (root === document) document.querySelectorAll('meta[property^="og:image"], meta[name="twitter:image"]').forEach(m => add(m.content));
    // swiper 循环模式会复制首尾 slide，跳过 duplicate
    root.querySelectorAll('img').forEach((im) => {
      if (im.closest('.swiper-slide-duplicate')) return;
      const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
      if (w >= 200 && h >= 200) add(im.currentSrc || im.src);
    });
    root.querySelectorAll('[style*="background-image"]').forEach((el) => {
      if (el.closest('.swiper-slide-duplicate')) return;
      const m = (el.style.backgroundImage || '').match(/url\("?(https?:[^")]+)/);
      if (m && el.offsetWidth >= 200 && el.offsetHeight >= 200) add(m[1]);
    });
    return [...urls].slice(0, MAX_IMGS);
  }

  function toast(msg) {
    let t = document.getElementById('__catch-toast');
    if (!t) { t = document.createElement('div'); t.id = '__catch-toast'; document.documentElement.appendChild(t); }
    t.innerHTML = '';
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._tm);
    t._tm = setTimeout(() => t.classList.remove('on'), 2600);
  }

  // 带「查看」按钮的提示：抓取成功后给用户一个直接跳到 Catch 看结果的入口
  function toastWithAction(msg, actionLabel, onAction, ms = 6000) {
    let t = document.getElementById('__catch-toast');
    if (!t) { t = document.createElement('div'); t.id = '__catch-toast'; document.documentElement.appendChild(t); }
    t.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = msg + ' ';
    t.appendChild(span);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = actionLabel;
    btn.style.cssText = 'margin-left:8px;padding:2px 10px;border:none;border-radius:6px;background:#fff;color:#111;font-weight:600;cursor:pointer;font-size:inherit';
    btn.onclick = (e) => { e.stopPropagation(); t.classList.remove('on'); onAction(); };
    t.appendChild(btn);
    t.classList.add('on');
    clearTimeout(t._tm);
    t._tm = setTimeout(() => t.classList.remove('on'), ms);
  }

  fab.onclick = (e) => { e.stopPropagation(); if (moved) { moved = false; return; } menu ? closeMenu() : openMenu(); };

  // background 右键菜单/快捷键也要正文+图（而不只是链接）
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'getContent') { buildPayload('page').then(sendResponse); return true; }
  });
})();
