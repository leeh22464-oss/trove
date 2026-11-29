import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanOldFigures, findCaptionAnchor } from '../src/figures.js';

test('cleanOldFigures: 去掉「关键图示」节和其下图片行', () => {
  const doc = '正文一。\n\n## 关键图示\n\n![a](/api/assets/10/file)\n\n![b](/api/assets/11/file)\n\n## 标题\n正文二。';
  const r = cleanOldFigures(doc);
  assert.ok(!r.content.includes('关键图示'));
  assert.ok(!r.content.includes('/api/assets/10/file'));
  assert.ok(r.content.includes('正文二'));
  assert.ok(r.removedIds.has(10) && r.removedIds.has(11));
});
test('cleanOldFigures: 多个重复节都清掉', () => {
  const doc = '## 关键图示\n![a](/api/assets/1/file)\n## 关键图示\n![a](/api/assets/2/file)';
  const r = cleanOldFigures(doc);
  assert.ok(!r.content.includes('关键图示'));
  assert.equal(r.removedIds.size, 2);
});
test('cleanOldFigures: 不碰正文里手动插入的图片行', () => {
  const doc = '正文\n\n![我的手绘图](/api/assets/99/file)\n\n更多正文';
  const r = cleanOldFigures(doc);
  assert.ok(r.content.includes('/api/assets/99/file'));
  assert.ok(!r.removedIds.has(99));
});
test('findCaptionAnchor: caption 长词命中提示词行', () => {
  const doc = '前文\n提示词："生成一张光合作用流程图，一片叶子为主体"\n后文';
  const i = findCaptionAnchor(doc, '光合作用输入输出转化关系示意图');
  assert.ok(i > 0);
  assert.ok(doc.slice(i, i+30).includes('光合作用'));
});
test('findCaptionAnchor: 无匹配返回 -1', () => {
  assert.equal(findCaptionAnchor('完全无关的内容', '苏东坡印章设计'), -1);
});
