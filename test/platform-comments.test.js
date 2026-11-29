import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

await import('../extension/commentExtractor.js');
const extractComments = globalThis.CatchCommentExtractor?.extractComments;

test('platform extraction: xiaohongshu parent-comment .content .note-text', () => {
  const { document } = parseHTML(`
    <div class="comments-container">
      <div class="parent-comment" data-id="c1">
        <div class="author"><span class="name">用户A</span></div>
        <div class="content"><div class="note-text">这个配色真的好看，已收藏！</div></div>
        <div class="info"><span class="date">昨天 12:00</span><div class="interactions"><span class="like"><span class="count">12</span></span></div></div>
        <div class="reply-container">
          <div class="comment-item-sub">
            <div class="content"><div class="note-text">同问，蹲一个回复</div></div>
          </div>
        </div>
      </div>
      <div class="parent-comment" data-id="c2">
        <div class="author"><span class="name">用户B</span></div>
        <div class="content"><div class="note-text">请问用什么工具生成的？</div></div>
      </div>
    </div>`);
  const comments = extractComments(document);
  assert.equal(comments.length, 3);
  assert.ok(comments.some(c=>c.includes('配色真的好看')));
  assert.ok(comments.some(c=>c.includes('用什么工具')));
  assert.ok(comments.some(c=>c.includes('蹲一个回复')));
  assert.ok(comments.every(c=>!c.includes('用户A') && !c.includes('昨天') && !c.includes('12')));
});

test('platform extraction: zhihu CommentItemV2 .CommentContent', () => {
  const { document } = parseHTML(`
    <div class="css-1sj7glq-wrap">
      <div class="CommentItemV2">
        <div class="css-1qj0xmv">用户X</div>
        <div class="CommentContent">这个思路在工程上很难落地。</div>
      </div>
      <div class="CommentItemV2">
        <div class="CommentContent">不同意，我们团队就是这么做的。</div>
      </div>
    </div>`);
  const comments = extractComments(document);
  assert.equal(comments.length, 2);
  assert.ok(comments.some(c=>c.includes('很难落地')));
  assert.ok(comments.some(c=>c.includes('我们团队')));
});

test('platform extraction: weibo list_box .txt', () => {
  const { document } = parseHTML(`
    <div class="list_box">
      <div class="item"><span class="txt">前排围观，这个分析很到位</span></div>
      <div class="item"><span class="txt">转发比评论更有用系列</span></div>
    </div>`);
  const comments = extractComments(document);
  assert.equal(comments.length, 2);
  assert.ok(comments.some(c=>c.includes('分析很到位')));
});

test('platform extraction: weixin mp comment content', () => {
  const { document } = parseHTML(`
    <div class="comment_box">
      <div class="comment__item"><div class="comment__content">写得太好了，受教</div></div>
      <div class="comment__item"><div class="comment__content">能不能展开讲讲第三点</div></div>
    </div>`);
  const comments = extractComments(document);
  assert.equal(comments.length, 2);
  assert.ok(comments.some(c=>c.includes('受教')));
});
