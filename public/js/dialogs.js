import { $, $$, esc, icon, get, post, put, patch, api, toast, openDialog, closeDialog, copyText, confirmDialog } from './lib.js';
import { state, emit } from './state.js';
import { current } from './detail.js';

const field = (id, label, value, { type = 'text', hint = '', ph = '', pwd = false } = {}) => {
  const input = pwd
    ? `<div class="pwd-wrap"><input id="${id}" type="password" value="${esc(value)}" placeholder="${esc(ph)}" autocomplete="new-password"><button class="eye" type="button" data-eye="${id}" aria-label="显示/隐藏">${icon('eye', 'ico-sm')}</button></div>`
    : `<input id="${id}" type="${type}" value="${esc(value)}" placeholder="${esc(ph)}" autocomplete="off">`;
  return `<div class="field"><label for="${id}">${label}</label>${input}${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
};
const check = (id, label, on) => `<div class="field check"><input id="${id}" type="checkbox" ${on === '1' ? 'checked' : ''}><label for="${id}">${label}</label></div>`;

export async function openSettings() {
  const s = await get('/api/settings');
  state.settings = s;
  const secretHint = (k) => (s[k + '_set'] === '1' ? '已设置。留空或保持 **** 不会覆盖。' : '尚未设置。');
  openDialog({
    title: '设置', wide: true,
    body: `
    <div class="sec-card">
      <div class="sec-h">${icon('sparkles', 'ico-sm')}AI（OpenAI 兼容接口）</div>
      ${field('s_llm_base_url', 'Base URL', s.llm_base_url, { ph: 'https://api.deepseek.com' })}
      ${field('s_llm_model', '模型', s.llm_model, { ph: 'deepseek-chat' })}
      ${field('s_llm_api_key', 'API Key', s.llm_api_key, { pwd: true, hint: secretHint('llm_api_key') + ' 建议改用环境变量 CATCH_LLM_API_KEY，不写进数据库。' })}
      <div class="field"><label for="s_llm_custom_prompt">附加指令（可选）</label><textarea id="s_llm_custom_prompt" placeholder="例如：标签尽量用中文；把英文 prompt 保留原文">${esc(s.llm_custom_prompt)}</textarea></div>
      <div class="row-end"><button class="btn sm" type="button" id="testLlm">${icon('refresh-cw', 'ico-sm')}测试连接</button><span id="llmRes" class="status-line"></span></div>
    </div>

    <div class="sec-card">
      <div class="sec-h">${icon('scan-text', 'ico-sm')}图片文字识别（OCR）</div>
      ${field('s_ocr_chain', '识别链路', s.ocr_chain, { hint: '按顺序尝试，前一个失败自动用下一个。可选 paddle-hosted、paddle-selfhost、vision-llm。' })}
      ${field('s_paddle_token', 'PaddleOCR 托管 token', s.paddle_token, { pwd: true, hint: secretHint('paddle_token') + ' 图片会上传到百度 AI Studio，有每日免费额度。建议用环境变量 CATCH_PADDLE_TOKEN。' })}
      ${field('s_paddle_selfhost_url', '自建 PaddleOCR 地址', s.paddle_selfhost_url, { hint: '图片不出本机。用 paddlex --serve 启动。' })}
      <div class="row-end"><button class="btn sm" type="button" id="testOcr">${icon('refresh-cw', 'ico-sm')}检查配置</button><span id="ocrRes" class="status-line"></span></div>
    </div>

    <div class="sec-card">
      <div class="sec-h">${icon('wand-sparkles', 'ico-sm')}自动处理</div>
      ${check('s_auto_clean', '抓取后自动清洗冗余', s.auto_clean)}
      ${check('s_auto_classify', '抓取后自动 AI 整理（普通内容生成建议标签，评论区生成观点总结）', s.auto_classify)}
      ${check('s_auto_ocr', '图片自动识别文字', s.auto_ocr)}
    </div>

    <div class="sec-card">
      <div class="sec-h">${icon('book-open', 'ico-sm')}Obsidian</div>
      ${field('s_obsidian_vault', 'Vault 目录', s.obsidian_vault, { ph: 'D:\\notes\\vault', hint: '导出时直接写入此目录；留空则下载 zip。' })}
    </div>

    <div class="sec-card">
      <div class="sec-h">${icon('refresh-cw', 'ico-sm')}后台任务</div>
      <div class="sub-note">清洗 / 分类 / OCR 由后台队列执行。若 AI 或 OCR 调用失败（例如服务进程长时间运行后网络异常），任务会停在失败状态。</div>
      <div id="jobBox" class="job-box"><span class="hint">读取中…</span></div>
      <div class="row-end"><button class="btn sm" type="button" id="btnJobRefresh">${icon('refresh-cw', 'ico-sm')}刷新</button><button class="btn sm" type="button" id="btnJobRetry">${icon('undo-2', 'ico-sm')}重试失败任务</button></div>
    </div>

    <div class="sec-card">
      <div class="sec-h">${icon('book-open', 'ico-sm')}指北</div>
      <div class="sub-note">功能图解 + 快捷键 + 使用技巧</div>
      <div class="row-end"><button class="btn" type="button" id="btnGuide">${icon('book-open', 'ico-sm')}打开指北</button></div>
    </div>

    <div class="sec-card">
      <div class="sec-h">${icon('link', 'ico-sm')}抓取令牌</div>
      <div class="sub-note">用于浏览器扩展或脚本跨源调用，放在 Authorization: Bearer 后面</div>
      <div class="field"><div class="pwd-wrap"><input type="password" id="s_capture_token" value="${esc(s.capture_token)}" readonly><button class="eye" type="button" data-eye="s_capture_token" aria-label="显示/隐藏">${icon('eye', 'ico-sm')}</button></div></div>
      <div class="row-end"><button class="btn sm" type="button" id="cpTok">${icon('copy', 'ico-sm')}复制</button><button class="btn sm ghost" type="button" id="rstTok">${icon('refresh-cw', 'ico-sm')}重置</button></div>
    </div>`,
    foot: `<button class="btn" type="button" data-close>取消</button><button class="btn primary" type="button" id="saveSet">保存</button>`,
    onMount: (d) => {
      $$('[data-eye]', d).forEach((b) => { b.onclick = () => { const inp = $('#' + b.dataset.eye, d); const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; b.innerHTML = icon(show ? 'eye-off' : 'eye', 'ico-sm'); }; });
      const collect = () => Object.fromEntries(['llm_base_url', 'llm_model', 'llm_api_key', 'llm_custom_prompt', 'ocr_chain', 'paddle_token', 'paddle_selfhost_url', 'obsidian_vault']
        .map((k) => [k, $('#s_' + k, d).value])
        .concat(['auto_clean', 'auto_classify', 'auto_ocr'].map((k) => [k, $('#s_' + k, d).checked ? '1' : '0'])));
      const run = async (btnId, resId, fn) => {
        const b = $(btnId, d), r = $(resId, d);
        b.disabled = true; r.className = 'status-line'; r.textContent = '测试中…';
        try { await put('/api/settings', collect()); const out = await fn(); r.className = `status-line ${out.ok ? 'ok' : 'bad'}`; r.textContent = out.text; }
        catch (e) { r.className = 'status-line bad'; r.textContent = e.message; }
        finally { b.disabled = false; }
      };
      $('#testLlm', d).onclick = () => run('#testLlm', '#llmRes', async () => {
        const r = await post('/api/settings/test-llm');
        return r.ok ? { ok: true, text: `连接正常，耗时 ${r.latencyMs}ms` } : { ok: false, text: r.error || '连接失败' };
      });
      $('#testOcr', d).onclick = () => run('#testOcr', '#ocrRes', async () => {
        const r = await post('/api/settings/test-ocr');
        return { ok: r.results.some((x) => x.ok), text: r.results.map((x) => `${x.name}：${x.ok ? (x.note ? '已配置' : '正常') : x.error}`).join('；') };
      });
      $('#saveSet', d).onclick = async () => {
        try { await put('/api/settings', collect()); state.settings = await get('/api/settings'); toast('设置已保存'); closeDialog(); }
        catch (e) { toast(e.message, { error: true }); }
      };
      $('#cpTok', d).onclick = async () => toast((await copyText($('#s_capture_token', d).value)) ? '令牌已复制' : '复制失败', { error: false });
      $('#btnGuide', d).onclick = () => { closeDialog(); openGuide(); };
      // 后台任务状态：让"卡住/失败"可见且可一键重试
      const renderJobs = async () => {
        const box = $('#jobBox', d);
        try {
          const j = await get('/api/jobs');
          const cnt = Object.fromEntries((j.counts || []).map((r) => [r.state, r.c]));
          const failed = cnt.failed || 0;
          const pending = cnt.pending || 0;
          const running = cnt.running || 0;
          const failedJobs = (j.recent || []).filter((x) => x.state === 'failed');
          const why = failedJobs[0]?.last_error ? String(failedJobs[0].last_error).slice(0, 120) : '';
          const bad = /fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(why);
          box.innerHTML = `
            <div class="job-stats">
              <span class="job-pill${failed ? ' bad' : ' ok'}">失败 ${failed}</span>
              <span class="job-pill">待处理 ${pending}</span>
              <span class="job-pill">运行中 ${running}</span>
              <span class="job-pill ok">已完成 ${cnt.done || 0}</span>
            </div>
            ${failed ? `<div class="job-why">${icon('triangle-alert', 'ico-sm')}<span>${esc(why || '任务执行失败')}</span></div>` : ''}
            ${failed && bad ? `<div class="job-hint">${icon('info', 'ico-sm')}<span>错误是网络连接失败：AI 分类和 OCR 需要访问外网。若命令行能访问而这里不能，重启 Catch 服务即可恢复。</span></div>` : ''}`;
        } catch (e) { box.innerHTML = `<span class="hint">${esc(e.message)}</span>`; }
      };
      $('#btnJobRefresh', d).onclick = () => renderJobs();
      $('#btnJobRetry', d).onclick = async () => {
        try {
          const r = await post('/api/jobs/retry-failed');
          toast(r.count ? `已重新排队 ${r.count} 个任务` : '没有失败的任务');
          await renderJobs();
        } catch (e) { toast(e.message, { error: true }); }
      };
      void renderJobs();
      $('#rstTok', d).onclick = async () => {
        if (!(await confirmDialog('重置令牌', '旧令牌立即失效，使用它的扩展或脚本需要更新。', '重置', true))) return;
        const r = await post('/api/settings/reset-token');
        toast('令牌已重置'); openSettings(); void r;
      };
    },
  });
}

export function openGuide() {
  const STEPS = [
    { icon: 'clipboard', t: '抓取', chips: ['文本', '链接', '图片', '聊天记录'], note: '粘贴即存，先存了再说', kbd: 'Ctrl+V', viz: 'cap' },
    { icon: 'sparkles', t: '清洗', chips: ['去评论尾巴', '去社媒元数据', '去互动数字'], note: '规则去噪，原文永不丢、可一键还原', viz: 'clean' },
    { icon: 'wand-sparkles', t: '分类', chips: ['建议标签', '建议集合', '判断类型', '生成摘要'], note: 'AI 只出方案，不写任何数据', viz: 'cls' },
    { icon: 'check', t: '确认', chips: ['逐条微调', '一键应用', '整体撤销'], note: '你点头才落库，随时可回滚', viz: 'ok' },
  ];
  const VIZ = {
    cap: `<div class="gv gv-cap"><div class="gv-box"><div class="gv-line w1"></div><div class="gv-line w2"></div><div class="gv-line w3"></div></div><span class="gv-pill">Ctrl+V</span></div>`,
    clean: `<div class="gv gv-clean"><div class="gv-row noise"><s>评论 23 · 点赞 1.2k</s></div><div class="gv-row noise"><s>@用户 转发</s></div><div class="gv-row keep">正文保留</div></div>`,
    cls: `<div class="gv gv-cls"><span class="gv-tag t1">#提示词</span><span class="gv-tag t2">集合 · AI</span><span class="gv-tag t3">prompt</span></div>`,
    ok: `<div class="gv gv-ok"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M20 6 9 17l-5-5"/></svg></div>`,
  };
  const rail = STEPS.map((s, i) => `<button class="guide-dot" type="button" data-step="${i}"><span class="guide-dot-i">${icon(s.icon, 'ico-xs')}</span><span class="guide-dot-t">${s.t}</span></button>`).join('<span class="guide-line"><i></i></span>');
  openDialog({
    title: '指北', wide: true, cls: 'guide-dlg',
    body: `<div class="guide-wrap">
      <div class="guide-hero"><div class="guide-hero-a">${icon('sparkles', 'ico-md')}</div><div class="guide-hero-x"><b>先存了再说</b><span>AI 帮你清洗 · 分类 · 沉淀</span></div><button class="guide-play" type="button" data-play aria-label="暂停/播放">${icon('pause', 'ico-xs')}</button></div>
      <div class="guide-rail">${rail}</div>
      <div class="guide-stage" data-stage></div>
      <div class="guide-prog"><i></i></div>
      <div class="guide-kbd-row">
        <span class="guide-kbd-lab">快捷</span>
        <div class="guide-kbd-group"><kbd>j</kbd><kbd>k</kbd><span>切换</span></div>
        <div class="guide-kbd-group"><kbd>/</kbd><span>搜索</span></div>
        <div class="guide-kbd-group"><kbd>c</kbd><span>复制</span></div>
        <div class="guide-kbd-group"><kbd>s</kbd><span>收藏</span></div>
        <div class="guide-kbd-group"><kbd>Ctrl+V</kbd><span>粘贴</span></div>
      </div>
    </div>`,
    foot: `<button class="btn primary" type="button" data-close>开始使用</button>`,
    onMount: (d) => {
      const stage = $('[data-stage]', d);
      const dots = [...d.querySelectorAll('.guide-dot')];
      const prog = $('.guide-prog i', d);
      const playBtn = $('[data-play]', d);
      let cur = 0, timer = null, paused = false;
      const DUR = 3000;
      const draw = (i) => {
        cur = i;
        const s = STEPS[i];
        stage.innerHTML = `<div class="guide-stage-in">
          <div class="guide-stage-ico">${icon(s.icon, 'ico-xl')}</div>
          <div class="guide-stage-main">
            <div class="guide-stage-t">${s.t}<span class="guide-stage-step">${i + 1}/${STEPS.length}</span></div>
            <div class="guide-chips">${s.chips.map((c) => `<span class="guide-chip">${c}</span>`).join('')}</div>
            <div class="guide-stage-note">${s.note}${s.kbd ? ` <kbd>${s.kbd}</kbd>` : ''}</div>
          </div>
          <div class="guide-stage-viz">${VIZ[s.viz]}</div>
        </div>`;
        dots.forEach((b, k) => b.classList.toggle('on', k === i));
        prog.style.animation = 'none'; void prog.offsetWidth;
        if (!paused) prog.style.animation = `guideProg ${DUR}ms linear forwards`;
      };
      const tick = () => draw((cur + 1) % STEPS.length);
      const start = () => { clearInterval(timer); timer = setInterval(tick, DUR); };
      const pause = () => { paused = true; clearInterval(timer); prog.style.animationPlayState = 'paused'; playBtn.innerHTML = icon('play', 'ico-xs'); };
      const resume = () => { paused = false; playBtn.innerHTML = icon('pause', 'ico-xs'); draw(cur); start(); };
      dots.forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.step); draw(i); if (!paused) start(); }));
      playBtn.addEventListener('click', () => (paused ? resume() : pause()));
      d.querySelector('.guide-wrap').addEventListener('pointerenter', () => { clearInterval(timer); prog.style.animationPlayState = 'paused'; });
      d.querySelector('.guide-wrap').addEventListener('pointerleave', () => { if (!paused) { prog.style.animationPlayState = 'running'; start(); } });
      d._ft = () => clearInterval(timer);
      draw(0); start();
    },
  });
}

export function openIo() {
  openDialog({
    title: '导入 / 导出', wide: true,
    body: `
    <div class="sec-card">
      <div class="sec-h">${icon('download', 'ico-sm')}导出</div>
      <div class="io-btns">
        <a class="btn" href="/api/export/json">${icon('download')}完整备份（JSON）</a>
        <a class="btn" href="/api/export/prompts.md">${icon('download')}所有 prompt（Markdown）</a>
        <a class="btn" href="/api/export/obsidian?zip=1">${icon('download')}Obsidian 笔记（zip）</a>
      </div>
    </div>

    <div class="sec-card">
      <div class="sec-h">${icon('message-square', 'ico-sm')}从聊天记录导入</div>
      <div class="sub-note">支持 ChatGPT 导出的 conversations.json、Claude 导出的 JSON，或直接粘贴的对话文本。系统会挑出像 prompt 的用户消息，由你勾选后入库。</div>
      <div class="field"><span class="lbl">选择文件</span><label class="filepick"><input id="chatFile" type="file" accept=".json,.txt,.md" hidden><span class="btn sm">${icon('paperclip', 'ico-sm')}选择文件</span><span class="fp-name" id="chatFileName">未选择文件</span></label></div>
      <div class="field"><label for="chatText">或粘贴对话文本</label><textarea id="chatText" rows="5" placeholder="user: ……&#10;assistant: ……"></textarea></div>
      <div class="row-end"><button class="btn" type="button" id="chatParse">${icon('wand-sparkles', 'ico-sm')}解析</button></div>
      <div id="chatRes" style="margin-top:16px"></div>
    </div>

    <div class="sec-card">
      <div class="sec-h">${icon('book-open', 'ico-sm')}从 Obsidian vault 导入</div>
      ${field('obsDir', 'Vault 目录路径', state.settings.obsidian_vault || '', { ph: 'D:\\notes\\vault' })}
      <div class="row-end"><button class="btn" type="button" id="obsGo">${icon('upload', 'ico-sm')}导入</button><span id="obsRes" class="status-line"></span></div>
    </div>

    <div class="sec-card">
      <div class="sec-h">${icon('undo-2', 'ico-sm')}从备份恢复</div>
      <div class="field"><span class="lbl">选择 catch 导出的 JSON</span><label class="filepick"><input id="jsonFile" type="file" accept=".json" hidden><span class="btn sm">${icon('paperclip', 'ico-sm')}选择文件</span><span class="fp-name" id="jsonFileName">未选择文件</span></label></div>
      <div class="row-end"><button class="btn" type="button" id="jsonGo">${icon('upload', 'ico-sm')}恢复</button><span id="jsonRes" class="status-line"></span></div>
    </div>`,
    onMount: (d) => {
      const bindFile = (id, nameId) => { const f = $('#' + id, d); f.onchange = () => { $('#' + nameId, d).textContent = f.files[0]?.name || '未选择文件'; }; };
      bindFile('chatFile', 'chatFileName'); bindFile('jsonFile', 'jsonFileName');
      let cands = [];
      $('#chatParse', d).onclick = async () => {
        const file = $('#chatFile', d).files[0];
        let data = $('#chatText', d).value;
        if (file) data = await file.text();
        if (!data.trim()) return toast('请先选择文件或粘贴文本', { error: true });
        let payload = data;
        try { payload = JSON.parse(data); } catch { /* 纯文本 */ }
        try {
          const r = await post('/api/import/chat', { format: 'auto', data: payload });
          cands = r.candidates;
          $('#chatRes', d).innerHTML = cands.length
            ? `<p class="sub-note">${r.sessions} 段对话，挑出 ${cands.length} 条候选。勾选要入库的：</p>
               <div class="cand-list">${cands.map((c, i) => `<label><input type="checkbox" data-c="${i}" checked><span><span class="ct">${esc(c.title || '(无标题)')}</span><span class="cp">${esc(String(c.text).slice(0, 120))}</span></span></label>`).join('')}</div>
               <div class="row-end"><button class="btn primary" type="button" id="chatCommit">导入选中项</button></div>`
            : `<p>解析了 ${r.sessions} 段对话，没有挑出像 prompt 的用户消息。</p>`;
          const commit = $('#chatCommit', d);
          if (commit) commit.onclick = async () => {
            const picked = $$('[data-c]', d).filter((x) => x.checked).map((x) => cands[Number(x.dataset.c)]);
            const r2 = await post('/api/import/chat/commit', { candidates: picked });
            toast(`已导入 ${r2.created.length} 条到收件箱`); closeDialog(); emit('refresh'); emit('go', { type: 'inbox' });
          };
        } catch (e) { toast(e.message, { error: true }); }
      };
      $('#obsGo', d).onclick = async () => {
        const r = $('#obsRes', d);
        try { const out = await post('/api/import/obsidian', { dir: $('#obsDir', d).value.trim() }); if (out.error) throw new Error(out.error); r.className = 'status-line ok'; r.textContent = `已导入 ${out.imported} 条`; emit('refresh'); }
        catch (e) { r.className = 'status-line bad'; r.textContent = e.message; }
      };
      $('#jsonGo', d).onclick = async () => {
        const f = $('#jsonFile', d).files[0], r = $('#jsonRes', d);
        if (!f) return toast('请先选择文件', { error: true });
        try { const out = await post('/api/import/json', JSON.parse(await f.text())); r.className = 'status-line ok'; r.textContent = `已恢复 ${out.imported} 条`; emit('refresh'); }
        catch (e) { r.className = 'status-line bad'; r.textContent = e.message; }
      };
    },
  });
}

export function openPending() {
  const render = () => state.pendingTags.length
    ? `<ul class="rows">${state.pendingTags.map((t) => `<li><span class="grow">#${esc(t.name)}（${t.count} 条）</span><button class="btn sm" data-ok="${t.id}" type="button">通过</button><button class="btn sm danger" data-no="${t.id}" type="button">删除</button></li>`).join('')}</ul>`
    : '<p>没有待审标签。</p>';
  openDialog({
    title: '待审标签', body: `<div id="pendBox">${render()}</div>`,
    onMount: (d) => {
      d.onclick = async (e) => {
        const ok = e.target.closest('[data-ok]'), no = e.target.closest('[data-no]');
        if (!ok && !no) return;
        if (ok) await post(`/api/tags/${ok.dataset.ok}/approve`);
        else if (await confirmDialog('删除标签', '会同时从所有条目上移除这个标签。', '删除', true)) await post(`/api/tags/${no.dataset.no}/reject`);
        else return;
        emit('refresh'); closeDialog();
      };
    },
  });
}

export function openNewCollection() {
  openDialog({
    title: '新建集合', compact: true,
    body: `<div class="field"><label for="ncName">集合名称</label><input id="ncName" type="text" placeholder="如：写作提示词" autocomplete="off"></div>`,
    foot: `<button class="btn" type="button" data-close>取消</button><button class="btn primary" type="button" id="ncOk">创建</button>`,
    onMount: (d) => {
      const input = $('#ncName', d);
      const ok = async () => {
        const name = input.value.trim();
        if (!name) return;
        const r = await post('/api/collections', { name });
        toast(`已创建集合「${name}」`);
        closeDialog(); emit('refresh');
        // 在集合总览里建的 → refresh 会重渲染网格；否则跳进新集合
        if (state.view.type !== 'collections') emit('go', { type: 'collection', id: r.id, name });
      };
      $('#ncOk', d).onclick = ok;
      input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) ok(); };
      input.focus();
    },
  });
}

export function openKind() {
  const it = current();
  if (!it) return;
  openDialog({
    title: '改类型', compact: true,
    body: `<div class="field"><label for="kSel">类型</label><select id="kSel">${['prompt', 'skill', 'snippet', 'note', 'resource', 'unknown'].map((k) => `<option value="${k}" ${k === it.kind ? 'selected' : ''}>${{ prompt: 'prompt', skill: 'skill', snippet: '片段', note: '笔记', resource: '推荐资源', unknown: '未分类' }[k]}</option>`).join('')}</select></div>`,
    foot: `<button class="btn" type="button" data-close>取消</button><button class="btn primary" type="button" id="kOk">保存</button>`,
    onMount: (d) => { $('#kOk', d).onclick = async () => { await patch(`/api/items/${it.id}`, { kind: $('#kSel', d).value }); closeDialog(); emit('refresh'); emit('select', it.id); }; },
  });
}

export async function openCollection() {
  const it = current();
  if (!it) return;
  const cols = await get('/api/collections');
  openDialog({
    title: '加入集合', compact: true,
    body: `<div class="field"><label for="cSel">已有集合</label><select id="cSel"><option value="">— 选择 —</option>${cols.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="cNew">或新建集合</label><input id="cNew" type="text" placeholder="集合名称"></div>`,
    foot: `<button class="btn" type="button" data-close>取消</button><button class="btn primary" type="button" id="cOk">加入</button>`,
    onMount: (d) => {
      $('#cOk', d).onclick = async () => {
        let id = Number($('#cSel', d).value);
        const name = $('#cNew', d).value.trim();
        if (name) { const r = await post('/api/collections', { name }); id = Number(r.id); }
        if (!id) return toast('请选择或新建一个集合', { error: true });
        await post(`/api/collections/${id}/items`, { item_id: it.id, add: true });
        toast('已加入集合'); closeDialog(); emit('refresh'); emit('select', it.id);
      };
    },
  });
}
