import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

await import('../extension/commentExtractor.js');
const extractComments = globalThis.CatchCommentExtractor?.extractComments;

test('platform extraction: bilibili 高赞评论排在前面', () => {
  const { document } = parseHTML('<bili-comments></bili-comments>');
  const root = document.querySelector('bili-comments').attachShadow({mode:'open'});
  // 三条主评论，点赞数乱序：低赞先渲染
  root.innerHTML = '<bili-comment-thread-renderer></bili-comment-thread-renderer><bili-comment-thread-renderer></bili-comment-thread-renderer><bili-comment-thread-renderer></bili-comment-thread-renderer>';
  const threads = root.querySelectorAll('bili-comment-thread-renderer');
  const data = [
    { msg: '低赞评论只有2赞', like: 2 },
    { msg: '高赞评论有500赞', like: 500 },
    { msg: '中等评论50赞', like: 50 },
  ];
  threads.forEach((t, i) => {
    const ts = t.attachShadow({mode:'open'});
    ts.innerHTML = '<bili-comment-renderer></bili-comment-renderer>';
    ts.querySelector('bili-comment-renderer').__data = { content: { message: data[i].msg }, like: data[i].like, member:{uname:'u'} };
  });
  const comments = extractComments(document);
  assert.equal(comments.length, 3);
  // 验证排序: 500赞在前, 然后50, 然后2
  assert.ok(comments[0].includes('500赞') || comments[0].includes('高赞评论'), '第一条应是高赞: '+comments[0]);
  assert.ok(comments[2].includes('低赞评论'), '最后一条应是低赞: '+comments[2]);
});
