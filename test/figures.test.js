import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFigures } from '../src/figures.js';

const W = 1000, H = 1400;

test('parseFigures: 归一化坐标直接通过', () => {
  const raw = '[{"box":[0.1,0.2,0.9,0.5],"kind":"chart","caption":"架构图"}]';
  const r = parseFigures(raw, W, H);
  assert.equal(r.length, 1);
  assert.equal(r[0].kind, 'chart');
  assert.ok(Math.abs(r[0].x1 - 0.1) < 1e-6 && Math.abs(r[0].y2 - 0.5) < 1e-6);
});

test('parseFigures: 像素坐标自动除以宽高', () => {
  const raw = '[{"box":[100,280,900,700],"kind":"diagram","caption":"t"}]';
  const r = parseFigures(raw, W, H);
  assert.equal(r.length, 1);
  assert.ok(Math.abs(r[0].x1 - 0.1) < 1e-6 && Math.abs(r[0].y2 - 0.5) < 1e-6);
});

test('parseFigures: 剥 ```json 围栏', () => {
  const raw = '```json\n[{"box":[0.1,0.2,0.9,0.5],"kind":"chart"}]\n```';
  assert.equal(parseFigures(raw, W, H).length, 1);
});

test('parseFigures: 模型多话时定位 JSON 数组', () => {
  const raw = '这是分析结果：[{"box":[0.1,0.2,0.9,0.5],"kind":"diagram"}] 完毕';
  assert.equal(parseFigures(raw, W, H).length, 1);
});

test('parseFigures: 无效输入返回空数组', () => {
  for (const bad of ['', 'no json', '{not array}', '[]', null, '[{"box":"bad"}]', '[{"box":[0.9,0.9,0.1,0.1]}]']) {
    assert.equal(parseFigures(bad, W, H).length, 0, `input: ${bad}`);
  }
});

test('parseFigures: 过小区域被过滤', () => {
  const raw = '[{"box":[0.0,0.0,0.02,0.02],"kind":"chart"}]'; // 2%x2% 太小
  assert.equal(parseFigures(raw, W, H).length, 0);
});

test('parseFigures: 整图区域（接近100%）被过滤', () => {
  const raw = '[{"box":[0.0,0.0,0.99,0.99],"kind":"chart"}]';
  assert.equal(parseFigures(raw, W, H).length, 0);
});

test('parseFigures: 越界坐标钳制到 0-1', () => {
  const raw = '[{"box":[-0.5,0.2,1.5,0.5],"kind":"chart"}]';
  const r = parseFigures(raw, W, H);
  assert.equal(r.length, 1);
  assert.equal(r[0].x1, 0); assert.equal(r[0].x2, 1);
});

test('parseFigures: 单图最多 6 个区域', () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ box: [0.1, 0.05 * i + 0.01, 0.9, 0.05 * i + 0.03], kind: 'diagram' }));
  const r = parseFigures(JSON.stringify(many), W, H);
  assert.ok(r.length <= 6);
});
