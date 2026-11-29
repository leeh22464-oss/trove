import test from 'node:test';
import assert from 'node:assert/strict';
import { extractHtml, buildDiagramMessages, DIAGRAM_SYSTEM } from '../src/diagram.js';

test('extractHtml: 剥 markdown 围栏', () => {
  assert.equal(extractHtml('```html\n<html><body>x</body></html>\n```'), '<html><body>x</body></html>');
});
test('extractHtml: 去掉开头废话', () => {
  assert.equal(extractHtml('好的，这是图解：\n<!DOCTYPE html><html>x</html>'), '<!DOCTYPE html><html>x</html>');
});
test('extractHtml: 去掉结尾垃圾', () => {
  assert.equal(extractHtml('<html>x</html>希望对你有帮助'), '<html>x</html>');
});
test('extractHtml: 空输入不报错', () => {
  assert.equal(extractHtml(''), '');
  assert.equal(extractHtml(null), '');
});
test('buildDiagramMessages: 超长内容截断', () => {
  const long = 'x'.repeat(20000);
  const msgs = buildDiagramMessages('t', long);
  const user = msgs[1].content;
  assert.ok(user.includes('已截断'));
  assert.ok(user.length < 13000);
});
test('DIAGRAM_SYSTEM: prompt 轻量（CSS 服务端注入，不进 prompt）', () => {
  // 新架构：LLM 只输出 wrap 片段，CSS 由服务端注入。prompt 不含大段 CSS，体积小、生成快。
  assert.ok(DIAGRAM_SYSTEM.includes('.hl'));            // 跳色 class 规范
  assert.ok(DIAGRAM_SYSTEM.includes('loop-ring'));      // 视觉组件说明
  assert.ok(DIAGRAM_SYSTEM.includes('禁止 emoji'));     // 禁 emoji
  assert.ok(!DIAGRAM_SYSTEM.includes('--blue: #2a6fdb')); // CSS 不再内嵌进 prompt
  assert.ok(DIAGRAM_SYSTEM.length < 8000);              // prompt 保持轻量
});
test('wrapDiagram: 注入 CSS 拼成完整 HTML', async () => {
  const { wrapDiagram } = await import('../src/diagram.js');
  const full = wrapDiagram('<div class="wrap"><div class="hero"><h1>标题</h1></div></div>', '测试');
  assert.ok(full.startsWith('<!DOCTYPE'));
  assert.ok(full.includes('<style>'));                  // 注入了 CSS
  assert.ok(full.includes('--blue'));                   // 设计系统变量在最终 HTML 里
  assert.ok(full.includes('<div class="wrap">'));       // 保留 LLM 片段
});
test('wrapDiagram: 完整 HTML 输入也能抽取 wrap', async () => {
  const { wrapDiagram } = await import('../src/diagram.js');
  const full = wrapDiagram('<html><body><div class="wrap"><p>内容</p></div></body></html>', 't');
  assert.ok(full.includes('<div class="wrap"><p>内容</p></div>'));
});
