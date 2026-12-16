// OpenAI 兼容 LLM 客户端：JSON 输出 + 容错解析 + 防幻觉重叠校验。
// fetch 可注入，便于测试 mock。

export function tolerantJsonParse(text) {
  if (!text) return null;
  let s = String(text).trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(s); } catch {}
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try { return JSON.parse(s.slice(first, last + 1)); } catch {}
  }
  // 尝试修补未闭合数组/对象（截断响应）
  if (first >= 0) {
    const frag = s.slice(first);
    try { return JSON.parse(frag + ']}'.repeat(1)); } catch {}
  }
  return null;
}

// token 级包含率：LLM content 中有多少 token 出现在 cleaned 里
export function overlapRatio(llmContent, cleaned) {
  const norm = (s) => String(s || '').replace(/\s+/g, '');
  const a = norm(llmContent), b = norm(cleaned);
  if (!a) return 0;
  if (!b) return a ? 0 : 1;
  // 用 4-gram 覆盖率（中文友好）
  const n = 4;
  let hit = 0, total = 0;
  for (let i = 0; i + n <= a.length; i += n) {
    total++;
    if (b.includes(a.slice(i, i + n))) hit++;
  }
  if (total === 0) return b.includes(a) ? 1 : 0;
  return hit / total;
}

// 反向覆盖率：cleaned 中有多少内容被 llmContent 覆盖（防 AI 只输出一小段）
export function coverageRatio(llmContent, cleaned) {
  const norm = (s) => String(s || '').replace(/\s+/g, '');
  const a = norm(llmContent), b = norm(cleaned);
  if (!b) return 1;
  if (!a) return 0;
  const n = 4;
  let hit = 0, total = 0;
  for (let i = 0; i + n <= b.length; i += n) {
    total++;
    if (a.includes(b.slice(i, i + n))) hit++;
  }
  if (total === 0) return a.includes(b) ? 1 : 0;
  return hit / total;
}

export const EXTRACT_SYSTEM = `你是一个内容整理助手，帮助用户把随手收集的文本整理成可复用的 prompt/skill 库条目。
严格按照 JSON 输出，不要输出任何其他内容。kind=resource 仅当这条内容的主题就是某个或某些资源本身：整篇在介绍、推荐、测评一个网站/项目/应用/工具，或是"清单/合集/盘点/推荐列表"这类以多个资源为主体的文本。以下情况一律不是 resource，按正文实际主题归 note/prompt/skill 等：方法、经验、观点、教程类笔记中顺带提到工具名或贴了工具链接；工具只是达成某件事的手段；把工具作为例子、对比或引用出现。

链接规则（重要）：resource 类型的条目，resource.items 里**每个资源的 official_url 都是必填项**——小红书等平台正文不能贴链接，原文只有资源名字是常态，你的核心价值就是靠自身知识把名字补全成可点击链接。要求：(1) 原文明确给出的链接优先沿用；(2) 原文没给的，根据你的知识补全官网/项目页——知名网站、组件库、工具你都应该知道（如 HeroUI→heroui.com、Pexels→pexels.com），置信度给 0.8~1.0；名字有域名形态时（如 landing.love、21st.dev）直接补 https 前缀，置信度 0.9+；(3) 只有完全没听过、无法合理推断的名字才留空并把 url_confidence 给 0.5 以下。宁可补全后标「待确认」，也不要因为"原文没写"就大面积留空。JSON 字段：
{
  "kind": "prompt|skill|snippet|note|resource|unknown",
  "title": "不超过40字的中文标题",
  "content": "整理后的正文，用 Markdown 排版。规则：(1) 删除与本体无关的噪声——作者寒暄、求点赞收藏、评论区引导、AI 的回答、纯装饰性的版式碎片文字（海报标语、水印、无含义的零散单词）；(2) 但是：OCR 识别出的**步骤、流程、列表、操作说明、方法要点、参数、示例、工具名称与用法**，即使排版零散、带有编号或截图界面感，也属于正文干货，**必须保留并整理**，不得当作噪声删除——很多帖子的核心内容就在截图里，删掉它们等于删掉正文；(3) 保留下来的正文必须**全部保留、不得删减要点**，列表/步骤/分点一段都不能少；(4) 必须做结构化排版：用 ## 或 ### 给不同主题分节，把并列的条目/步骤/要点拆成列表，关键术语用 **加粗**，必要时用表格；(5) 严禁改写 prompt 本身的措辞和原意，只调整结构、换行和分节。禁止原样照抄整段不分节。",
  "summary": "一句话中文摘要，不超过60字",
  "tags": ["最多 N_TAGS 个标签。要求具体，不要只打大类：单字/两字的大词（学习、设计、提示词、工具、编程、AI）只允许作为层级前缀（如 学习/方法论、设计/配色、提示词/绘画），不能单独作为标签；每条至少给一个能定位到具体主题或场景的标签。优先从下方已有标签中选择，确实没有合适的才新建，嵌套标签用 斜杠 分隔如 写作/润色。禁止用 待分类、图片、图片内容、内容、笔记 这类无信息词"],
  "collection_hint": "建议归入的集合层级路径，用 斜杠 分层如 写作/提示词、AI/工程实践、求职/面试复盘。要求：(1) 尽量给到二级（父/子），一级是大主题、二级是具体方向，不要只给一个大类；(2) 下方给了已有集合树时优先复用其中的路径，不要造近义的新一级；(3) 这条内容确实不属于任何明确主题时留空字符串，不要为了凑数硬塞大筐",
  "prompt_category": "仅当 kind=prompt 时判断这条 prompt 的用途，取值 image|video|copy|code|other 之一：image=图片/绘图/海报/Logo，video=视频/分镜/动画/脚本，copy=文案/写作/翻译/标题，code=编程/代码审查/Agent/Subagent/开发流程，other=其他或无法判断；kind 不是 prompt 时留空字符串",
  "variables": ["prompt 中出现的变量名列表，如 {{变量}}、[占位]、{变量}"],
  "target_models": ["适用模型，如 GPT-4o、Claude、Midjourney，可为空数组"],
  "removed_notes": "你删掉了哪些无关内容的简短说明",
  "is_prompt_confidence": 0.0到1.0,
  "lang": "zh|en|other",
  "resource": {
    "name": "整条资源的主名称；清单类可给清单主题名",
    "type": "website|project|app|tool",
    "official_url": "单个资源时其官网/项目页 https URL；清单类留空",
    "url_confidence": 0到1,
    "items": [ { "name": "清单里每个资源的名称", "type": "website|project|app|tool", "official_url": "该资源官网/项目页 URL，优先沿用原文给出的，没有且不确定就留空", "url_confidence": 0到1 } ]
  }
}`;

export const COMMENT_SUMMARY_SYSTEM = `你是评论区观点总结助手。只基于用户提供的评论文本归纳观点，不补充外部事实，不猜测评论者身份。
删除用户名、时间、IP 属地、点赞数、回复数等互动信息，不在结果中复述这些元数据。
不得虚构、编造或推断评论人数、点赞量、比例、百分比或统计结论；不要使用“大多数评论”“少数用户”等无法由输入可靠证明的分布描述。无法确认的信息放入待核实问题。

严格按照 JSON 输出，不要输出任何其他内容：
{
  "overview": "一句话总览，不超过60字",
  "consensus": ["核心共识或反复出现的相近观点，最多8条"],
  "disagreements": ["不同观点、反对意见或争议，最多8条"],
  "insights": ["有价值的经验、补充信息或可执行建议，最多8条"],
  "questions": ["尚无答案、证据不足或需要核实的问题，最多8条"]
}
没有相应内容时输出空数组，不要为了填满栏目而编造。`;

export function buildCommentSummaryMessages(comments) {
  return [
    { role: 'system', content: COMMENT_SUMMARY_SYSTEM },
    { role: 'user', content: `待总结的已清洗评论：\n\`\`\`\n${comments}\n\`\`\`` },
  ];
}

const COMMENT_SUMMARY_FIELDS = ['consensus', 'disagreements', 'insights', 'questions'];
const UNSUPPORTED_COMMENT_STATS = /(?:(?:绝大|大)?多数|少数)(?:评论|用户|人|观点)|(?:评论|用户|人|观点|反馈)[^。！？\n]{0,20}\d+(?:\.\d+)?\s*%|\d+(?:\.\d+)?\s*%[^。！？\n]{0,20}(?:评论|用户|人|观点|反馈)|(?:评论|用户|观点)占比/u;

export function applyCommentSummary(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI 评论总结结构无效');
  }
  if (typeof parsed.overview !== 'string' || !parsed.overview.trim()) {
    throw new Error('AI 评论总结缺少一句话总览');
  }
  for (const field of COMMENT_SUMMARY_FIELDS) {
    if (!Array.isArray(parsed[field]) || parsed[field].some((value) => typeof value !== 'string')) {
      throw new Error(`AI 评论总结字段 ${field} 无效`);
    }
  }

  const overview = parsed.overview.trim();
  const values = [overview, ...COMMENT_SUMMARY_FIELDS.flatMap((field) => parsed[field])];
  if (values.some((value) => UNSUPPORTED_COMMENT_STATS.test(value))) {
    throw new Error('AI 评论总结包含无依据的评论分布或比例统计');
  }

  const section = (title, values, emptyText) => {
    const rows = values.map((value) => value.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 8);
    return `## ${title}\n\n${rows.length ? rows.map((value) => `- ${value}`).join('\n') : `- ${emptyText}`}`;
  };
  const content = [
    `## 一句话总览\n\n${overview}`,
    section('核心共识', parsed.consensus, '暂无明确共识'),
    section('主要分歧', parsed.disagreements, '暂无明确分歧'),
    section('经验与建议', parsed.insights, '暂无可提炼的经验或建议'),
    section('待核实问题', parsed.questions, '暂无待核实问题'),
  ].join('\n\n');
  const chars = Array.from(overview);
  const summary = chars.length > 60 ? `${chars.slice(0, 59).join('')}…` : overview;
  return { content, summary };
}

export function buildExtractMessages({ cleaned, relatedTags, maxTags = 5, customPrompt = '', collections = [] }) {
  const tagList = relatedTags.length
    ? relatedTags.map(t => `- ${t.name}${t.count ? `（用过 ${t.count} 次）` : ''}`).join('\n')
    : '（暂无已有标签）';
  // 集合树：递归列出完整路径，让 LLM 能区分同名的不同分支
  const byId = new Map(collections.map((c) => [c.id, c]));
  const pathOf = (id, seen = new Set()) => {
    const c = byId.get(id);
    if (!c || seen.has(id)) return '';
    const next = new Set(seen).add(id);
    const parent = c.parent_id ? pathOf(c.parent_id, next) : '';
    return parent ? `${parent}/${c.name}` : c.name;
  };
  const fullPaths = collections.map((c) => pathOf(c.id)).filter(Boolean);
  const colTree = fullPaths.length ? fullPaths.join('、') : '（暂无）';
  const user = [
    customPrompt ? `用户附加指令：${customPrompt}\n` : '',
    `已有标签（只在确实相关时才复用，不要因为是高频就乱贴；没有合适的就新建）：\n${tagList}\n`,
    `已有集合路径（只在语义确实匹配时复用；没有合适的二级方向就新建一个具体的“一级/二级”路径；不要为了复用把不同主题塞进大类）：${colTree}\n`,
    `集合粒度要求：一级只表示稳定的大主题，二级必须是可检索的具体方向（例如 AI/工程实践、设计/配色、求职/面试）；不要只返回“AI”“学习成长”“工具”等孤立大类。若已有集合都不适合，允许创建新的具体二级方向，但不要创建“其他/资料/资源”等空桶。\n`,
    `每条最多 ${maxTags} 个标签。\n`,
    `待整理文本：\n\`\`\`\n${cleaned}\n\`\`\``,
  ].join('\n');
  return [
    { role: 'system', content: EXTRACT_SYSTEM.replace('N_TAGS', String(maxTags)) },
    { role: 'user', content: user },
  ];
}

export class LlmClient {
  constructor(settings, { fetchImpl = fetch } = {}) {
    this.settings = settings;
    this.fetch = fetchImpl;
  }

  available() {
    return !!(this.settings.get('llm_base_url') && this.settings.get('llm_api_key') && this.settings.get('llm_model'));
  }

  async chat(messages, { temperature, json = true, timeoutMs } = {}) {
    const base = this.settings.get('llm_base_url').replace(/\/+$/, '');
    const key = this.settings.get('llm_api_key');
    const model = this.settings.get('llm_model');
    // timeoutMs 允许单次调用覆盖（图解等大输出需要更长超时），缺省用全局配置
    const timeout = timeoutMs ?? (parseInt(this.settings.get('llm_timeout_ms')) || 30000);
    const temp = temperature ?? parseFloat(this.settings.get('llm_temperature') || '0.2');

    const body = { model, messages, temperature: temp, stream: false };
    const doReq = async (b) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeout);
      try {
        const res = await this.fetch(`${base}/chat/completions`, {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify(b),
        });
        if (!res.ok) {
          const t = await res.text().catch(() => '');
          const err = new Error(`LLM 请求失败 HTTP ${res.status}: ${t.slice(0, 200)}`);
          err.status = res.status;
          throw err;
        }
        return await res.json();
      } finally { clearTimeout(timer); }
    };

    let data;
    if (json) {
      try {
        data = await doReq({ ...body, response_format: { type: 'json_object' } });
      } catch (e) {
        if (e.status === 400 || e.status === 422) data = await doReq(body);
        else throw e;
      }
    } else {
      data = await doReq(body);
    }
    const content = data?.choices?.[0]?.message?.content ?? '';
    return { content, raw: data };
  }

  async extract(cleaned, { relatedTags = [], maxTags = 5, customPrompt = '', collections = [] } = {}) {
    const input = cleaned.length > 12000 ? cleaned.slice(0, 12000) + '\n\n[...已截断，原文过长]' : cleaned;
    const messages = buildExtractMessages({ cleaned: input, relatedTags, maxTags, customPrompt, collections });
    const { content } = await this.chat(messages, { json: true });
    const parsed = tolerantJsonParse(content);
    if (!parsed) throw new Error('LLM 返回无法解析为 JSON');
    return { parsed, truncated: cleaned.length > 12000 };
  }

  async summarizeComments(comments) {
    const source = String(comments || '').trim();
    if (!source) throw new Error('没有可总结的评论');
    const input = source.length > 30000 ? `${source.slice(0, 30000)}\n\n[...评论过长，已截断]` : source;
    const { content } = await this.chat(buildCommentSummaryMessages(input), { json: true });
    const parsed = tolerantJsonParse(content);
    if (!parsed) throw new Error('LLM 返回无法解析为评论总结 JSON');
    return { parsed, truncated: source.length > 30000 };
  }

  async test() {
    const t0 = Date.now();
    const { content } = await this.chat([{ role: 'user', content: '回复"ok"两个字母即可' }], { json: false });
    return { ok: true, latencyMs: Date.now() - t0, sample: String(content).slice(0, 100) };
  }
}

// 内容特征兜底分类：AI 判定为 unknown 时用规则猜一个，总比"未分类"强。
// 顺序有讲究：先认 skill 的结构标记，再认 prompt 的口吻，最后按篇幅分 note/snippet。
export function guessKind(text) {
  const s = String(text || '').trim();
  if (!s) return 'unknown';
  const plain = s.replace(/\s+/g, '');
  if (!plain) return 'unknown';

  // skill：带 frontmatter 或 SKILL.md 典型结构
  if (/^---\n[\s\S]{0,400}?\n---/.test(s) && /name:|description:/.test(s.slice(0, 500))) return 'skill';
  if (/^#\s*\S+/.test(s) && /(使用说明|何时使用|how to use|when to use)/i.test(s.slice(0, 600))) return 'skill';

  // resource：外链多，或"清单/合集/推荐"且带链接（优先于 prompt 判断，
  // 否则清单里的 [名称](url) 会被误认为 prompt 的占位变量）
  const links = (s.match(/https?:\/\/[^\s)>\]]+/g) || []).length;
  if (links >= 2) return 'resource';
  if (links >= 1 && /(清单|合集|盘点|推荐|资源|工具|网站|library|awesome)/i.test(s)) return 'resource';

  // prompt：强信号（角色设定口吻）单独成立；弱信号（约束词/占位符）需两个以上
  const strong = [/你(是|将|需要)/, /请你/, /扮演|作为一[名个位]/, /act as|you are a/i];
  const weak = [/\{\{[^}]+\}\}/, /(?<!\])[\[［][^\]]{2,20}[\]］](?!\()/, /生成一张|绘制|创作一/, /不要|禁止|必须|务必/];
  if (strong.some((re) => re.test(s)) && plain.length >= 10) return 'prompt';
  if (weak.filter((re) => re.test(s)).length >= 2) return 'prompt';

  // 短代码片段：代码块占比高或篇幅很短且含代码特征
  if (/```[\s\S]*?```/.test(s) && s.replace(/```[\s\S]*?```/g, '').replace(/\s+/g, '').length < 200) return 'snippet';
  if (plain.length < 200 && /[{};=()<>]/.test(s) && /(function|const|let|var|def |class |import |export )/.test(s)) return 'snippet';

  // 测试占位文本（带超长数字 ID 的测试串）不算真实内容
  if (/(测试|test|占位|dummy|示例文本)/i.test(s) && /\d{8,}/.test(s)) return 'unknown';

  // 其余按笔记处理：有实际语义就归类，别停在未分类
  const cjk = (plain.match(/[\u4e00-\u9fa5]/g) || []).length;
  const words = (s.match(/[A-Za-z]{3,}/g) || []).length;
  if (plain.length >= 12 && (cjk >= 6 || words >= 2)) return 'note';
  return 'unknown';
}

// prompt 用途兜底分类：无 LLM 时按内容关键词猜 image|video|copy|code|other
export function guessPromptCat(text) {
  const s = String(text || '');
  if (/图|image|海报|封面|banner|logo|icon|插图|配图|照片|绘画|midjourney|dall-?e/i.test(s)) return 'image';
  if (/视频|video|分镜|脚本|pv|动画|剪辑|影片|sora|runway|kling/i.test(s)) return 'video';
  if (/代码|code|审查|review|debug|重构|编程|开发|工程师|subagent|vibe coding|agent/i.test(s)) return 'code';
  if (/文案|写作|润色|标题|广告语|slogan|文章|博客|小红书|公众号|推文|翻译|copywriting/i.test(s)) return 'copy';
  return 'other';
}

// 应用 LLM 结果到条目：带防幻觉校验
// overlapThreshold 0.35：排版必然插入 ## / - / ** 等标记，会打断 4-gram 连续匹配，
// 阈值过高会把正常的结构化排版误判成"幻觉改写"。0.35 仍足以拦住整段编造的内容。
export function applyExtraction(parsed, cleaned, { overlapThreshold = 0.35 } = {}) {
  const out = {
    kind: 'unknown', title: '', content: cleaned, summary: '',
    tags: [], collection_hint: '', variables: [], target_models: [],
    removed_notes: '', is_prompt_confidence: 0, lang: '', aiNotes: '',
  };
  if (!parsed || typeof parsed !== 'object') return out;
  const kinds = new Set(['prompt', 'skill', 'snippet', 'note', 'resource', 'unknown']);
  out.kind = kinds.has(parsed.kind) ? parsed.kind : 'unknown';
  // 兜底：AI 给不出类别时按内容特征推断，避免大量条目停在"未分类"
  if (out.kind === 'unknown') out.kind = guessKind(cleaned);
  const resource = parsed.resource && typeof parsed.resource === 'object' ? parsed.resource : {};
  const sanitize = (entry) => {
    const name = String(entry?.name || '').trim().slice(0, 120);
    const type = ['website', 'project', 'app', 'tool'].includes(entry?.type) ? entry.type : '';
    const confidence = Number(entry?.url_confidence) || 0;
    let url = '';
    // ≥0.5 采纳 URL（0.5–0.7 标为待确认），<0.5 丢弃防编造
    if (name && confidence >= 0.5) {
      try {
        const u = new URL(String(entry?.official_url || '').trim());
        if (['http:', 'https:'].includes(u.protocol) && u.hostname.includes('.') && !u.username && !u.password) {
          u.hash = '';
          url = u.href.slice(0, 2048);
        }
      } catch { }
    }
    return { name, type, url, confidence, unsure: !!url && confidence < 0.7 };
  };
  out.resource_name = String(resource.name || '').trim().slice(0, 120);
  out.resource_type = ['website', 'project', 'app', 'tool'].includes(resource.type) ? resource.type : '';
  // 资源列表：清单类有 items，单资源回退用顶层字段
  const rawItems = Array.isArray(resource.items) ? resource.items : [];
  const items = rawItems.map(sanitize).filter((r) => r.name).slice(0, 60);
  const top = sanitize(resource);
  out.resource_url_confidence = top.confidence;
  if (!items.length && top.name) items.push(top);
  out.resource_items = items;
  out.resource_url = items[0]?.url || top.url || '';
  if (out.kind === 'resource' && !(out.resource_name || items.length)) out.kind = 'unknown';
  out.title = String(parsed.title || '').slice(0, 40);
  out.summary = String(parsed.summary || '').slice(0, 300);
  out.tags = Array.isArray(parsed.tags) ? parsed.tags.map(String).filter(Boolean).slice(0, 10) : [];
  out.collection_hint = String(parsed.collection_hint || '');
  out.prompt_category = ['image', 'video', 'copy', 'code', 'other'].includes(parsed.prompt_category) ? parsed.prompt_category : '';
  out.variables = Array.isArray(parsed.variables) ? parsed.variables.map(String) : [];
  out.target_models = Array.isArray(parsed.target_models) ? parsed.target_models.map(String) : [];
  out.removed_notes = String(parsed.removed_notes || '');
  out.is_prompt_confidence = Number(parsed.is_prompt_confidence) || 0;
  out.lang = String(parsed.lang || '');

  const llmContent = typeof parsed.content === 'string' ? parsed.content : '';
  const ratio = overlapRatio(llmContent, cleaned);
  // 覆盖率只校验「主正文」：OCR 追加的图片文字多是版式碎片（海报标题、装饰字），
  // AI 把它们删掉是正确行为。若拿全文算覆盖率，这类条目永远不达标、排版永远被拒。
  const OCR_MARK = '图片内容';
  const markIdx = cleaned.indexOf(OCR_MARK);
  const mainBody = markIdx > 0 ? cleaned.slice(0, markIdx).trim() : cleaned;
  const coverage = coverageRatio(llmContent, mainBody || cleaned);
  // 短正文（<200 字）里噪声占比天然更高，删完寒暄可能只剩一小半，
  // 按固定 40% 会把正确的排版判成"截断"。短文本放宽；极短正文（<80 字）
  // 本身没有可截断的内容，覆盖率不再作为拒绝依据，只靠重叠率防幻觉。
  const bodyLen = (mainBody || cleaned).replace(/\s+/g, '').length;
  const minCoverage = bodyLen < 80 ? 0 : bodyLen < 200 ? 0.2 : 0.4;
  // 双向校验：AI 输出要和原文重叠（防幻觉）+ 覆盖主正文（防 AI 只输出一小段截断正文）
  if (llmContent && ratio >= overlapThreshold && coverage >= minCoverage) {
    out.content = llmContent;
  } else if (llmContent) {
    out.aiNotes = `AI 精简未采纳（重叠率 ${(ratio * 100).toFixed(0)}%，覆盖率 ${(coverage * 100).toFixed(0)}%，要求 ≥${(minCoverage * 100).toFixed(0)}%）`;
  }
  return out;
}
