(() => {
  const MAX_COMMENTS = 100;
  const MAX_COMMENT_LENGTH = 4000;
  const MAX_TEXT_LENGTH = 30000;
  const COMMENT_WORDS = new Set(['comment', 'comments', 'reply', 'replies', 'review', 'reviews']);
  const COMMENT_TEXT = /评论|回复|留言|评价|comments?|replies?|reviews?/iu;
  const COMMENT_CONTAINER = /(?:评论区|评论列表|全部评论|最新评论|评论详情|评论线程|comment[-_\s]*(?:list|section|thread|container|root|feed)|comments[-_\s]*(?:list|section|thread|container|root|feed)|reply[-_\s]*(?:list|section|thread|container|root|feed))/iu;
  const COMMENT_HEADING = /^(?:(?:全部|最新评论|最热|热门|最新)\s*)?(?:评论区?|回复|讨论|留言)(?:\s*[（(]?\s*\d+\s*(?:条|个)?\s*[）)]?)?$/u;
  const ITEM_WORDS = new Set(['item', 'entry', 'row', 'card', 'article']);
  const CONTENT_WORDS = new Set(['body', 'content', 'text']);
  const WRAPPER_WORDS = new Set(['actions', 'box', 'count', 'form', 'header', 'list', 'pagination', 'root', 'section', 'thread', 'toolbar', 'wrapper']);
  const ACTION_LABEL = /^(?:reply|replies|like|likes|upvote|share|report|more|translate|delete|pin|回复|点赞|赞|喜欢|分享|转发|举报|更多|展开|收起|翻译|查看翻译|删除|置顶)(?:\s*[·:：]?\s*[\d,.万kK+]*)?$/i;
  const LOW_INFORMATION = /^(?:哈[哈呵啊]+|呵呵+|哈哈+|嘿嘿+|嘻嘻+|笑死|笑死了|支持+|赞+|顶+|来了|路过|同意|确实|收到|好的?|谢谢+|感谢+|前排|围观|蹲|蹲一个|mark|m|dd|up|沙发|打卡|在吗|第一|第二|第三|牛|绝了|yyds|666+|太棒了|好看|爱了|可爱|冲|俺也一样|我也是|同感|有道理|学习了|收藏了?)[!！。,.，\s]*$/iu;

  function filterUsefulComments(comments) {
    const seen = new Set();
    return (Array.isArray(comments) ? comments : [])
      .map((comment) => {
        const text = String(comment || '').replace(/\s+/g, ' ').trim()
          .replace(/^[\[【]?\d+[\]】.)、:\s]+/, '');
        // Only strip a compact author prefix; ordinary prose labels and URLs are body text.
        if (/^(?:[a-z][a-z\d+.-]*:\/\/|IP属地[:：]|点赞[:：]|回复[:：]|时间[:：]|注意[:：]|问题[:：]|原因[:：]|建议[:：]|结论[:：]|例如[:：]|说明[:：]|提示[:：]|总结[:：])/iu.test(text)) return text;
        return text.replace(/^[^:：\s，。！？!?/]{1,30}[:：]\s*/, '').trim();
      })
      .filter((comment) => {
        const body = comment;
        const compact = body.replace(/[\s\p{P}\p{S}\p{Emoji_Presentation}]/gu, '');
        const key = comment.normalize('NFKC').toLowerCase();
        if (!body || !compact || /^\d+(?:\.\d+)?(?:万|千|k|m|w)?$/iu.test(body)
          || /^只看表情\s*[\p{Emoji_Presentation}\s]+$/u.test(body) || LOW_INFORMATION.test(body)) return false;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  function wordsFor(el) {
    const name = `${el.getAttribute('class') || ''} ${el.getAttribute('id') || ''} ${el.tagName || ''}`
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase();
    return name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  }

  function markerIndex(words) {
    return words.findIndex((word) => COMMENT_WORDS.has(word) || COMMENT_TEXT.test(word));
  }

  function hasExplicitMarker(el) {
    const role = (el.getAttribute('role') || '').toLowerCase();
    const props = (el.getAttribute('itemprop') || '').toLowerCase().split(/\s+/);
    const type = (el.getAttribute('itemtype') || '').toLowerCase();
    return role === 'comment' || props.includes('comment') || /(?:^|[/#])comment\/?$/.test(type)
      || el.hasAttribute('data-comment-id') || el.hasAttribute('data-reply-id');
  }

  function isContainer(words, index) {
    const tail = words.slice(index + 1);
    return /评论区|评论列表|全部评论|最新评论|回复区|留言区/u.test(words[index])
      || words[index] === 'comments' || words[index] === 'replies' || words[index] === 'reviews'
      || tail.some((word) => WRAPPER_WORDS.has(word));
  }

  function isItem(el) {
    if ((el.tagName || '').toLowerCase() === 'bili-comment-renderer') return true;
    if (hasExplicitMarker(el)) return true;
    const words = wordsFor(el);
    const index = markerIndex(words);
    if (index < 0 || isContainer(words, index)) return false;
    const tail = words.slice(index + 1);
    return tail.length === 0 || tail.some((word) => ITEM_WORDS.has(word));
  }

  function isContent(el) {
    const words = wordsFor(el);
    const index = markerIndex(words);
    if (index < 0 || isContainer(words, index)) return false;
    return words.slice(index + 1).some((word) => CONTENT_WORDS.has(word));
  }

  function isControl(el) {
    return el.matches?.('button, input, textarea, select, [role="button"], [role="tab"], [role="textbox"]')
      || /^(?:BUTTON|INPUT|TEXTAREA|SELECT)$/.test(el.tagName || '');
  }

  function markerAttributes(el) {
    return [
      el.getAttribute('class'), el.getAttribute('id'), el.getAttribute('role'),
      el.getAttribute('itemprop'), el.getAttribute('itemtype'), el.getAttribute('aria-label'),
      el.getAttribute('data-testid'), el.getAttribute('data-e2e'), el.getAttribute('data-test'),
      el.tagName,
    ].filter(Boolean).join(' ').toLowerCase();
  }

  function isCommentContainer(el) {
    if (isControl(el) || hasExplicitMarker(el)) return false;
    const marker = markerAttributes(el);
    if (COMMENT_CONTAINER.test(marker)) return true;
    if (!COMMENT_TEXT.test(marker)) return false;
    const role = (el.getAttribute('role') || '').toLowerCase();
    const tag = (el.tagName || '').toLowerCase();
    const words = wordsFor(el);
    return ['section', 'aside', 'ul', 'ol'].includes(tag)
      || ['feed', 'list', 'region', 'directory'].includes(role)
      || words.some((word) => WRAPPER_WORDS.has(word))
      || Boolean(el.getAttribute('aria-label') && (el.children?.length || 0) > 1);
  }

  function isCommentHeading(el) {
    const tag = (el.tagName || '').toLowerCase();
    if (!/^h[1-6]$/.test(tag) && el.getAttribute('role') !== 'heading'
      && !(['div', 'span', 'p'].includes(tag) && !el.children?.length)) return false;
    const text = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    return COMMENT_HEADING.test(text);
  }

  function isHidden(el, root) {
    for (let node = el; node && node !== root; node = node.parentElement || node.getRootNode?.().host) {
      if (node.hasAttribute?.('hidden') || node.getAttribute?.('aria-hidden') === 'true') return true;
      if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(node.getAttribute?.('style') || '')) return true;
    }
    return false;
  }

  function childNodes(el) {
    return [...(el.shadowRoot?.childNodes || el.childNodes || [])];
  }

  function isMetadata(el) {
    const tag = (el.tagName || '').toLowerCase();
    if (['time', 'script', 'style', 'svg'].includes(tag) || isControl(el)) return true;
    const words = wordsFor(el);
    if (words.some((word) => ['author', 'username', 'nickname', 'avatar', 'timestamp', 'pubdate', 'datetime'].includes(word))) return true;
    if (words.includes('user') && words.some((word) => ['name', 'info', 'face'].includes(word))) return true;
    if (words.some((word) => ['time', 'date', 'location'].includes(word))) return true;
    if (words.some((word) => ['like', 'likes', 'upvote', 'actions', 'toolbar'].includes(word))) return true;
    if (words.includes('reply') && words.some((word) => ['info', 'count', 'btn', 'button'].includes(word))) return true;
    const label = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').replace(/\s+/g, ' ').trim();
    return tag === 'a' && ACTION_LABEL.test(label);
  }

  function isBody(el) {
    return isContent(el) || (el.tagName || '').toLowerCase() === 'bili-rich-text'
      || el.matches?.('.text, .body, .content')
      || (el.getAttribute('itemprop') || '').split(/\s+/).includes('text');
  }

  function extractText(el) {
    const bodies = [];
    const findBodies = (node) => {
      for (const child of childNodes(node)) {
        if (child.nodeType !== 1 || isHidden(child, el) || isItem(child) || isMetadata(child)) continue;
        if (isBody(child)) bodies.push(child);
        else findBodies(child);
      }
    };
    findBodies(el);
    const read = (node, base) => {
      if (node.nodeType === 3) return node.nodeValue || '';
      if (node.nodeType === 1 && (isHidden(node, el) || (node !== base && isItem(node)) || isMetadata(node))) return '';
      return childNodes(node).map((child) => read(child, base)).join(' ');
    };
    return (bodies.length ? bodies : [el]).map((node) => read(node, node)).join(' ')
      .replace(/\u00a0/g, ' ')
      .split(/\r?\n/)
      .map((line) => line.replace(/[\t ]+/g, ' ').trim())
      .filter(Boolean)
      .join(' ')
      .slice(0, MAX_COMMENT_LENGTH);
  }

  function structuralSignature(el) {
    const classes = typeof el.className === 'string' ? el.className.trim().split(/\s+/).sort().join('.') : '';
    const role = el.getAttribute('role') || '';
    return `${el.tagName}|${role}|${classes}`;
  }

  function repeatedGroup(children) {
    const groups = new Map();
    for (const child of children) {
      const signature = structuralSignature(child);
      if (!groups.has(signature)) groups.set(signature, []);
      groups.get(signature).push(child);
    }
    return [...groups.values()]
      .filter((group) => group.length >= 2 && group.every((node) => extractText(node).length >= 3))
      .sort((a, b) => b.length - a.length)[0] || [];
  }

  function findStructuredItems(container) {
    const visit = (parent, depth) => {
      if (!parent || depth > 5) return [];
      const children = [...(parent.children || [])].filter((child) => !isHidden(child, container) && !isControl(child));
      const repeated = repeatedGroup(children);
      if (repeated.length) return repeated;
      for (const child of children) {
        const nested = visit(child, depth + 1);
        if (nested.length) return nested;
      }
      const listItems = children.filter((child) => child.tagName === 'LI' || child.getAttribute('role') === 'listitem');
      if (listItems.length) return listItems;
      return [];
    };
    return visit(container, 0);
  }

  // ===== 平台专用提取：命中平台结构时用精准选择器，远比通用启发式可靠 =====
  // 每个适配器返回 comments 数组，或空数组表示未命中（回退通用逻辑）。
  // 正文选择器只取评论正文节点，天然剥离作者/时间/点赞等元数据。

  function collectTexts(nodes, scope) {
    const out = [];
    const seen = new Set();
    let total = 0;
    for (const node of nodes) {
      if (out.length >= MAX_COMMENTS || total >= MAX_TEXT_LENGTH) break;
      if (!node || isHidden(node, scope)) continue;
      const text = String(node.innerText || node.textContent || '')
        .replace(/ /g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim();
      const key = text.normalize('NFKC').toLowerCase();
      if (!text || seen.has(key)) continue;
      const value = text.slice(0, Math.min(MAX_COMMENT_LENGTH, MAX_TEXT_LENGTH - total));
      out.push(value);
      seen.add(key);
      total += value.length;
    }
    return out;
  }

  function queryAllDeep(root, selector) {
    const out = [];
    const visited = new Set();
    const visit = (node) => {
      if (!node || visited.has(node)) return;
      visited.add(node);
      if (node.nodeType !== 1 && node.nodeType !== 11 && node.nodeType !== 9) {
        // 只处理元素/ShadowRoot/Document
      }
      if (node.querySelectorAll) {
        try { out.push(...node.querySelectorAll(selector)); } catch {}
      }
      // 遍历子元素；遇到 open shadow root 就进去
      const children = node.children ? [...node.children] : [];
      for (const child of children) {
        visit(child);
        if (child.shadowRoot) visit(child.shadowRoot);
      }
    };
    visit(root);
    return out;
  }

  // B 站新版评论区是 lit 组件套娃，自定义元素 __data 上挂了完整评论数据。
  // 主评论 bili-comment-renderer、楼中楼 bili-comment-reply-renderer，正文在 __data.content.message。
  // 这是 Bilibili-Evolved 等成熟方案采用的路径，比穿透多层 shadow DOM 可靠得多。
  function extractBiliLitData(root) {
    // 定点从 bili-comments 容器开始（不扫全页面，性能关键）
    const containers = [];
    if (root.querySelectorAll) containers.push(...root.querySelectorAll('bili-comments'));
    if (!containers.length && (root.tagName || '').toLowerCase() === 'bili-comments') containers.push(root);
    if (!containers.length) return [];

    const items = []; // {text, like, isReply}
    const seen = new Set();
    let total = 0;
    let budget = 4000; // 遍历节点数上限，防卡死
    const visit = (node) => {
      if (!node || budget-- <= 0) return;
      if (total >= MAX_TEXT_LENGTH) return;
      const tag = (node.tagName || '').toLowerCase();
      const isMain = tag === 'bili-comment-renderer';
      const isReply = tag === 'bili-comment-reply-renderer';
      if ((isMain || isReply) && node.__data) {
        const d = node.__data;
        const msg = d?.content?.message;
        if (typeof msg === 'string' && msg.trim()) {
          const text = msg.replace(/ /g, ' ').replace(/[ \t]+/g, ' ').trim();
          const key = text.normalize('NFKC').toLowerCase();
          if (text && !seen.has(key)) {
            const value = text.slice(0, Math.min(MAX_COMMENT_LENGTH, MAX_TEXT_LENGTH - total));
            items.push({ text: value, like: Number(d.like) || 0, isReply, rcount: Number(d.rcount) || 0 });
            seen.add(key);
            total += value.length;
          }
        }
      }
      // 优先沿 shadow root 深入（lit 组件套娃），再普通子元素
      if (node.shadowRoot) {
        for (const child of [...(node.shadowRoot.children || [])]) visit(child);
      }
      for (const child of [...(node.children || [])]) visit(child);
    };
    for (const c of containers) {
      if (c.shadowRoot) for (const child of [...(c.shadowRoot.children || [])]) visit(child);
      for (const child of [...(c.children || [])]) visit(child);
    }
    if (!items.length) return [];
    // 高赞优先：主楼按点赞降序，楼中楼也按点赞降序排在主楼后（保留阅读层次）
    const mains = items.filter(i => !i.isReply).sort((a, b) => b.like - a.like);
    const replies = items.filter(i => i.isReply).sort((a, b) => b.like - a.like);
    const ordered = [...mains, ...replies].slice(0, MAX_COMMENTS);
    return ordered.map(i => i.text);
  }

  // 穿透 shadow DOM 读取某选择器元素的 innerText（高效递归，不用 querySelectorAll('*')）
  function deepTextShadow(root, selector) {
    const els = [];
    const visited = new Set();
    const visit = (node) => {
      if (!node || visited.has(node)) return;
      visited.add(node);
      if (node.querySelectorAll) {
        try { els.push(...node.querySelectorAll(selector)); } catch {}
      }
      const children = node.children ? [...node.children] : [];
      for (const child of children) {
        visit(child);
        if (child.shadowRoot) visit(child.shadowRoot);
      }
    };
    visit(root);
    return collectTexts(els, root);
  }

  function platformExtract(root) {
    const search = (sel) => [...root.querySelectorAll(sel)];
    const deep = (sel) => queryAllDeep(root, sel);
    // 结构特征检测（不依赖 hostname，测试与真实环境一致，也覆盖弹层场景）。
    // 每个平台：存在足够数量的正文节点即认为命中，直接精准提取。

    // ---- 小红书：根评论 .parent-comment 与跟评 .comment-item-sub，正文 .content .note-text ----
    // （选择器核对自小红书真实运行时 DOM）
    const xhs = search('.comments-container .parent-comment .content .note-text, .comments-container .comment-item-sub .note-text, .parent-comment .content .note-text, .comment-item-sub .note-text');
    if (xhs.length) return collectTexts(xhs, root);

    // ---- B 站新版评论区：lit 组件 __data 直接含完整评论文本（content.message），最可靠 ----
    // 主评论 bili-comment-renderer / 楼中楼 bili-comment-reply-renderer 的 __data.content.message
    const biliViaData = extractBiliLitData(root);
    if (biliViaData.length) return biliViaData;
    // 兜底：穿透 shadow DOM 读 bili-rich-text 的文本；再兜底旧版 .reply-content
    const biliShadow = deepTextShadow(root, 'bili-rich-text');
    if (biliShadow.length) return biliShadow;
    const biliLegacy = search('.reply-content, .sub-reply-content, .root-reply-content');
    if (biliLegacy.length) return collectTexts(biliLegacy, root);

    // ---- 知乎：.CommentItemV2 内的 .CommentContent ----
    const zhihu = search('.CommentItemV2 .CommentContent, .CommentContent');
    if (zhihu.length) return collectTexts(zhihu, root);

    // ---- 微博：评论列表内的 .txt ----
    const weibo = search('.list_box .txt, .comment_list .txt');
    if (weibo.length) return collectTexts(weibo, root);

    // ---- 微信公众号：留言区 ----
    const weixin = search('.comment__content, .discussion_item_content, .comment_content, .js_comment_content');
    if (weixin.length) return collectTexts(weixin, root);

    return [];
  }

  function extractComments(root) {
    if (!root?.querySelectorAll) return [];
    // 平台专用优先：命中即返回（更准、更全）
    const platform = platformExtract(root);
    if (platform.length) return platform;

    const nodes = [];
    const visit = (node) => {
      if (node.nodeType === 1) nodes.push(node);
      for (const child of node.children || []) visit(child);
      if (node.shadowRoot) visit(node.shadowRoot);
    };
    visit(root);
    const primary = nodes.filter((node) => {
      if (isHidden(node, root) || node.matches?.('button, input, textarea, select, [role="button"]')) return false;
      return isItem(node);
    });
    const structured = [];
    if (!primary.length) {
      const containers = nodes.filter((node) => !isHidden(node, root) && isCommentContainer(node));
      const headings = nodes.filter(isCommentHeading);
      for (const heading of headings) {
        const following = [];
        for (let sibling = heading.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
          if (!isHidden(sibling, root) && !isControl(sibling)) following.push(sibling);
        }
        const followingGroup = repeatedGroup(following);
        if (followingGroup.length) structured.push(...followingGroup);
        else if (heading.nextElementSibling) containers.push(heading.nextElementSibling);
        const parent = heading.parentElement;
        if (parent && ['SECTION', 'ASIDE', 'UL', 'OL'].includes(parent.tagName)) containers.push(parent);
      }
      for (const container of new Set(containers)) structured.push(...findStructuredItems(container));
    }
    const content = nodes.filter((node) => !isHidden(node, root) && isContent(node));
    const candidates = primary.length ? primary : [...structured, ...content];
    const comments = [];
    const seen = new Set();
    let totalLength = 0;

    for (const node of candidates) {
      if (comments.length >= MAX_COMMENTS || totalLength >= MAX_TEXT_LENGTH) break;
      const text = extractText(node);
      const key = text.normalize('NFKC').toLowerCase();
      if (!text || seen.has(key)) continue;
      const value = text.slice(0, Math.min(MAX_COMMENT_LENGTH, MAX_TEXT_LENGTH - totalLength));
      comments.push(value);
      seen.add(key);
      totalLength += value.length;
    }
    return comments;
  }

  globalThis.CatchCommentExtractor = Object.freeze({ extractComments, filterUsefulComments });
})();
