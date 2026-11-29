import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

await import('../extension/commentExtractor.js');
const extractComments = globalThis.CatchCommentExtractor?.extractComments;
const filterUsefulComments = globalThis.CatchCommentExtractor?.filterUsefulComments;

test('comment extraction isolates loaded comment items and removes action controls', () => {
  assert.equal(typeof extractComments, 'function', 'comment extractor should be available');
  const { document } = parseHTML(`
    <main>
      <article class="post-body">帖子正文不能混入评论。</article>
      <section class="comments-list">
        <article class="comment-item" data-comment-id="c1">
          <span class="author">小安：</span><p>这条评论很有帮助。</p><button>回复</button><a href="#reply">回复 · 2</a>
        </article>
        <article class="comment-item" data-comment-id="c2">
          <span class="author">Mika：</span><p>我也正需要这个。</p><button>点赞 12</button>
        </article>
      </section>
    </main>`);

  const comments = extractComments(document);

  assert.equal(comments.length, 2);
  assert.equal(comments[0], '这条评论很有帮助。');
  assert.doesNotMatch(comments[0], /回复/);
  assert.equal(comments[1], '我也正需要这个。');
  assert.doesNotMatch(comments[1], /点赞 12/);
  assert.ok(comments.every(comment => !comment.includes('帖子正文')));
});

test('comment extraction supports semantic comment markup and removes duplicate rendered copies', () => {
  assert.equal(typeof extractComments, 'function', 'comment extractor should be available');
  const { document } = parseHTML(`
    <section aria-label="Comments">
      <div role="comment" itemprop="comment"><span class="author">Sam:</span><p>Good point.</p></div>
      <div role="comment" itemprop="comment"><span class="author">Sam:</span><p>Good point.</p></div>
    </section>`);

  assert.deepEqual(extractComments(document), ['Good point.']);
});

test('comment extraction returns no results for a page with no recognizable comments', () => {
  assert.equal(typeof extractComments, 'function', 'comment extractor should be available');
  const { document } = parseHTML('<main><article class="post-body">普通网页正文。</article></main>');

  assert.deepEqual(extractComments(document), []);
});

test('comment extraction supports Chinese section and item class names', () => {
  const { document } = parseHTML(`
    <main>
      <article class="正文">文章正文不得混入。</article>
      <section class="评论区">
        <div class="评论-item"><span class="author">小周</span><p>这个办法真的有效。</p><button>回复</button></div>
        <div class="评论-item"><span class="author">小叶</span><p>求一下原文链接？</p></div>
      </section>
    </main>`);

  assert.deepEqual(extractComments(document), ['这个办法真的有效。', '求一下原文链接？']);
});

test('comment extraction finds repeated opaque rows only inside a labeled comment section', () => {
  const { document } = parseHTML(`
    <div role="dialog">
      <article class="post"><h1>帖子标题</h1><p>帖子正文不能混入评论。</p></article>
      <section aria-label="评论区">
        <div class="list-head">最新评论</div>
        <div class="x-7a1"><span class="author">阿青</span><p>这个结论有数据支持吗？</p></div>
        <div class="x-7a1"><span class="author">小明</span><p>我也想知道测试环境。</p></div>
      </section>
      <aside><div>推荐内容不能误认成评论。</div><div>下一篇推荐也不行。</div></aside>
    </div>`);

  assert.deepEqual(extractComments(document), [
    '这个结论有数据支持吗？',
    '我也想知道测试环境。',
  ]);
});

test('comment extraction uses a plain Chinese heading to scope following comment rows', () => {
  const { document } = parseHTML(`
    <main>
      <article>正文要留在评论区之外。</article>
      <div>全部评论（2）</div>
      <div class="opaque-row"><span class="author">小红：</span><p>这个解释清楚多了。</p></div>
      <div class="opaque-row"><span class="author">小蓝：</span><p>有代码示例吗？</p></div>
      <aside><div>推荐一</div><div>推荐二</div></aside>
    </main>`);

  assert.deepEqual(extractComments(document), [
    '这个解释清楚多了。',
    '有代码示例吗？',
  ]);
});

test('comment extraction removes structured metadata while preserving metadata words in the body', () => {
  const { document } = parseHTML(`
    <main>
      <article>页面正文不能混入。</article>
      <article class="comment-item">
        <span class="author">小林</span>
        <time datetime="2026-11-22T12:00:00Z">昨天 20:00</time>
        <span class="ip-location">IP属地：上海</span>
        <p>这句正文提到了点赞 12 次、IP属地，也讨论了回复功能。</p>
        <span class="like-count">点赞 12</span>
        <span class="reply-count">回复 2</span>
      </article>
    </main>`);

  assert.deepEqual(extractComments(document), [
    '这句正文提到了点赞 12 次、IP属地，也讨论了回复功能。',
  ]);
});

test('comment extraction keeps legacy Bilibili parent comments and sub replies separate', () => {
  const { document } = parseHTML(`
    <main>
      <article class="video-description">视频正文不能混入评论。</article>
      <div class="reply-list">
        <div class="reply-item">
          <a class="user-name">主评论用户</a>
          <p class="reply-content">主评论的独立正文。</p>
          <div class="reply-info">
            <span class="reply-time">2026-11-22 20:00</span>
            <span class="reply-location">IP属地：北京</span>
            <span class="reply-like">32</span>
            <span class="reply-btn">回复</span>
          </div>
          <div class="sub-reply-list">
            <div class="sub-reply-item">
              <a class="sub-user-name">子回复用户</a>
              <span class="sub-reply-content">子回复的独立正文。</span>
              <span class="reply-time">昨天</span>
              <span class="reply-like">4</span>
              <span class="reply-btn">回复</span>
            </div>
          </div>
        </div>
      </div>
    </main>`);

  assert.deepEqual(extractComments(document), [
    '主评论的独立正文。',
    '子回复的独立正文。',
  ]);
});

test('comment extraction reads Bilibili rich text through open shadow roots', () => {
  const { document } = parseHTML(`
    <main><article>视频介绍不能混入评论。</article><bili-comments></bili-comments></main>`);
  const commentsRoot = document.querySelector('bili-comments').attachShadow({ mode: 'open' });
  commentsRoot.innerHTML = '<bili-comment-renderer></bili-comment-renderer>';
  const rendererRoot = commentsRoot.querySelector('bili-comment-renderer').attachShadow({ mode: 'open' });
  rendererRoot.innerHTML = `
    <a id="user-name">影子用户</a>
    <bili-rich-text></bili-rich-text>
    <span id="pubdate">昨天 20:00</span>
    <span id="location">IP属地：广东</span>
    <span id="like">点赞 12</span>
    <span id="reply">回复 2</span>
    <bili-comment-renderer></bili-comment-renderer>`;
  rendererRoot.querySelector('bili-rich-text').attachShadow({ mode: 'open' }).innerHTML =
    '<p>Shadow 中的正文保留点赞 12 次和 IP属地这些词。</p>';
  const childRoot = rendererRoot.querySelector('bili-comment-renderer').attachShadow({ mode: 'open' });
  childRoot.innerHTML = '<a id="user-name">影子回复用户</a><bili-rich-text></bili-rich-text>';
  childRoot.querySelector('bili-rich-text').attachShadow({ mode: 'open' }).innerHTML =
    '<p>Shadow 中的子回复正文。</p>';

  assert.deepEqual(extractComments(document), [
    'Shadow 中的正文保留点赞 12 次和 IP属地这些词。',
    'Shadow 中的子回复正文。',
  ]);
});

test('comment cleanup removes low-information reactions but keeps short useful questions', () => {
  assert.equal(typeof filterUsefulComments, 'function', 'comment filter should be available');

  assert.deepEqual(filterUsefulComments([
    '小安：哈哈哈',
    'Mika：支持',
    '只看表情 👍👍',
    '42',
    '阿青：求链接？',
    '林：价格多少？',
    '这个方法让我少花了半小时。',
  ]), [
    '求链接？',
    '价格多少？',
    '这个方法让我少花了半小时。',
  ]);
});
