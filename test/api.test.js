import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/server.js';
import { openDb, Store } from '../src/db.js';
import { assertPublicUrl } from '../src/security.js';

async function makeApp(opts = {}) {
  const db = openDb(':memory:');
  const store = new Store(db);
  const app = await buildApp({ db, store, serveStatic: false, ...opts });
  const token = store.settings.ensureCaptureToken();
  return { app, store, db, token };
}

test('capture：无 token 同源允许，外部带 token 允许，坏 Origin 403', async () => {
  const { app, token } = await makeApp();
  // 无 Origin（本机）
  let r = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '测试内容一二三四五' } });
  assert.equal(r.statusCode, 200);

  // 带 Origin 本机
  r = await app.inject({ method: 'POST', url: '/api/capture', headers: { origin: 'http://localhost:5173', host: 'localhost:5173' }, payload: { text: '不同内容六七八九十' } });
  assert.equal(r.statusCode, 200);

  // 扩展 Origin 无 token → 允许（白名单）
  r = await app.inject({ method: 'POST', url: '/api/capture', headers: { origin: 'chrome-extension://abc' }, payload: { text: '扩展内容测试一二三四' } });
  assert.equal(r.statusCode, 200);

  // 坏 Origin 无 token → 403
  r = await app.inject({ method: 'POST', url: '/api/capture', headers: { origin: 'https://evil.com' }, payload: { text: '恶意内容测试一二三' } });
  assert.equal(r.statusCode, 403);

  // 坏 Origin 但带正确 token → 允许
  r = await app.inject({ method: 'POST', url: '/api/capture', headers: { origin: 'https://evil.com', authorization: `Bearer ${token}` }, payload: { text: '合法token内容测试' } });
  assert.equal(r.statusCode, 200);

  // 错误 token → 403
  r = await app.inject({ method: 'POST', url: '/api/capture', headers: { origin: 'https://evil.com', authorization: 'Bearer wrong' }, payload: { text: '错token' } });
  assert.equal(r.statusCode, 403);
  await app.close();
});

test('capture：精确去重返回 duplicate', async () => {
  const { app } = await makeApp();
  const text = '这是一段用于测试重复的文本内容，比较长';
  await app.inject({ method: 'POST', url: '/api/capture', payload: { text } });
  const r2 = await app.inject({ method: 'POST', url: '/api/capture', payload: { text } });
  const body = r2.json();
  assert.ok(body.duplicate.exact.length >= 1);
  assert.equal(body.items.length, 0);
  await app.close();
});

test('capture：相同 URL 规范化去重', async () => {
  const { app } = await makeApp();
  await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '带链接的内容一', url: 'https://x.com/a?utm_source=t' } });
  const r = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '不同内容但同链接', url: 'https://x.com/a' } });
  assert.ok(r.json().duplicate.exact.length >= 1);
  await app.close();
});

test('capture：评论区可与同一页面正文分开入库', async () => {
  const { app } = await makeApp();
  const url = 'https://example.com/post/1';
  await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '这是页面正文内容', url, title: '帖子标题', source: 'extension-page' } });

  const r = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '评论区（1 条）\n\n[1] 这条评论有参考价值', url, title: '评论区 · 帖子标题',
    source: 'extension-comments', source_type: 'comments',
  } });

  assert.equal(r.statusCode, 200);
  assert.equal(r.json().count, 1);
  assert.equal(r.json().items[0].source_type, 'comments');
  assert.equal(r.json().items[0].title, '评论区 · 帖子标题');

  const another = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '评论区（1 条）\n\n[1] 这是另一条有价值的评论', url, title: '评论区 · 帖子标题',
    source: 'extension-comments', source_type: 'comments',
  } });
  assert.equal(another.json().count, 1);

  const repeated = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '评论区（1 条）\n\n[1] 这是另一条有价值的评论', url, title: '评论区 · 帖子标题',
    source: 'extension-comments', source_type: 'comments',
  } });
  assert.equal(repeated.json().count, 0);
  assert.ok(repeated.json().duplicate.exact.some(item => item.via === 'hash'));
  await app.close();
});

test('capture：评论文字与已存正文完全相同仍单独入库', async () => {
  const { app } = await makeApp();
  const url = 'https://example.com/post/same-text';
  const text = '正文和评论出现同一句话，仍然要分开保存。';
  await app.inject({ method: 'POST', url: '/api/capture', payload: { text, url, title: '帖子正文', source: 'extension-page' } });

  const comment = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text, url, title: '评论区 · 帖子正文', source: 'extension-comments', source_type: 'comments',
  } });

  assert.equal(comment.json().count, 1);
  assert.equal(comment.json().items[0].source_type, 'comments');
  const repeated = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text, url, title: '评论区 · 帖子正文', source: 'extension-comments', source_type: 'comments',
  } });
  assert.equal(repeated.json().count, 0);
  assert.ok(repeated.json().duplicate.exact.length > 0);
  await app.close();
});

test('capture：评论正文和原文都只保存清洗后的有效内容', async () => {
  const { app } = await makeApp();
  const r = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '[1] 求链接？\n\n[2] 这个工具确实省了很多时间。',
    raw_text: '[1] 小安：哈哈哈\n\n[2] 阿青：求链接？\n\n[3] 只看表情 👍👍\n\n[4] 这个工具确实省了很多时间。',
    url: 'https://example.com/post/comments-clean', title: '评论区 · 帖子',
    source: 'extension-comments', source_type: 'comments',
  } });

  const item = r.json().items[0];
  assert.equal(r.json().count, 1);
  assert.match(item.content, /求链接/);
  assert.doesNotMatch(item.content, /哈哈哈|👍/);
  assert.equal(item.raw, item.content);
  assert.doesNotMatch(item.raw, /小安|阿青|哈哈哈|👍/);
  await app.close();
});

test('capture：评论使用专属清洗并只排队评论总结', async () => {
  const { app, db } = await makeApp();
  const r = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '评论区（2 条）\n\n[1] 这个方法能减少重复劳动。\n\n[2] 免费版的额度是否够用？',
    raw_text: '[1] 用户甲：这个方法能减少重复劳动。 11-23 上海 点赞 12\n\n[2] 用户乙：免费版的额度是否够用？',
    url: 'https://www.bilibili.com/video/BV1test', title: '评论区 · 示例视频',
    source: 'extension-comments', source_type: 'comments',
  } });

  const item = r.json().items[0];
  assert.equal(r.json().count, 1);
  assert.match(item.content, /减少重复劳动/);
  assert.match(item.content, /免费版的额度/);
  assert.doesNotMatch(item.content, /^评论区/u);
  assert.equal(item.raw, item.content);
  assert.deepEqual(db.prepare('SELECT type FROM jobs WHERE item_id=? ORDER BY id').all(item.id).map((job) => job.type), ['summarize-comments']);
  assert.equal(item.processing, 'summarize-comments');
  await app.close();
});

test('capture：关闭自动 AI 整理后评论只保存不请求总结', async () => {
  const { app, store, db } = await makeApp();
  store.settings.set('auto_clean', '1');
  store.settings.set('auto_classify', '0');
  const response = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '[1] 这条评论仍应保存，但不应自动调用 AI。',
    source: 'extension-comments', source_type: 'comments',
  } });
  const item = response.json().items[0];

  assert.equal(response.json().count, 1);
  assert.equal(item.processing, '');
  assert.equal(db.prepare('SELECT COUNT(*) count FROM jobs WHERE item_id=?').get(item.id).count, 0);
  await app.close();
});

test('评论总结：结构化观点写入正文并保留清洗后评论原文', async () => {
  let summaryInput = '';
  const fakeLlm = {
    available: () => true,
    async summarizeComments(input) {
      summaryInput = input;
      return { parsed: {
        overview: '评论集中讨论效率提升与免费额度。',
        consensus: ['自动化确实能减少重复劳动。'],
        disagreements: ['免费额度是否足够尚无一致结论。'],
        insights: ['先用免费版验证高频工作流，再决定是否升级。'],
        questions: ['免费版每天可处理多少次？'],
      }, truncated: false };
    },
    async extract() { throw new Error('评论不应调用通用抽取'); },
  };
  const { app, db } = await makeApp({ llm: fakeLlm });
  const captured = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '[1] 自动化后少做了很多重复操作。\n\n[2] 免费版每天到底能用多少次？',
    url: 'https://www.bilibili.com/video/BV1summary', title: '评论区 · 效率工具',
    source: 'extension-comments', source_type: 'comments',
  } });
  const original = captured.json().items[0];

  await app.runner.runPending();
  const item = (await app.inject({ method: 'GET', url: `/api/items/${original.id}` })).json();

  assert.equal(summaryInput, original.raw);
  assert.equal(item.raw, original.raw);
  assert.equal(item.summary, '评论集中讨论效率提升与免费额度。');
  assert.match(item.content, /## 核心共识[\s\S]*减少重复劳动/u);
  assert.match(item.content, /## 主要分歧[\s\S]*免费额度/u);
  assert.match(item.content, /## 经验与建议[\s\S]*验证高频工作流/u);
  assert.match(item.content, /## 待核实问题[\s\S]*每天可处理多少次/u);
  assert.equal(item.source_type, 'comments');
  assert.equal(item.source_url, 'https://www.bilibili.com/video/BV1summary');
  assert.equal(item.processing, '');
  assert.equal(db.prepare('SELECT state FROM jobs WHERE item_id=?').get(item.id).state, 'done');
  await app.close();
});

test('评论总结：未配置 AI 时保留评论且任务正常结束', async () => {
  const fakeLlm = {
    available: () => false,
    async summarizeComments() { throw new Error('未配置时不应调用 AI'); },
    async extract() { throw new Error('评论不应调用通用抽取'); },
  };
  const { app, db } = await makeApp({ llm: fakeLlm });
  const captured = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '[1] 这个观点需要保留，稍后再总结。',
    source: 'extension-comments', source_type: 'comments',
  } });
  const before = captured.json().items[0];

  await app.runner.runPending();
  const after = (await app.inject({ method: 'GET', url: `/api/items/${before.id}` })).json();

  assert.equal(after.content, before.content);
  assert.equal(after.raw, before.raw);
  assert.equal(after.summary, '');
  assert.equal(after.processing, '');
  const job = db.prepare('SELECT type,state FROM jobs WHERE item_id=?').get(before.id);
  assert.equal(job.type, 'summarize-comments');
  assert.equal(job.state, 'done');
  await app.close();
});

test('评论总结：AI 调用失败时不覆盖评论并进入退避重试', async () => {
  const fakeLlm = {
    available: () => true,
    async summarizeComments() { throw new Error('llm down'); },
    async extract() { throw new Error('评论不应调用通用抽取'); },
  };
  const { app, db } = await makeApp({ llm: fakeLlm });
  const captured = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '[1] 失败时这条评论不能丢失。',
    source: 'extension-comments', source_type: 'comments',
  } });
  const before = captured.json().items[0];

  await app.runner.runPending();
  const after = (await app.inject({ method: 'GET', url: `/api/items/${before.id}` })).json();
  const job = db.prepare('SELECT * FROM jobs WHERE item_id=?').get(before.id);

  assert.equal(after.content, before.content);
  assert.equal(after.raw, before.raw);
  assert.equal(after.summary, '');
  assert.equal(job.type, 'summarize-comments');
  assert.equal(job.state, 'pending');
  assert.equal(job.attempts, 1);
  assert.match(job.last_error, /llm down/);
  await app.close();
});

test('重新整理：评论条目排队评论总结，普通条目仍排队分类', async () => {
  const { app, store, db } = await makeApp();
  store.settings.set('auto_clean', '0');
  store.settings.set('auto_classify', '0');
  const comment = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '[1] 旧评论也需要生成观点总结。',
    source: 'extension-comments', source_type: 'comments',
  } });
  const note = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '普通条目仍然使用原来的分类流程。' } });
  const commentId = comment.json().items[0].id;
  const noteId = note.json().items[0].id;

  assert.equal((await app.inject({ method: 'POST', url: `/api/items/${commentId}/reclassify` })).statusCode, 200);
  assert.equal((await app.inject({ method: 'POST', url: `/api/items/${noteId}/reclassify` })).statusCode, 200);

  assert.equal(db.prepare('SELECT type FROM jobs WHERE item_id=?').get(commentId).type, 'summarize-comments');
  assert.equal(db.prepare('SELECT type FROM jobs WHERE item_id=?').get(noteId).type, 'classify');
  await app.close();
});

test('重新清洗评论：从清洗后原文恢复并重新排队评论总结', async () => {
  const { app, store, db } = await makeApp();
  store.settings.set('auto_clean', '0');
  store.settings.set('auto_classify', '0');
  const captured = await app.inject({ method: 'POST', url: '/api/capture', payload: {
    text: '[1] 原始评论观点应该用于重新总结。',
    source: 'extension-comments', source_type: 'comments',
  } });
  const item = captured.json().items[0];
  await app.inject({ method: 'PATCH', url: `/api/items/${item.id}`, payload: { content: '旧的 AI 总结正文' } });

  const response = await app.inject({ method: 'POST', url: `/api/items/${item.id}/reclean` });
  const jobs = db.prepare('SELECT type FROM jobs WHERE item_id=? ORDER BY id').all(item.id);

  assert.equal(response.statusCode, 200);
  assert.equal(response.json().content, item.raw);
  assert.deepEqual(jobs.map((job) => job.type), ['summarize-comments']);
  await app.close();
});

test('capture：同一帖子不同选区都可保存，相同选区仍按文本去重', async () => {
  const { app } = await makeApp();
  const url = 'https://www.xiaohongshu.com/explore/abc123';
  const first = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '这是帖子中第一段被选中的文字内容', url, source: 'extension-selection' } });
  const second = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '这是帖子中另外一段完全不同的文字内容', url, source: 'extension-selection' } });
  assert.equal(first.json().count, 1);
  assert.equal(second.json().count, 1);
  assert.equal(second.json().duplicate.exact.length, 0);
  const repeated = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '这是帖子中第一段被选中的文字内容', url, source: 'extension-selection' } });
  assert.equal(repeated.json().count, 0);
  assert.ok(repeated.json().duplicate.exact.some(d => d.via === 'hash'));
  await app.close();
});

test('异步 job：mock LLM 后 classify 更新条目', async () => {
  const fakeLlm = {
    available: () => true,
    async extract(cleaned) {
      return {
        parsed: {
          kind: 'prompt', title: 'AI 标题', content: cleaned, summary: 'AI 摘要',
          tags: ['写作', 'AI标签'], variables: ['text'], target_models: ['gpt'],
          is_prompt_confidence: 0.9, lang: 'zh',
        }, truncated: false,
      };
    },
    async test() { return { ok: true }; },
  };
  const { app, store } = await makeApp({ llm: fakeLlm });
  store.settings.set('llm_api_key', 'k');
  const r = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '请翻译这段话：你好世界' } });
  const id = r.json().items[0].id;
  await app.runner.runPending();
  const it = (await app.inject({ method: 'GET', url: `/api/items/${id}` })).json();
  assert.equal(it.title, 'AI 标题');
  assert.equal(it.summary, 'AI 摘要');
  assert.equal(it.tags.length, 0);
  assert.deepEqual(JSON.parse(it.ai_notes).suggested_tags, ['写作', 'AI标签']);
  await app.close();
});

test('异步分类：推荐网站生成资源类型并把官网链接置顶', async () => {
  const fakeLlm = {
    available: () => true,
    async extract(cleaned) {
      return { parsed: {
        kind: 'resource', title: 'Notion 项目管理', content: cleaned, summary: '项目管理应用',
        resource: { name: 'Notion', type: 'app', official_url: 'https://www.notion.so/', url_confidence: 0.95 },
      }, truncated: false };
    },
  };
  const { app } = await makeApp({ llm: fakeLlm });
  const r = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '推荐使用 Notion 管理项目，适合团队协作。' } });
  const id = r.json().items[0].id;
  await app.runner.runPending();
  const it = (await app.inject({ method: 'GET', url: `/api/items/${id}` })).json();
  assert.equal(it.kind, 'resource');
  assert.ok(it.content.startsWith('- [Notion](<https://www.notion.so/>)\n\n'));
  const props = JSON.parse(it.props_json);
  assert.equal(props.resource_name, 'Notion');
  assert.equal(props.resource_url, 'https://www.notion.so/');
  await app.close();
});

test('异步分类：资源清单把多个官网链接置顶成可点击列表', async () => {
  const fakeLlm = {
    available: () => true,
    async extract(cleaned) {
      return { parsed: {
        kind: 'resource', title: 'UI 组件库清单', content: cleaned, summary: '组件库合集',
        resource: {
          name: 'UI 组件库清单', type: 'website',
          items: [
            { name: 'shadcn/ui', type: 'website', official_url: 'https://ui.shadcn.com/', url_confidence: 0.98 },
            { name: 'Ant Design', type: 'website', official_url: 'https://ant.design/', url_confidence: 0.98 },
            { name: 'Half Sure', type: 'website', official_url: 'https://half.example', url_confidence: 0.6 },
            { name: 'Naive UI', type: 'website', official_url: '', url_confidence: 0.4 },
          ],
        },
      }, truncated: false };
    },
  };
  const { app } = await makeApp({ llm: fakeLlm });
  const r = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '组件库清单：shadcn/ui、Ant Design、Naive UI。' } });
  const id = r.json().items[0].id;
  await app.runner.runPending();
  const it = (await app.inject({ method: 'GET', url: `/api/items/${id}` })).json();
  assert.equal(it.kind, 'resource');
  // 有链接的进置顶清单（0.6 的标「待确认」），无链接的 Naive UI 不进，顺序保持
  assert.ok(it.content.startsWith('- [shadcn/ui](<https://ui.shadcn.com/>)\n- [Ant Design](<https://ant.design/>)\n- [Half Sure](<https://half.example/>)（待确认）\n\n'));
  const props = JSON.parse(it.props_json);
  assert.equal(props.resource_items.length, 4);
  await app.close();
});

test('job 失败退避与 retry-failed', async () => {
  const badLlm = { available: () => true, async extract() { throw new Error('llm down'); } };
  const { app, store, db } = await makeApp({ llm: badLlm });
  store.settings.set('llm_api_key', 'k');
  await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '会失败的内容' } });
  await app.runner.runPending();
  const job = db.prepare('SELECT * FROM jobs LIMIT 1').get();
  assert.equal(job.state, 'pending'); // 退避重试而非直接 failed
  assert.ok(job.last_error.includes('llm down'));
  const r = await app.inject({ method: 'POST', url: '/api/jobs/retry-failed' });
  assert.ok(r.json().count >= 0);
  await app.close();
});

test('SSRF：内网地址全部拦截', async () => {
  const ips = ['http://127.0.0.1/', 'http://10.0.0.1/', 'http://169.254.169.254/', 'http://192.168.1.1/', 'http://[::1]/', 'http://[::]/', 'http://[fd00::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:7f00:1]/', 'http://[64:ff9b::7f00:1]/', 'http://[2002:7f00:1::]/', 'file:///etc/passwd', 'ftp://x/'];
  for (const u of ips) {
    await assert.rejects(() => assertPublicUrl(u), /不允许|只允许|格式/);
  }
});

test('静态前端：首页与 vendor 依赖可访问', async () => {
  const { app } = await makeApp({ serveStatic: true });
  for (const [url, type] of [
    ['/', 'text/html'],
    ['/css/tokens.css', 'css'],
    ['/css/app.css', 'css'],
    ['/js/app.js', 'javascript'],
    ['/vendor/webawesome/styles/webawesome.css', 'css'],
    ['/vendor/webawesome/webawesome.loader.js', 'javascript'],
    ['/vendor/marked/marked.esm.js', 'javascript'],
    ['/vendor/dompurify/purify.es.mjs', 'javascript'],
    ['/img/icons.svg', 'svg'],
  ]) {
    const r = await app.inject({ method: 'GET', url });
    assert.equal(r.statusCode, 200, `${url} 应可访问`);
    assert.match(r.headers['content-type'] || '', new RegExp(type.split('/').pop()), `${url} 类型应含 ${type}`);
  }
  // 不存在的资源 404，不返回 index.html 兜底导致隐藏错误
  const missing = await app.inject({ method: 'GET', url: '/vendor/webawesome/no-such-file.js' });
  assert.equal(missing.statusCode, 404);
  await app.close();
});

test('批量：仅回收站条目可永久删除，其它状态不受影响', async () => {
  const { app } = await makeApp();
  const id1 = (await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '测试批量一' } })).json().items[0].id;
  const id2 = (await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '测试批量二' } })).json().items[0].id;
  // 把 id1 移到回收站，id2 留在收件箱
  await app.inject({ method: 'PATCH', url: `/api/items/${id1}`, payload: { status: 'trash' } });
  // 永久删除：只有回收站的被删，收件箱的不动
  const r = await app.inject({ method: 'POST', url: '/api/items/batch', payload: { ids: [id1, id2], action: 'delete' } });
  assert.equal(r.json().ok, true);
  assert.equal((await app.inject({ method: 'GET', url: `/api/items/${id1}` })).json().error, 'not found');
  assert.equal((await app.inject({ method: 'GET', url: `/api/items/${id2}` })).json().id, id2); // 还在
  await app.close();
});

test('GET /api/settings 不回传明文密钥', async () => {
  const { app, store } = await makeApp();
  store.settings.set('llm_api_key', 'sk-supersecret12345');
  store.settings.set('paddle_token', 'paddle-secret-token');
  const r = await app.inject({ method: 'GET', url: '/api/settings' });
  const body = r.json();
  assert.ok(!JSON.stringify(body).includes('sk-supersecret12345'));
  assert.ok(!JSON.stringify(body).includes('paddle-secret-token'));
  assert.ok(body.llm_api_key.includes('****'));
  await app.close();
});

test('编辑产生版本，可回滚', async () => {
  const { app } = await makeApp();
  const r = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '原始内容版本一' } });
  const id = r.json().items[0].id;
  await app.inject({ method: 'PATCH', url: `/api/items/${id}`, payload: { content: '修改后的内容版本二' } });
  const versions = (await app.inject({ method: 'GET', url: `/api/items/${id}/versions` })).json();
  assert.ok(versions.length >= 1);
  const vid = versions[0].id;
  await app.inject({ method: 'POST', url: `/api/versions/${vid}/restore` });
  const it = (await app.inject({ method: 'GET', url: `/api/items/${id}` })).json();
  assert.equal(it.content, '原始内容版本一');
  await app.close();
});

test('回收站：trash → restore → empty 需 confirm', async () => {
  const { app } = await makeApp();
  const r = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '待删除的条目' } });
  const id = r.json().items[0].id;
  await app.inject({ method: 'PATCH', url: `/api/items/${id}`, payload: { status: 'trash' } });
  let trash = (await app.inject({ method: 'GET', url: '/api/items?status=trash' })).json();
  assert.equal(trash.rows.length, 1);
  await app.inject({ method: 'POST', url: `/api/items/${id}/restore` });
  trash = (await app.inject({ method: 'GET', url: '/api/items?status=trash' })).json();
  assert.equal(trash.rows.length, 0);
  // 清空需 confirm
  await app.inject({ method: 'PATCH', url: `/api/items/${id}`, payload: { status: 'trash' } });
  const bad = await app.inject({ method: 'POST', url: '/api/trash/empty', payload: {} });
  assert.equal(bad.statusCode, 400);
  const ok = await app.inject({ method: 'POST', url: '/api/trash/empty', payload: { confirm: 'YES' } });
  assert.equal(ok.json().deleted, 1);
  await app.close();
});

test('批量操作 + 撤销信息', async () => {
  const { app } = await makeApp();
  const r1 = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '批量一' } });
  const r2 = await app.inject({ method: 'POST', url: '/api/capture', payload: { text: '批量二' } });
  const ids = [r1.json().items[0].id, r2.json().items[0].id];
  const r = await app.inject({ method: 'POST', url: '/api/items/batch', payload: { ids, action: 'status', status: 'curated' } });
  assert.equal(r.json().undo.length, 2);
  const rows = (await app.inject({ method: 'GET', url: '/api/items?status=all' })).json().rows;
  assert.ok(rows.every(x => x.status === 'curated'));
  await app.close();
});

test('OPTIONS 预检：本机/扩展放行，坏 Origin 403', async () => {
  const { app } = await makeApp();
  let r = await app.inject({ method: 'OPTIONS', url: '/api/capture', headers: { origin: 'chrome-extension://x' } });
  assert.equal(r.statusCode, 204);
  r = await app.inject({ method: 'OPTIONS', url: '/api/capture', headers: { origin: 'https://evil.com' } });
  assert.equal(r.statusCode, 403);
  await app.close();
});
