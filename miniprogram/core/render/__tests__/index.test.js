/**
 * ISSUE-06 验收单测 · index（渲染层统一入口）
 *
 * 运行：node miniprogram/core/render/__tests__/index.test.js
 *
 * 保证渲染层对外只有一个入口，组件与页面都从这里取能力，
 * 避免各处直接 require 内部模块导致依赖发散。
 */

const { assert, test, finish } = require('./_harness.js');
const render = require('../index.js');

test('导出 layout 之后的渲染主入口 renderSpreads / buildSpreadView / buildPageView', () => {
  assert.strictEqual(typeof render.renderSpreads, 'function');
  assert.strictEqual(typeof render.buildSpreadView, 'function');
  assert.strictEqual(typeof render.buildPageView, 'function');
});

test('导出版本号与层序常量', () => {
  assert.strictEqual(render.RENDER_VERSION, 'render_v1');
  assert.deepStrictEqual(render.LAYER_ORDER, ['bg', 'text', 'element']);
  assert.strictEqual(render.SPINE.width, 20);
});

test('导出背景能力（5 类 + CSS + 纸纹钳制）', () => {
  assert.deepStrictEqual(render.BG_TYPES, ['grid', 'line', 'kraft', 'plain', 'gradient']);
  assert.strictEqual(typeof render.resolveBackground, 'function');
  assert.strictEqual(typeof render.backgroundCss, 'function');
  assert.strictEqual(typeof render.clampTextureOpacity, 'function');
});

test('导出元素能力（组件路由 + 视图 + 排序 + 时长）', () => {
  assert.strictEqual(typeof render.resolveElementComponent, 'function');
  assert.strictEqual(typeof render.buildElementViews, 'function');
  assert.strictEqual(typeof render.sortByZIndex, 'function');
  assert.strictEqual(typeof render.formatDuration, 'function');
  assert.strictEqual(render.ELEMENT_COMPONENTS.image, 'element-image');
});

test('导出连续性校验与行样式', () => {
  assert.strictEqual(typeof render.checkContinuity, 'function');
  assert.strictEqual(typeof render.lineStyle, 'function');
  assert.strictEqual(typeof render.describeLayers, 'function');
});

test('入口不依赖 wx.*（Node 里可直接 require，已由本测试证明）', () => {
  assert.strictEqual(typeof global.wx, 'undefined', '测试环境不应存在 wx');
  assert.ok(render, '入口可正常加载');
});

finish('ISSUE-06 render index');
