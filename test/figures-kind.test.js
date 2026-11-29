import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFigures } from '../src/figures.js';
const W=1000,H=1400;
test('parseFigures: table 类型被跳过', () => {
  const raw='[{"box":[0.1,0.2,0.9,0.5],"kind":"table","caption":"表格"}]';
  assert.equal(parseFigures(raw,W,H).length,0);
});
test('parseFigures: code 类型被跳过', () => {
  const raw='[{"box":[0.1,0.2,0.9,0.5],"kind":"code","caption":"yaml"}]';
  assert.equal(parseFigures(raw,W,H).length,0);
});
test('parseFigures: diagram/chart/infographic/screenshot 保留', () => {
  for (const k of ['diagram','chart','infographic','screenshot']) {
    const raw=`[{"box":[0.1,0.2,0.9,0.5],"kind":"${k}","caption":"x"}]`;
    assert.equal(parseFigures(raw,W,H).length,1,`${k} 应保留`);
  }
});
test('parseFigures: 混合类型只留视觉类', () => {
  const raw='[{"box":[0.1,0.2,0.9,0.4],"kind":"table"},{"box":[0.1,0.5,0.9,0.8],"kind":"diagram","caption":"架构"}]';
  const r=parseFigures(raw,W,H);
  assert.equal(r.length,1);
  assert.equal(r[0].kind,'diagram');
});
test('parseFigures: kind 大小写不敏感', () => {
  const raw='[{"box":[0.1,0.2,0.9,0.5],"kind":"Table","caption":"t"}]';
  assert.equal(parseFigures(raw,W,H).length,0);
});
