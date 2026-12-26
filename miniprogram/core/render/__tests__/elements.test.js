/**
 * ISSUE-06 验收单测 · elements（元素视图、组件路由与内联样式）
 *
 * 运行：node miniprogram/core/render/__tests__/elements.test.js
 *
 * 覆盖：
 *   - ISSUE-06 涉及组件：element-image / element-video / element-audio /
 *     element-sticker / element-textbox 的路由
 *   - 验收③ 元素一律渲染在单页留白内（几何由布局引擎收敛，渲染层不得二次放大）
 *   - 验收④ 元素层内部按 zIndex 稳定排序
 *   - 数据结构：elements[].type 共 9 种，未支持的类型必须走占位而不是崩溃
 */

const { assert, test, note, finish } = require('./_harness.js');
const {
  ELEMENT_COMPONENTS,
  SUPPORTED_TYPES,
  resolveElementComponent,
  buildElementView,
  buildElementViews,
  sortByZIndex,
  elementStyle,
  formatDuration,
  normalizeWaveform,
  waveformBars,
} = require('../elements.js');

/** 构造布局引擎产出的 box */
function box(id, opts) {
  return Object.assign(
    {
      id,
      type: 'image',
      x: 40,
      y: 60,
      w: 120,
      h: 90,
      rotate: 0,
      zIndex: 0,
      opacity: 1,
      flipX: false,
      adjusted: false,
      strategy: 'none',
    },
    opts || {}
  );
}

/** 构造原始元素 payload（entry.elements 里的一项） */
function payload(id, opts) {
  return Object.assign({ id, type: 'image' }, opts || {});
}

/** 从 style 串里取某个属性的值 */
function prop(style, name) {
  const m = new RegExp(`(?:^|;)${name}:([^;]*)`).exec(style);
  return m ? m[1] : null;
}

/* ───────── 组件路由 ───────── */

test('5 类组件齐备：image/video/audio/sticker/textbox', () => {
  assert.strictEqual(ELEMENT_COMPONENTS.image, 'element-image');
  assert.strictEqual(ELEMENT_COMPONENTS.video, 'element-video');
  assert.strictEqual(ELEMENT_COMPONENTS.audio, 'element-audio');
  assert.strictEqual(ELEMENT_COMPONENTS.sticker, 'element-sticker');
  assert.strictEqual(ELEMENT_COMPONENTS.textbox, 'element-textbox');
});

test('systemSticker 复用 element-sticker', () => {
  assert.strictEqual(resolveElementComponent('systemSticker').component, 'element-sticker');
  assert.strictEqual(resolveElementComponent('systemSticker').supported, true);
});

test('SUPPORTED_TYPES 恰好是 6 个（5 组件 + systemSticker）', () => {
  assert.deepStrictEqual(
    SUPPORTED_TYPES.slice().sort(),
    ['audio', 'image', 'sticker', 'systemSticker', 'textbox', 'video']
  );
});

test('frame / divider / dateStamp 不在本轮范围 → supported false + 原因', () => {
  for (const t of ['frame', 'divider', 'dateStamp']) {
    const r = resolveElementComponent(t);
    assert.strictEqual(r.supported, false, `${t} 不应标为已支持`);
    assert.strictEqual(r.component, null);
    assert.ok(r.reason && r.reason.length > 0, `${t} 应给出原因`);
  }
});

test('未知 / 非法 type → supported false，不抛错', () => {
  for (const t of ['unknown', '', null, undefined, 42, {}]) {
    const r = resolveElementComponent(t);
    assert.strictEqual(r.supported, false);
    assert.strictEqual(r.component, null);
  }
});

/* ───────── 单个元素视图 ───────── */

test('几何原样透传：渲染层不得二次改写布局引擎收敛后的 box', () => {
  const b = box('e1', { x: 32, y: 40, w: 200, h: 150 });
  const v = buildElementView(b, payload('e1'));
  assert.strictEqual(v.geometry.x, 32);
  assert.strictEqual(v.geometry.y, 40);
  assert.strictEqual(v.geometry.w, 200);
  assert.strictEqual(v.geometry.h, 150);
});

test('style 串含 left/top/width/height，单位 rpx', () => {
  const v = buildElementView(box('e1', { x: 32, y: 40, w: 200, h: 150 }), payload('e1'));
  assert.strictEqual(prop(v.style, 'left'), '32rpx');
  assert.strictEqual(prop(v.style, 'top'), '40rpx');
  assert.strictEqual(prop(v.style, 'width'), '200rpx');
  assert.strictEqual(prop(v.style, 'height'), '150rpx');
});

test('rotate 写入 transform；rotate=0 时不写 transform', () => {
  const rotated = buildElementView(box('e1', { rotate: -8 }), payload('e1'));
  assert.ok(rotated.style.includes('rotate(-8deg)'), `应含旋转：${rotated.style}`);
  const flat = buildElementView(box('e1', { rotate: 0 }), payload('e1'));
  assert.ok(!flat.style.includes('rotate('), `rotate=0 不应写 transform：${flat.style}`);
});

test('flipX → 追加 scaleX(-1)', () => {
  const v = buildElementView(box('e1', { flipX: true }), payload('e1'));
  assert.ok(v.style.includes('scaleX(-1)'), `应含翻转：${v.style}`);
  assert.strictEqual(v.geometry.flipX, true);
});

test('opacity 钳制到 [0, 1]，非数字回 1', () => {
  assert.strictEqual(buildElementView(box('e1', { opacity: 0.5 }), payload('e1')).geometry.opacity, 0.5);
  assert.strictEqual(buildElementView(box('e1', { opacity: 2 }), payload('e1')).geometry.opacity, 1);
  assert.strictEqual(buildElementView(box('e1', { opacity: -1 }), payload('e1')).geometry.opacity, 0);
  assert.strictEqual(buildElementView(box('e1', { opacity: 'x' }), payload('e1')).geometry.opacity, 1);
  assert.strictEqual(prop(buildElementView(box('e1', { opacity: 0.5 }), payload('e1')).style, 'opacity'), '0.5');
});

test('zIndex 非数字 → 0，并写入 style', () => {
  const v = buildElementView(box('e1', { zIndex: 'x' }), payload('e1'));
  assert.strictEqual(v.geometry.zIndex, 0);
  assert.strictEqual(prop(v.style, 'z-index'), '0');
});

test('adjusted / strategy 透传，供渲染层加调试标记', () => {
  const v = buildElementView(box('e1', { adjusted: true, strategy: 'scale' }), payload('e1'));
  assert.strictEqual(v.adjusted, true);
  assert.strictEqual(v.strategy, 'scale');
});

test('crop 透传；无 crop 时为 null', () => {
  const withCrop = buildElementView(
    box('e1', { type: 'sticker', crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.5 } }),
    payload('e1', { type: 'sticker' })
  );
  assert.deepStrictEqual(withCrop.crop, { x: 0.1, y: 0.2, w: 0.5, h: 0.5 });
  assert.strictEqual(buildElementView(box('e2'), payload('e2')).crop, null);
});

test('不支持的类型 → placeholder true、component null，但仍保留几何', () => {
  const v = buildElementView(box('e1', { type: 'frame' }), payload('e1', { type: 'frame' }));
  assert.strictEqual(v.supported, false);
  assert.strictEqual(v.component, null);
  assert.strictEqual(v.placeholder, true);
  assert.strictEqual(v.geometry.w, 120);
});

test('id 缺失时用 box.id，都没有则给稳定兜底 id', () => {
  const v = buildElementView(box(null), null);
  assert.ok(typeof v.id === 'string' && v.id.length > 0, '必须给出非空 id');
});

/* ───────── payload 白名单 ───────── */

test('payload 只保留白名单字段，脏字段不外泄', () => {
  const v = buildElementView(
    box('e1'),
    payload('e1', {
      fileId: 'cloud://a.jpg',
      thumbFileId: 'cloud://a_thumb.webp',
      naturalW: 3024,
      naturalH: 4032,
      secretToken: 'SHOULD_NOT_LEAK',
      _internal: { x: 1 },
    })
  );
  assert.strictEqual(v.payload.fileId, 'cloud://a.jpg');
  assert.strictEqual(v.payload.thumbFileId, 'cloud://a_thumb.webp');
  assert.strictEqual(v.payload.naturalW, 3024);
  assert.strictEqual(v.payload.secretToken, undefined, '脏字段不应进入视图');
  assert.strictEqual(v.payload._internal, undefined);
});

test('payload 缺失（box 找不到原始元素）→ 空 payload，不崩', () => {
  const v = buildElementView(box('e1'), undefined);
  assert.strictEqual(v.payload.fileId, null);
  assert.strictEqual(v.payload.text, null);
  assert.ok(Array.isArray(v.payload.waveform));
});

test('textbox 的 text / bubbleStyle 透传', () => {
  const v = buildElementView(
    box('e1', { type: 'textbox' }),
    payload('e1', { type: 'textbox', text: '今天超开心', bubbleStyle: 'speech' })
  );
  assert.strictEqual(v.component, 'element-textbox');
  assert.strictEqual(v.payload.text, '今天超开心');
  assert.strictEqual(v.payload.bubbleStyle, 'speech');
});

test('annotations 透传为数组', () => {
  const ann = [{ id: 'a1', text: '超好吃！', x: 20, y: 30, fontSize: 24, color: '#FFFFFF', opacity: 0.9, rotate: -8 }];
  const v = buildElementView(box('e1'), payload('e1', { annotations: ann }));
  assert.strictEqual(v.payload.annotations.length, 1);
  assert.strictEqual(v.payload.annotations[0].text, '超好吃！');
});

test('不修改入参（box 与 payload）', () => {
  const b = box('e1', { rotate: 10 });
  const p = payload('e1', { fileId: 'cloud://a.jpg', waveform: [0.2, 0.5] });
  const bs = JSON.stringify(b);
  const ps = JSON.stringify(p);
  buildElementView(b, p);
  assert.strictEqual(JSON.stringify(b), bs);
  assert.strictEqual(JSON.stringify(p), ps);
});

/* ───────── 时长与波形 ───────── */

test('formatDuration：m:ss 格式', () => {
  assert.strictEqual(formatDuration(0), '0:00');
  assert.strictEqual(formatDuration(9), '0:09');
  assert.strictEqual(formatDuration(42), '0:42');
  assert.strictEqual(formatDuration(60), '1:00');
  assert.strictEqual(formatDuration(125), '2:05');
  assert.strictEqual(formatDuration(3599), '59:59');
});

test('formatDuration：非法值回 0:00，负数归零，小数向下取整', () => {
  for (const bad of [null, undefined, 'x', NaN, Infinity, -5, {}]) {
    assert.strictEqual(formatDuration(bad), '0:00', `输入 ${String(bad)} 应回 0:00`);
  }
  assert.strictEqual(formatDuration(42.9), '0:42');
});

test('normalizeWaveform：钳制到 [0,1]，非数组回空数组', () => {
  assert.deepStrictEqual(normalizeWaveform([0.2, 0.5, 1.6, -3]), [0.2, 0.5, 1, 0]);
  assert.deepStrictEqual(normalizeWaveform(null), []);
  assert.deepStrictEqual(normalizeWaveform('x'), []);
  assert.deepStrictEqual(normalizeWaveform([1, 'a', null, 0.5]), [1, 0, 0, 0.5]);
});

test('waveformBars：固定条数重采样，空波形也给出满条（最小高度）', () => {
  const bars = waveformBars([0.2, 0.5, 0.8, 0.4], 24);
  assert.strictEqual(bars.length, 24);
  assert.ok(bars.every((b) => b >= 0 && b <= 1), '条高必须在 [0,1]');
  const empty = waveformBars([], 24);
  assert.strictEqual(empty.length, 24);
  assert.ok(empty.every((b) => b > 0), '空波形也要给可见的最小条高');
});

test('audio 视图带 durationText 与 waveformBars', () => {
  const v = buildElementView(
    box('e1', { type: 'audio' }),
    payload('e1', { type: 'audio', duration: 42, waveform: [0.2, 0.5, 0.8, 0.4] })
  );
  assert.strictEqual(v.component, 'element-audio');
  assert.strictEqual(v.payload.durationText, '0:42');
  assert.strictEqual(v.payload.waveformBars.length, 24);
});

/* ───────── 排序与批量 ───────── */

test('sortByZIndex 升序且稳定（同 zIndex 保持原顺序）', () => {
  const list = [
    { id: 'a', zIndex: 2 },
    { id: 'b', zIndex: 0 },
    { id: 'c', zIndex: 2 },
    { id: 'd', zIndex: -1 },
    { id: 'e', zIndex: 0 },
  ];
  const sorted = sortByZIndex(list);
  assert.deepStrictEqual(sorted.map((x) => x.id), ['d', 'b', 'e', 'a', 'c']);
});

test('sortByZIndex 不修改入参，返回新数组', () => {
  const list = [{ id: 'a', zIndex: 2 }, { id: 'b', zIndex: 0 }];
  const sorted = sortByZIndex(list);
  assert.notStrictEqual(sorted, list);
  assert.deepStrictEqual(list.map((x) => x.id), ['a', 'b']);
});

test('sortByZIndex 非数组回空数组', () => {
  assert.deepStrictEqual(sortByZIndex(null), []);
  assert.deepStrictEqual(sortByZIndex('x'), []);
});

test('buildElementViews 按 id 合并 payload，并按 zIndex 升序输出', () => {
  const boxes = [
    box('e1', { type: 'image', zIndex: 5 }),
    box('e2', { type: 'video', zIndex: 1 }),
    box('e3', { type: 'textbox', zIndex: 3 }),
  ];
  const elements = [
    payload('e1', { fileId: 'cloud://1.jpg' }),
    payload('e2', { coverFileId: 'cloud://2.jpg', duration: 12 }),
    payload('e3', { text: '气泡' }),
  ];
  const views = buildElementViews(boxes, elements);
  assert.deepStrictEqual(views.map((v) => v.id), ['e2', 'e3', 'e1']);
  assert.strictEqual(views[0].payload.coverFileId, 'cloud://2.jpg');
  assert.strictEqual(views[2].payload.fileId, 'cloud://1.jpg');
});

test('buildElementViews：box 找不到 payload / payload 多余都不崩', () => {
  const views = buildElementViews([box('e1'), box('e2')], [payload('e9')]);
  assert.strictEqual(views.length, 2);
  assert.ok(views.every((v) => v.payload && typeof v.payload === 'object'));
});

test('buildElementViews：boxes 为空或非数组回空数组', () => {
  assert.deepStrictEqual(buildElementViews([], []), []);
  assert.deepStrictEqual(buildElementViews(null, null), []);
});

test('同一输入两次调用结果深度相等（可复现）', () => {
  const boxes = [box('e1', { type: 'audio', rotate: 5 }), box('e2', { zIndex: 2 })];
  const elements = [payload('e1', { type: 'audio', duration: 7, waveform: [0.1, 0.9] }), payload('e2')];
  assert.deepStrictEqual(buildElementViews(boxes, elements), buildElementViews(boxes, elements));
});

/* ───────── elementStyle 直接调用 ───────── */

test('elementStyle 传入非法几何 → 兜底为 0 尺寸，不抛错', () => {
  const css = elementStyle(null);
  assert.ok(css.includes('left:0rpx'));
  assert.ok(css.includes('width:0rpx'));
});

note(`不支持的类型：frame / divider / dateStamp（本轮走占位，后续 Issue 补齐）`);
note(`样例 style：${buildElementView(box('e1', { rotate: -8, flipX: true, opacity: 0.9, zIndex: 2 }), payload('e1')).style}`);

finish('ISSUE-06 elements');
