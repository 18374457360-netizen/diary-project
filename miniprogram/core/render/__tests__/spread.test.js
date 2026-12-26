/**
 * ISSUE-06 验收单测 · spread（单页视图 / 双页视图 / 跨中缝连续性）
 *
 * 运行：node miniprogram/core/render/__tests__/spread.test.js
 *
 * 覆盖 ISSUE-06 验收：
 *   ① 一组双页正确渲染，左页文字续到右页、中缝处连续
 *   ② 5 种背景可切换
 *   ③ 四周 32rpx 留白、内容不贴边
 *   ④ 文字 / 元素 / 背景三层叠放顺序正确
 *   ⑤ 纸纹透明度 6%~10%
 *
 * 以及与 ISSUE-05 的接口约定：按 lines[] 逐行 nowrap 渲染，渲染层不自行折行。
 */

const { assert, test, note, finish } = require('./_harness.js');
const { layout } = require('../../layout/index.js');
const { resolvePageSpec } = require('../../layout/constants.js');
const { safeAreaOf, aabbSize } = require('../../layout/place.js');
const {
  RENDER_VERSION,
  LAYER_Z,
  LAYER_ORDER,
  SPINE,
  describeLayers,
  lineStyle,
  buildPageView,
  buildSpreadView,
  renderSpreads,
  checkContinuity,
} = require('../spread.js');
const { TEXTURE_OPACITY } = require('../background.js');

const TN = resolvePageSpec('TN');

const DEFAULT_STYLE = {
  fontFamily: 'system',
  fontSize: 28,
  lineHeight: 1.6,
  letterSpacing: 0,
  color: '#3A3734',
  align: 'left',
};

/** 构造 entry */
function makeEntry(opts) {
  const o = opts || {};
  return {
    _id: o._id || 'entry_1',
    date: o.date || '2026-12-24',
    styleId: o.styleId || 'style_default',
    textFlow: {
      defaultStyle: o.defaultStyle || DEFAULT_STYLE,
      blocks: o.blocks || [],
    },
    elements: o.elements || [],
    pageOverrides: o.pageOverrides || {},
  };
}

/** n 个汉字 */
function cjk(n) {
  return '字'.repeat(n);
}

/** 断言单页内容全部落在文本区（留白）内 */
function assertInsideContentBox(view, spec, label) {
  const left = spec.marginX;
  const top = spec.marginY;
  const right = spec.width - spec.marginX;
  const bottom = spec.height - spec.marginY;
  const EPS = 1e-6;

  view.lines.forEach((ln, i) => {
    const g = ln.geometry;
    assert.ok(g.x >= left - EPS, `${label} 第 ${i} 行左边界越界：${g.x} < ${left}`);
    assert.ok(g.y >= top - EPS, `${label} 第 ${i} 行上边界越界：${g.y} < ${top}`);
    assert.ok(g.x + g.width <= right + EPS, `${label} 第 ${i} 行右边界越界：${g.x + g.width} > ${right}`);
    assert.ok(g.y + g.height <= bottom + EPS, `${label} 第 ${i} 行下边界越界：${g.y + g.height} > ${bottom}`);
  });

  const safe = safeAreaOf(spec);
  view.elements.forEach((el, i) => {
    const g = el.geometry;
    const ab = aabbSize(g.w, g.h, g.rotate || 0);
    const cx = g.x + g.w / 2;
    const cy = g.y + g.h / 2;
    assert.ok(cx - ab.w / 2 >= safe.left - EPS, `${label} 元素 ${i} 左越界`);
    assert.ok(cy - ab.h / 2 >= safe.top - EPS, `${label} 元素 ${i} 上越界`);
    assert.ok(cx + ab.w / 2 <= safe.right + EPS, `${label} 元素 ${i} 右越界`);
    assert.ok(cy + ab.h / 2 <= safe.bottom + EPS, `${label} 元素 ${i} 下越界`);
  });
}

/* ───────── 常量与层序（验收④） ───────── */

test('RENDER_VERSION 为 render_v1', () => {
  assert.strictEqual(RENDER_VERSION, 'render_v1');
});

test('三层顺序为 背景 < 文字 < 元素，z 递增', () => {
  assert.deepStrictEqual(LAYER_ORDER, ['bg', 'text', 'element']);
  assert.ok(LAYER_Z.bg < LAYER_Z.text, '背景必须在文字之下');
  assert.ok(LAYER_Z.text < LAYER_Z.element, '文字必须在元素之下');
});

test('describeLayers 输出三层且顺序与 z 一致', () => {
  const layers = describeLayers();
  assert.strictEqual(layers.length, 3);
  assert.deepStrictEqual(layers.map((l) => l.key), ['bg', 'text', 'element']);
  assert.deepStrictEqual(layers.map((l) => l.z), [LAYER_Z.bg, LAYER_Z.text, LAYER_Z.element]);
});

test('书脊：20rpx 宽、炭灰虚线（PRD 9.4）', () => {
  assert.strictEqual(SPINE.width, 20);
  assert.strictEqual(SPINE.style, 'dashed');
  assert.ok(SPINE.color.includes('58,55,52'), `书脊应为炭灰：${SPINE.color}`);
});

/* ───────── 行样式（ISSUE-05 接口约定） ───────── */

test('lineStyle 必须写 white-space:nowrap（渲染层不自行折行）', () => {
  const css = lineStyle({ x: 32, y: 40, width: 280, height: 44.8, style: DEFAULT_STYLE });
  assert.ok(css.includes('white-space:nowrap'), `缺少 nowrap：${css}`);
});

test('lineStyle 含 left/top/height/line-height/font-size/color/letter-spacing', () => {
  const css = lineStyle({
    x: 32,
    y: 40,
    width: 280,
    height: 44.8,
    style: { fontSize: 28, lineHeight: 1.6, color: '#3A3734', letterSpacing: 2, align: 'left' },
  });
  assert.ok(css.includes('left:32rpx'), css);
  assert.ok(css.includes('top:40rpx'), css);
  assert.ok(css.includes('height:44.8rpx'), css);
  assert.ok(css.includes('line-height:44.8rpx'), css);
  assert.ok(css.includes('font-size:28rpx'), css);
  assert.ok(css.includes('color:#3A3734'), css);
  assert.ok(css.includes('letter-spacing:2rpx'), css);
});

test('lineStyle 不写 width：字宽表有 ±5% 偏差，写死宽度会裁掉文字', () => {
  const css = lineStyle({ x: 32, y: 40, width: 280, height: 44.8, style: DEFAULT_STYLE });
  assert.ok(!css.includes('width:'), `不应写 width：${css}`);
});

test('lineStyle 不写 text-align：x 已由引擎按对齐方式算好', () => {
  const css = lineStyle({ x: 32, y: 40, width: 280, height: 44.8, style: DEFAULT_STYLE });
  assert.ok(!css.includes('text-align'), `不应写 text-align：${css}`);
});

test('lineStyle 非法 color → 炭灰 #3A3734（禁纯黑）', () => {
  for (const bad of ['red', '#12', null, 42, undefined]) {
    const css = lineStyle({ x: 0, y: 0, width: 10, height: 10, style: { color: bad } });
    assert.ok(css.includes('color:#3A3734'), `输入 ${String(bad)} 应回炭灰：${css}`);
    assert.ok(!css.toLowerCase().includes('#000'), '不得出现纯黑');
  }
});

test('lineStyle 缺 style / 缺字段 → 兜底默认值，不抛错', () => {
  const css = lineStyle({});
  assert.ok(css.includes('font-size:28rpx'), css);
  assert.ok(css.includes('white-space:nowrap'), css);
  assert.ok(lineStyle(null).includes('left:0rpx'));
});

test('lineStyle 绝不出现纯黑', () => {
  const css = lineStyle({ x: 1, y: 1, width: 1, height: 1, style: { color: '#000000' } }).toLowerCase();
  assert.ok(!css.includes('#000'), `纯黑应被拦掉：${css}`);
});

/* ───────── 单页视图 ───────── */

test('文字页：lines 数量与引擎一致，每行都有 nowrap 样式与唯一 key', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(50) }] });
  const result = layout(entry, null, 'TN');
  const view = buildPageView(result.pages[0], entry, TN);
  assert.strictEqual(view.kind, 'text');
  assert.strictEqual(view.lines.length, result.pages[0].lines.length);
  const keys = view.lines.map((l) => l.key);
  assert.strictEqual(new Set(keys).size, keys.length, '行 key 必须唯一');
  assert.ok(view.lines.every((l) => l.style.includes('white-space:nowrap')));
});

test('文字页：elements 为空数组', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20) }] });
  const result = layout(entry, null, 'TN');
  const view = buildPageView(result.pages[0], entry, TN);
  assert.deepStrictEqual(view.elements, []);
});

test('媒体页：lines 为空、textRange 为 null、elements 非空', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(20) }],
    elements: [{ id: 'e1', type: 'image', x: 40, y: 60, w: 120, h: 90, fileId: 'cloud://a.jpg' }],
  });
  const result = layout(entry, null, 'TN');
  const media = result.pages.find((p) => p.kind === 'media');
  assert.ok(media, '应存在媒体页');
  const view = buildPageView(media, entry, TN);
  assert.strictEqual(view.kind, 'media');
  assert.deepStrictEqual(view.lines, []);
  assert.strictEqual(view.textRange, null);
  assert.strictEqual(view.elements.length, 1);
  assert.strictEqual(view.elements[0].component, 'element-image');
  assert.strictEqual(view.elements[0].payload.fileId, 'cloud://a.jpg');
});

test('页视图带页宽高与文本区（留白盒）', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20) }] });
  const result = layout(entry, null, 'TN');
  const view = buildPageView(result.pages[0], entry, TN);
  assert.strictEqual(view.width, TN.width);
  assert.strictEqual(view.height, TN.height);
  assert.deepStrictEqual(view.contentBox, {
    left: TN.marginX,
    top: TN.marginY,
    width: TN.textWidth,
    height: TN.textHeight,
  });
});

test('页视图携带 layers 三层', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20) }] });
  const result = layout(entry, null, 'TN');
  const view = buildPageView(result.pages[0], entry, TN);
  assert.deepStrictEqual(view.layers.map((l) => l.key), ['bg', 'text', 'element']);
});

test('页视图不修改入参，且可复现', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(40) }] });
  const result = layout(entry, null, 'TN');
  const page = result.pages[0];
  const snapshot = JSON.stringify(page);
  const a = buildPageView(page, entry, TN);
  const b = buildPageView(page, entry, TN);
  assert.strictEqual(JSON.stringify(page), snapshot, '不得修改入参');
  assert.deepStrictEqual(a, b);
});

/* ───────── 验收① 跨中缝连续 ───────── */

test('验收①：左页文字续到右页，中缝处连续（300 字 → 3 页）', () => {
  const text = cjk(300);
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text }] });
  const result = layout(entry, null, 'TN');
  assert.strictEqual(result.pages.length, 3);

  const spread = buildSpreadView(result, entry, 0);
  assert.strictEqual(spread.left.kind, 'text');
  assert.strictEqual(spread.right.kind, 'text');
  assert.strictEqual(spread.continuity.continuous, true, `中缝应连续：${spread.continuity.note}`);

  const leftLast = spread.left.lines[spread.left.lines.length - 1];
  const rightFirst = spread.right.lines[0];
  assert.strictEqual(leftLast.globalEnd, rightFirst.globalStart, '左页末行终点必须等于右页首行起点');
});

test('验收①：左右页行按序拼接等于原文，无丢字无重复', () => {
  const text = '今天去了公园，天气很好。'.repeat(20);
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text }] });
  const result = layout(entry, null, 'TN');
  const spread = buildSpreadView(result, entry, 0);
  const joined = spread.left.lines.concat(spread.right.lines).map((l) => l.text).join('');
  assert.strictEqual(joined, text);
});

test('验收①：多组双页之间也连续（20000 字 → 154 页 / 77 组）', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20000) }] });
  const result = layout(entry, null, 'TN');
  assert.strictEqual(result.pages.length, 154);

  const spreads = renderSpreads(result, entry);
  assert.strictEqual(spreads.length, 77);
  for (let i = 0; i < spreads.length; i++) {
    const s = spreads[i];
    if (s.left && s.right && s.left.kind === 'text' && s.right.kind === 'text') {
      assert.strictEqual(s.continuity.continuous, true, `第 ${i} 组中缝不连续`);
    }
    if (i > 0) {
      const prev = spreads[i - 1];
      const prevEnd = prev.right.lines[prev.right.lines.length - 1];
      const curStart = s.left.lines[0];
      assert.strictEqual(prevEnd.globalEnd, curStart.globalStart, `第 ${i - 1}→${i} 组之间不连续`);
    }
  }
});

test('checkContinuity：右页为媒体页时不判定连续', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(20) }],
    elements: [{ id: 'e1', type: 'image', x: 40, y: 60, w: 120, h: 90 }],
  });
  const result = layout(entry, null, 'TN');
  const textPage = result.pages[0];
  const mediaPage = result.pages[1];
  const c = checkContinuity(textPage, mediaPage);
  assert.strictEqual(c.continuous, null, '媒体页不参与文字连续性判定');
  assert.ok(c.note, '应给出说明');
});

test('checkContinuity：人为造出缺口时必须报不连续', () => {
  const left = { kind: 'text', lines: [{ globalEnd: 100 }] };
  const right = { kind: 'text', lines: [{ globalStart: 120 }] };
  const c = checkContinuity(left, right);
  assert.strictEqual(c.continuous, false);
  assert.strictEqual(c.leftEnd, 100);
  assert.strictEqual(c.rightStart, 120);
});

/* ───────── 验收② 5 类背景 ───────── */

test('验收②：5 类背景都能通过 pageOverrides 切到指定页', () => {
  const types = ['grid', 'line', 'kraft', 'plain', 'gradient'];
  for (const t of types) {
    const entry = makeEntry({
      blocks: [{ id: 'b1', type: 'p', text: cjk(20) }],
      pageOverrides: { 0: { gridType: t } },
    });
    const result = layout(entry, null, 'TN');
    const view = buildPageView(result.pages[0], entry, TN);
    assert.strictEqual(view.bg.type, t, `第 0 页应为 ${t}`);
    assert.ok(view.bgCss.includes('background-color'), `${t} 应产出 CSS`);
  }
});

test('验收②：不同页可各自不同背景', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(200) }],
    pageOverrides: { 0: { gridType: 'grid' }, 1: { gridType: 'kraft' } },
  });
  const result = layout(entry, null, 'TN');
  const v0 = buildPageView(result.pages[0], entry, TN);
  const v1 = buildPageView(result.pages[1], entry, TN);
  assert.strictEqual(v0.bg.type, 'grid');
  assert.strictEqual(v1.bg.type, 'kraft');
});

test('验收②：横线背景的 insetTop 等于 marginY（横线对齐正文首行）', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(20) }],
    pageOverrides: { 0: { gridType: 'line' } },
  });
  const result = layout(entry, null, 'TN');
  const view = buildPageView(result.pages[0], entry, TN);
  assert.strictEqual(view.bgInsetTop, TN.marginY);
});

/* ───────── 验收③ 留白 ───────── */

test('验收③：文字页所有行都在 32rpx 留白内，不贴边', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(500) }] });
  const result = layout(entry, null, 'TN');
  result.pages.forEach((p, i) => {
    const view = buildPageView(p, entry, TN);
    assertInsideContentBox(view, TN, `第 ${i} 页`);
  });
});

test('验收③：媒体页所有元素都在留白内，不贴边、不压中缝', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(20) }],
    elements: [
      { id: 'e1', type: 'image', x: 0, y: 0, w: 999, h: 999 },
      { id: 'e2', type: 'sticker', x: 300, y: 600, w: 200, h: 200, rotate: 30 },
      { id: 'e3', type: 'textbox', x: 40, y: 60, w: 120, h: 60, text: '气泡' },
    ],
  });
  const result = layout(entry, null, 'TN');
  result.pages
    .filter((p) => p.kind === 'media')
    .forEach((p, i) => {
      const view = buildPageView(p, entry, TN);
      assertInsideContentBox(view, TN, `媒体页 ${i}`);
    });
});

test('验收③：文字不足一页时不填充，末页 usedHeight 小于文本区高度', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(15) }] });
  const result = layout(entry, null, 'TN');
  assert.strictEqual(result.pages.length, 1);
  const view = buildPageView(result.pages[0], entry, TN);
  assert.ok(view.usedHeight < TN.textHeight, `不应填满：${view.usedHeight}`);
  assert.strictEqual(view.lines.length, 2, '15 字应 2 行');
});

/* ───────── 验收④ 叠放顺序 ───────── */

test('验收④：元素层内部按 zIndex 升序', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(20) }],
    elements: [
      { id: 'e1', type: 'image', x: 40, y: 60, w: 100, h: 100, zIndex: 5 },
      { id: 'e2', type: 'sticker', x: 60, y: 80, w: 80, h: 80, zIndex: 1 },
      { id: 'e3', type: 'textbox', x: 80, y: 100, w: 80, h: 40, zIndex: 3 },
    ],
  });
  const result = layout(entry, null, 'TN');
  const media = result.pages.find((p) => p.kind === 'media');
  const view = buildPageView(media, entry, TN);
  assert.deepStrictEqual(view.elements.map((e) => e.id), ['e2', 'e3', 'e1']);
});

test('验收④：文字页与媒体页分离，媒体页排在全部文字页之后（规则 4）', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(300) }],
    elements: [{ id: 'e1', type: 'image', x: 40, y: 60, w: 100, h: 100 }],
  });
  const result = layout(entry, null, 'TN');
  const kinds = result.pages.map((p) => p.kind);
  const firstMedia = kinds.indexOf('media');
  assert.ok(firstMedia > 0, '媒体页必须在文字页之后');
  assert.ok(kinds.slice(0, firstMedia).every((k) => k === 'text'));
});

/* ───────── 验收⑤ 纸纹 ───────── */

test('验收⑤：默认纸纹透明度在 6~10 之间', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20) }] });
  const result = layout(entry, null, 'TN');
  const view = buildPageView(result.pages[0], entry, TN);
  assert.ok(
    view.textureOpacity >= TEXTURE_OPACITY.min && view.textureOpacity <= TEXTURE_OPACITY.max,
    `纸纹透明度 ${view.textureOpacity} 越界`
  );
});

test('验收⑤：外部传入越界透明度被钳制', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20) }] });
  const result = layout(entry, null, 'TN');
  assert.strictEqual(buildPageView(result.pages[0], entry, TN, { textureOpacity: 25 }).textureOpacity, 10);
  assert.strictEqual(buildPageView(result.pages[0], entry, TN, { textureOpacity: 1 }).textureOpacity, 6);
  assert.strictEqual(buildPageView(result.pages[0], entry, TN, { textureOpacity: 'x' }).textureOpacity, 8);
});

/* ───────── 双页组装 ───────── */

test('双页：页宽高与书脊随视图输出', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20) }] });
  const result = layout(entry, null, 'TN');
  const s = buildSpreadView(result, entry, 0);
  assert.strictEqual(s.pageWidth, TN.width);
  assert.strictEqual(s.pageHeight, TN.height);
  assert.strictEqual(s.spine.width, 20);
  assert.strictEqual(s.total, 1);
});

test('双页：奇数页时末组右位为 null（不伪造空白页）', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(300) }] });
  const result = layout(entry, null, 'TN');
  assert.strictEqual(result.pages.length, 3);
  const spreads = renderSpreads(result, entry);
  assert.strictEqual(spreads.length, 2);
  assert.ok(spreads[0].left && spreads[0].right);
  assert.ok(spreads[1].left, '末组左位应有页');
  assert.strictEqual(spreads[1].right, null, '末组右位必须为 null');
});

test('双页：越界 spreadIndex 回 null 页位，不抛错', () => {
  const entry = makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20) }] });
  const result = layout(entry, null, 'TN');
  const s = buildSpreadView(result, entry, 99);
  assert.strictEqual(s.left, null);
  assert.strictEqual(s.right, null);
});

test('双页：空 entry（无文字无元素）→ renderSpreads 为空数组（规则 6）', () => {
  const entry = makeEntry({ blocks: [], elements: [] });
  const result = layout(entry, null, 'TN');
  assert.strictEqual(result.pages.length, 0);
  assert.deepStrictEqual(renderSpreads(result, entry), []);
});

test('双页：renderSpreads 不修改入参且可复现', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(200) }],
    elements: [{ id: 'e1', type: 'image', x: 40, y: 60, w: 100, h: 100 }],
  });
  const result = layout(entry, null, 'TN');
  const snapshot = JSON.stringify(result);
  const a = renderSpreads(result, entry);
  const b = renderSpreads(result, entry);
  assert.strictEqual(JSON.stringify(result), snapshot);
  assert.deepStrictEqual(a, b);
});

test('不支持的元素类型 → placeholder，不崩', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(20) }],
    elements: [{ id: 'e1', type: 'frame', x: 40, y: 60, w: 100, h: 100 }],
  });
  const result = layout(entry, null, 'TN');
  const media = result.pages.find((p) => p.kind === 'media');
  const view = buildPageView(media, entry, TN);
  assert.strictEqual(view.elements[0].placeholder, true);
  assert.strictEqual(view.elements[0].component, null);
});

note(`双页总宽 = ${TN.width * 2 + SPINE.width}rpx（页宽 ${TN.width} × 2 + 书脊 ${SPINE.width}）`);
note(`样例行样式：${lineStyle({ x: 32, y: 40, width: 280, height: 44.8, style: DEFAULT_STYLE })}`);

finish('ISSUE-06 spread');
