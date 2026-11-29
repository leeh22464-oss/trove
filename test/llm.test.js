import test from 'node:test';
import assert from 'node:assert/strict';
import { tolerantJsonParse, overlapRatio, applyExtraction, LlmClient } from '../src/llm.js';
import * as llmModule from '../src/llm.js';

test('tolerantJsonParse：标准、围栏、首尾大括号', () => {
  assert.deepEqual(tolerantJsonParse('{"a":1}'), { a: 1 });
  assert.deepEqual(tolerantJsonParse('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(tolerantJsonParse('前置废话 {"a":1} 后置'), { a: 1 });
  assert.equal(tolerantJsonParse('not json'), null);
});

test('overlapRatio：高重叠 1，低重叠 <0.5', () => {
  const cleaned = '你是一位资深编辑，请帮我润色下面的文字，保持原意，语言流畅自然。';
  assert.equal(overlapRatio(cleaned, cleaned), 1);
  const low = overlapRatio('完全重写的内容，跟原文没有任何关系哦。', cleaned);
  assert.ok(low < 0.5, String(low));
});

test('护栏：重叠不足时丢弃 LLM content 保留元数据', () => {
  const cleaned = '请把下面这段中文翻译成英文，要求信达雅：{{text}}';
  const parsed = {
    kind: 'prompt', title: '翻译', content: '这是AI编造的内容，跟原文完全不一样。',
    summary: '翻译', tags: ['翻译'], variables: ['text'], lang: 'zh',
  };
  const ap = applyExtraction(parsed, cleaned, { overlapThreshold: 0.5 });
  assert.equal(ap.content, cleaned); // 未被采纳
  assert.ok(ap.aiNotes.includes('未采纳'));
  assert.equal(ap.kind, 'prompt');
  assert.deepEqual(ap.tags, ['翻译']);
});

test('护栏：高重叠时采纳 LLM content', () => {
  const cleaned = '请把下面这段中文翻译成英文，要求信达雅：{{text}}';
  const parsed = { kind: 'prompt', content: '请把下面这段中文翻译成英文，要求信达雅：{{text}}', title: 't' };
  const ap = applyExtraction(parsed, cleaned);
  assert.equal(ap.content, parsed.content);
  assert.equal(ap.aiNotes, '');
});

test('资源提取：保留官网信息，并拒绝不安全或低置信度链接', () => {
  const cleaned = '推荐使用 Notion 管理项目';
  const good = applyExtraction({ kind: 'resource', resource: { name: 'Notion', type: 'app', official_url: 'https://www.notion.so/', url_confidence: 0.95 }, content: cleaned }, cleaned);
  assert.equal(good.kind, 'resource');
  assert.equal(good.resource_name, 'Notion');
  assert.equal(good.resource_type, 'app');
  assert.equal(good.resource_url, 'https://www.notion.so/');
  assert.equal(good.resource_items[0].name, 'Notion');

  const guessed = applyExtraction({ kind: 'resource', resource: { name: 'Unknown', official_url: 'https://example.org', url_confidence: 0.2 } }, cleaned);
  assert.equal(guessed.kind, 'resource');
  assert.equal(guessed.resource_url, '');

  const unsafe = applyExtraction({ kind: 'resource', resource: { name: 'Bad', official_url: 'javascript:alert(1)', url_confidence: 1 } }, cleaned);
  assert.equal(unsafe.resource_url, '');

  const missingName = applyExtraction({ kind: 'resource', resource: { official_url: 'https://example.org', url_confidence: 1 } }, cleaned);
  assert.equal(missingName.kind, 'unknown');
});

test('资源提取：清单类 resource 提取多个子项链接', () => {
  const cleaned = 'UI 组件库清单：shadcn/ui 官网 ui.shadcn.com，Ant Design 官网 ant.design';
  const r = applyExtraction({
    kind: 'resource',
    resource: {
      name: 'UI 组件库清单', type: 'website',
      items: [
        { name: 'shadcn/ui', type: 'website', official_url: 'https://ui.shadcn.com/', url_confidence: 0.98 },
        { name: 'Ant Design', type: 'website', official_url: 'https://ant.design/', url_confidence: 0.98 },
        { name: '不确定的', type: 'website', official_url: 'https://maybe.example', url_confidence: 0.6 },
        { name: '没链接的', type: 'tool', official_url: '', url_confidence: 0.3 },
      ],
    },
    content: cleaned,
  }, cleaned);
  assert.equal(r.kind, 'resource');
  assert.equal(r.resource_items.length, 4);
  assert.deepEqual(r.resource_items.map((x) => x.url), ['https://ui.shadcn.com/', 'https://ant.design/', 'https://maybe.example/', '']);
  // 0.6 采纳但标 unsure；0.3 丢弃
  assert.deepEqual(r.resource_items.map((x) => x.unsure), [false, false, true, false]);
  // resource_url 取第一个有链接的
  assert.equal(r.resource_url, 'https://ui.shadcn.com/');
});

function mockFetch(impl) { return impl; }

test('LlmClient：json_object 失败后回退普通请求', async () => {
  const settings = { get: (k) => ({ llm_base_url: 'https://x', llm_api_key: 'k', llm_model: 'm', llm_timeout_ms: '5000', llm_temperature: '0' }[k] ?? '') };
  let calls = 0;
  const fetchImpl = mockFetch(async (url, opts) => {
    calls++;
    const body = JSON.parse(opts.body);
    if (body.response_format) {
      return { ok: false, status: 400, text: async () => 'unsupported' };
    }
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }) };
  });
  const c = new LlmClient(settings, { fetchImpl });
  const r = await c.chat([{ role: 'user', content: 'hi' }], { json: true });
  assert.equal(calls, 2);
  assert.equal(r.content, '{"ok":true}');
});

test('LlmClient extract 返回解析后的对象', async () => {
  const settings = { get: (k) => ({ llm_base_url: 'https://x', llm_api_key: 'k', llm_model: 'm' }[k] ?? '0') };
  const fetchImpl = mockFetch(async () => ({
    ok: true, json: async () => ({ choices: [{ message: { content: '```json\n{"kind":"prompt","title":"t"}\n```' } }] }),
  }));
  const c = new LlmClient(settings, { fetchImpl });
  const { parsed } = await c.extract('一段测试内容用于抽取');
  assert.equal(parsed.kind, 'prompt');
});

test('LlmClient summarizeComments：独立 JSON 请求仅根据 user 评论总结', async () => {
  const settings = { get: (k) => ({ llm_base_url: 'https://x', llm_api_key: 'k', llm_model: 'm' }[k] ?? '0') };
  const comments = '评论甲：离线模式很方便。\n评论乙：同步时偶尔丢失修改，希望增加冲突提示。';
  const structured = {
    overview: '评论关注离线体验与同步可靠性。',
    consensus: ['离线模式使用方便。'],
    disagreements: [],
    insights: ['同步时需要更清晰的冲突提示。'],
    questions: ['同步丢失修改的具体触发条件待核实。'],
  };
  const requests = [];
  const c = new LlmClient(settings, { fetchImpl: async (url, opts) => {
    requests.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ choices: [{ message: { content: `\`\`\`json\n${JSON.stringify(structured)}\n\`\`\`` } }] }) };
  } });
  assert.equal(typeof c.summarizeComments, 'function');
  const { parsed } = await c.summarizeComments(comments);
  assert.deepEqual(parsed, structured);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://x/chat/completions');
  assert.deepEqual(requests[0].body.response_format, { type: 'json_object' });
  const messages = requests[0].body.messages;
  const system = messages.find((m) => m.role === 'system')?.content ?? '';
  const user = messages.find((m) => m.role === 'user')?.content ?? '';
  assert.ok(user.includes(comments), '完整评论应作为 user 数据发送');
  assert.ok(!system.includes(comments), '评论内容不能混入 system 指令');
  assert.match(system, /(?:只|仅)[\s\S]{0,30}(?:评论|提供的文本)/);
  assert.match(system, /(?:不得|禁止|严禁|不能|不要)[\s\S]{0,40}(?:虚构|编造|推断)[\s\S]{0,60}(?:比例|百分比|统计)/);
  assert.ok(!system.includes('prompt/skill'), '评论总结不能复用正文抽取协议');
});

test('评论总结：结构化结果转换为五部分 Markdown 和简短摘要', () => {
  assert.equal(typeof llmModule.applyCommentSummary, 'function');
  const result = llmModule.applyCommentSummary({
    overview: '评论围绕离线体验与同步问题展开。',
    consensus: ['离线模式方便。'],
    disagreements: ['同步功能的可靠性存在不同体验。'],
    insights: ['建议增加同步冲突提示。'],
    questions: ['丢失修改的触发条件仍需核实。'],
  });
  assert.equal(result.summary, '评论围绕离线体验与同步问题展开。');
  assert.match(result.content, /#+ 一句话总览\n/);
  assert.match(result.content, /#+ 核心共识\n[\s\S]*- 离线模式方便。/);
  assert.match(result.content, /#+ 主要分歧\n[\s\S]*- 同步功能的可靠性存在不同体验。/);
  assert.match(result.content, /#+ 经验与建议\n[\s\S]*- 建议增加同步冲突提示。/);
  assert.match(result.content, /#+ 待核实问题\n[\s\S]*- 丢失修改的触发条件仍需核实。/);
  const headings = ['一句话总览', '核心共识', '主要分歧', '经验与建议', '待核实问题'];
  assert.deepEqual([...headings].sort((a, b) => result.content.indexOf(a) - result.content.indexOf(b)), headings);
});

test('评论总结：允许无明确观点的空数组，并限制摘要长度', () => {
  assert.equal(typeof llmModule.applyCommentSummary, 'function');
  const overview = '评论提到了离线使用体验，具体场景和同步过程仍需要更多上下文才能解释。'.repeat(3);
  const result = llmModule.applyCommentSummary({ overview, consensus: [], disagreements: [], insights: [], questions: [] });
  assert.ok(result.content.includes(overview), '正文保留总览');
  assert.ok(result.summary.length > 0 && result.summary.length <= 60, '列表摘要最多 60 字');
  for (const heading of ['核心共识', '主要分歧', '经验与建议', '待核实问题']) {
    assert.ok(result.content.includes(heading), `空数组仍应保留 ${heading} 部分`);
  }
});

test('评论总结：拒绝缺失字段和无效结构类型', () => {
  assert.equal(typeof llmModule.applyCommentSummary, 'function');
  const valid = { overview: '评论讨论离线体验。', consensus: [], disagreements: [], insights: [], questions: [] };
  for (const invalid of [
    null,
    [],
    { ...valid, overview: 42 },
    { ...valid, consensus: '离线模式方便。' },
    { ...valid, disagreements: [42] },
    { ...valid, insights: [{}] },
    { overview: valid.overview, consensus: [], disagreements: [], insights: [] },
  ]) {
    assert.throws(() => llmModule.applyCommentSummary(invalid), undefined, JSON.stringify(invalid));
  }
});

test('评论总结：拒绝无依据的评论分布和百分比统计', () => {
  assert.equal(typeof llmModule.applyCommentSummary, 'function');
  const valid = { overview: '评论讨论离线体验。', consensus: [], disagreements: [], insights: [], questions: [] };
  assert.throws(() => llmModule.applyCommentSummary({ ...valid, overview: '大多数评论认为离线功能很好。' }));
  assert.throws(() => llmModule.applyCommentSummary({ ...valid, consensus: ['80%的用户认可同步体验。'] }));
});

test('guessKind：按内容特征兜底分类，不再停在 unknown', () => {
  assert.equal(llmModule.guessKind('你是一名资深代码审查员，请指出问题'), 'prompt');
  assert.equal(llmModule.guessKind('请扮演一位产品经理，写一份需求文档。不要使用术语。'), 'prompt');
  assert.equal(llmModule.guessKind('---\nname: x\ndescription: y\n---\n\n# 使用说明\n\n何时使用：'), 'skill');
  assert.equal(llmModule.guessKind('- [Pexels](https://www.pexels.com/)\n- [Unsplash](https://unsplash.com/)'), 'resource');
  assert.equal(llmModule.guessKind('今天开会讨论供应链落地路径和负责人安排'), 'note');
  assert.equal(llmModule.guessKind('苹果双层配色结构与 70-20-10 配色公式'), 'note');
  assert.equal(llmModule.guessKind('浏览器上传测试 1795410824821 #1'), 'unknown');
  assert.equal(llmModule.guessKind(''), 'unknown');
});

test('applyExtraction：AI 给 unknown 时用特征兜底补类别', () => {
  const text = '你是一名资深编辑，请帮我润色下面文字。不要改变原意，必须保持语气自然。';
  const ap = applyExtraction({ kind: 'unknown', content: text }, text);
  assert.equal(ap.kind, 'prompt');
});

test('applyExtraction：短正文不因覆盖率被误拒（保留原文措辞的排版）', () => {
  // 主正文 <80 字时不做覆盖率限制：只删了寒暄、保留原句措辞的排版应被采纳
  const text = '一天一个AI提示词✨\n\n有趣的平面视觉\n\nprompt放在';
  const formatted = '## 提示词\n\n一天一个AI提示词✨\n\n有趣的平面视觉';
  const ap = applyExtraction({ kind: 'prompt', content: formatted }, text);
  assert.equal(ap.content, formatted, ap.aiNotes);
});

test('applyExtraction：排版标记不影响采纳（重叠率阈值放宽）', () => {
  const cleaned = '想要界面美观就不要错过这几个组件库。BoardUI、Bencho、HeroUI Pro 都很不错。';
  const formatted = '## 组件库\n\n- **BoardUI**\n- **Bencho**\n- **HeroUI Pro**\n\n想要界面美观就不要错过这几个组件库。';
  const ap = applyExtraction({ kind: 'resource', content: formatted }, cleaned);
  assert.equal(ap.content, formatted, ap.aiNotes);
});
