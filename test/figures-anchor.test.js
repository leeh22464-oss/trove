import test from 'node:test';
import assert from 'node:assert/strict';
import { findAnchor } from '../src/figures.js';

const doc = ['## 背景','介绍。','','## 1. 怎么出题（可测）','','### 评测场景设计','内容。','','### 评测 Task Schema','内容。','','### 校准评测器','内容。','','### 具体例子——巡检任务优化','内容。','','## 5. Takeaway 与结语','内容。'].join('\n');

test('findAnchor: OCR 章节指纹匹配到正文标题', () => {
  // 2.3 评测 Task Schema → ### 评测 Task Schema
  const i = findAnchor(doc, '2.3 评测 Task Schema\n为每个场景补充Grader');
  assert.ok(i > 0);
  assert.equal(doc.slice(i, i+30).split('\n')[0].trim(), '### 评测 Task Schema');
});
test('findAnchor: 中文数字编号也匹配（五、→ ## 5.）', () => {
  const i = findAnchor(doc, '五、Takeaway与结语\n1.从业务任务出发');
  assert.equal(doc.slice(i).split('\n')[0].trim(), '## 5. Takeaway 与结语');
});
test('findAnchor: 巡检任务优化匹配到具体例子节', () => {
  const i = findAnchor(doc, '3.3具体例子一一巡检任务优化\n基于分层指标');
  assert.equal(doc.slice(i).split('\n')[0].trim(), '### 具体例子——巡检任务优化');
});
test('findAnchor: 无章节指纹的图不定位（封面/纯图）', () => {
  assert.equal(findAnchor(doc, '美团\n美团技术实践\n一些宣传语'), -1);
});
test('findAnchor: 无标题正文返回 -1', () => {
  assert.equal(findAnchor('一段没有标题的正文内容', '2.3 评测 Task Schema'), -1);
});
test('findAnchor: 空输入返回 -1', () => {
  assert.equal(findAnchor('', 'ocr'), -1);
  assert.equal(findAnchor(doc, ''), -1);
});
