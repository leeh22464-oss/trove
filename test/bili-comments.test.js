import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

await import('../extension/commentExtractor.js');
const extractComments = globalThis.CatchCommentExtractor?.extractComments;

test('platform extraction: bilibili lit __data content.message', () => {
  const { document } = parseHTML(`
    <div class="video-desc">视频介绍不能混入</div>
    <bili-comments></bili-comments>`);
  // 模拟 lit 组件：bili-comment-thread-renderer 内含 renderer，__data 挂评论
  const root = document.querySelector('bili-comments').attachShadow({mode:'open'});
  root.innerHTML = '<bili-comment-thread-renderer></bili-comment-thread-renderer><bili-comment-thread-renderer></bili-comment-thread-renderer>';
  const threads = root.querySelectorAll('bili-comment-thread-renderer');
  // 每个 thread shadow 里一个 renderer，renderer 上挂 __data
  const msgs = ['这条视频讲得很清楚，收藏了', '请问 up 用的什么剪辑软件？'];
  threads.forEach((t, i) => {
    const ts = t.attachShadow({mode:'open'});
    ts.innerHTML = '<bili-comment-renderer></bili-comment-renderer>';
    const r = ts.querySelector('bili-comment-renderer');
    r.__data = { content: { message: msgs[i] }, member: { uname: '用户'+i } };
  });
  const comments = extractComments(document);
  assert.equal(comments.length, 2);
  assert.ok(comments.some(c=>c.includes('讲得很清楚')));
  assert.ok(comments.some(c=>c.includes('剪辑软件')));
  assert.ok(comments.every(c=>!c.includes('视频介绍') && !c.includes('用户')));
});

test('platform extraction: bilibili reply-renderer 楼中楼 __data', () => {
  const { document } = parseHTML('<bili-comments></bili-comments>');
  const root = document.querySelector('bili-comments').attachShadow({mode:'open'});
  root.innerHTML = '<bili-comment-renderer></bili-comment-renderer><bili-comment-reply-renderer></bili-comment-reply-renderer>';
  const main = root.querySelector('bili-comment-renderer');
  main.__data = { content: { message: '主评论内容在这里' } };
  const sub = root.querySelector('bili-comment-reply-renderer');
  sub.__data = { content: { message: '楼中楼回复内容' } };
  const comments = extractComments(document);
  assert.equal(comments.length, 2);
  assert.ok(comments.some(c=>c.includes('主评论内容')));
  assert.ok(comments.some(c=>c.includes('楼中楼回复')));
});
