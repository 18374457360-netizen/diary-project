/**
 * ISSUE-05 验收单测 · place（元素落页与页内边界收敛）
 *
 * 运行：node miniprogram/core/layout/__tests__/place.test.js
 *
 * 覆盖 PRD 硬规则：
 *   - 规则 3：图片/视频/语音/贴纸/装饰 一律禁止跨页，仅完整展示于单页内
 *   - 规则 8：元素必须完整落在一面内，不跨两面、不压中缝、不骑缝
 *   - 6.6：单页元素上限 30；越界元素自动缩放/裁切吸附到页内
 *   - 6.6：文字跨页后媒体另起新页（由 index.js 组合，place 只管媒体页序列）
 */

const { assert, test, note, finish } = require('./_harness.js');
const { resolvePageSpec, ELEMENT_PER_PAGE_MAX, ELEMENT_MIN_SIZE, WARN } = require('../constants.js');
const { placeElements, clampElement, safeAreaOf, aabbSize } = require('../place.js');

const TN = resolvePageSpec('TN');
const A5 = resolvePageSpec('A5');

/** 构造元素 */
function el(id, opts) {
  return Object.assign(
    { id, type: 'image', x: 40, y: 60, w: 100, h: 100, rotate: 0, zIndex: 0 },
    opts || {}
  );
}

/** 断言 box 完整落在安全区内（旋转元素按 AABB 判定实际渲染范围） */
function assertInside(box, spec, label) {
  const s = safeAreaOf(spec);
  const ab = aabbSize(box.w, box.h, box.rotate || 0);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const left = cx - ab.w / 2;
  const right = cx + ab.w / 2;
  const top = cy - ab.h / 2;
  const bottom = cy + ab.h / 2;
  assert.ok(left >= s.left - 1e-6, `${label} 左边界越界：${left} < ${s.left}`);
  assert.ok(top >= s.top - 1e-6, `${label} 上边界越界：${top} < ${s.top}`);
  assert.ok(right <= s.right + 1e-6, `${label} 右边界越界：${right} > ${s.right}`);
  assert.ok(bottom <= s.bottom + 1e-6, `${label} 下边界越界：${bottom} > ${s.bottom}`);
}

/** 取某页的 box */
function boxesOf(result, pageIndex) {
  return result.pages[pageIndex].boxes;
}

console.log('\n=== ISSUE-05 place 单测 ===\n');

/* ───────── 安全区 ───────── */

test('safeAreaOf：TN 安全区 = 四周留白以内', () => {
  const s = safeAreaOf(TN);
  assert.strictEqual(s.left, 32);
  assert.strictEqual(s.top, 40);
  assert.strictEqual(s.right, 328);
  assert.strictEqual(s.bottom, 644);
  assert.strictEqual(s.width, 296);
  assert.strictEqual(s.height, 604);
});

test('safeAreaOf：A5 安全区随页高变化', () => {
  const s = safeAreaOf(A5);
  assert.strictEqual(s.bottom, 509 - 40);
  assert.strictEqual(s.height, 429);
});

/* ───────── 落页分配 ───────── */

test('无元素 → 0 个媒体页', () => {
  const r = placeElements([], TN);
  assert.strictEqual(r.pages.length, 0);
  assert.deepStrictEqual(r.warnings, []);
});

test('3 个自动元素 → 1 页，顺序保持', () => {
  const r = placeElements([el('e1'), el('e2'), el('e3')], TN);
  assert.strictEqual(r.pages.length, 1);
  assert.deepStrictEqual(r.pages[0].elementIds, ['e1', 'e2', 'e3']);
});

test('pageHint 指定页序号：元素落到指定页', () => {
  const r = placeElements([el('e1', { pageHint: 0 }), el('e2', { pageHint: 2 })], TN);
  assert.strictEqual(r.pages.length, 3, '应生成 3 页（0/1/2）');
  assert.deepStrictEqual(r.pages[0].elementIds, ['e1']);
  assert.deepStrictEqual(r.pages[1].elementIds, []);
  assert.deepStrictEqual(r.pages[2].elementIds, ['e2']);
});

test('pageHint 相同 → 同一页', () => {
  const r = placeElements([el('e1', { pageHint: 1 }), el('e2', { pageHint: 1 })], TN);
  assert.strictEqual(r.pages.length, 2);
  assert.deepStrictEqual(r.pages[1].elementIds, ['e1', 'e2']);
});

test('pageHint 顺序不影响页内顺序（按输入顺序稳定）', () => {
  const a = placeElements([el('e1', { pageHint: 0 }), el('e2', { pageHint: 0 })], TN);
  const b = placeElements([el('e2', { pageHint: 0 }), el('e1', { pageHint: 0 })], TN);
  assert.deepStrictEqual(a.pages[0].elementIds, ['e1', 'e2']);
  assert.deepStrictEqual(b.pages[0].elementIds, ['e2', 'e1']);
});

test('非法 pageHint（负数 / 非整数 / 非数字）按自动处理', () => {
  const r = placeElements(
    [el('e1', { pageHint: -1 }), el('e2', { pageHint: 1.5 }), el('e3', { pageHint: 'x' })],
    TN
  );
  assert.strictEqual(r.pages.length, 1, '应全部按自动装箱到 1 页');
  assert.strictEqual(r.pages[0].elementIds.length, 3);
});

test('自动元素填充已有页的剩余容量，不产生空页', () => {
  const r = placeElements([el('e1', { pageHint: 0 }), el('e2'), el('e3')], TN);
  assert.strictEqual(r.pages.length, 1, '自动元素应填进第 0 页');
  assert.deepStrictEqual(r.pages[0].elementIds, ['e1', 'e2', 'e3']);
});

/* ───────── 单页上限 30 ───────── */

test('30 个元素 → 1 页（正好达上限）', () => {
  const list = [];
  for (let i = 0; i < 30; i++) list.push(el(`e${i}`));
  const r = placeElements(list, TN);
  assert.strictEqual(r.pages.length, 1);
  assert.strictEqual(r.pages[0].elementIds.length, 30);
  assert.strictEqual(r.warnings.length, 0, '正好 30 不应告警');
});

test('31 个元素 → 2 页，并给出溢出告警', () => {
  const list = [];
  for (let i = 0; i < 31; i++) list.push(el(`e${i}`));
  const r = placeElements(list, TN);
  assert.strictEqual(r.pages.length, 2);
  assert.strictEqual(r.pages[0].elementIds.length, 30);
  assert.strictEqual(r.pages[1].elementIds.length, 1);
  assert.ok(
    r.warnings.some((w) => w.code === WARN.ELEMENT_PAGE_OVERFLOW),
    '应有 ELEMENT_PAGE_OVERFLOW 告警'
  );
});

test('70 个元素 → 3 页（30 + 30 + 10）', () => {
  const list = [];
  for (let i = 0; i < 70; i++) list.push(el(`e${i}`));
  const r = placeElements(list, TN);
  assert.strictEqual(r.pages.length, 3);
  assert.strictEqual(r.pages[0].elementIds.length, 30);
  assert.strictEqual(r.pages[1].elementIds.length, 30);
  assert.strictEqual(r.pages[2].elementIds.length, 10);
});

test('pageHint 页超上限 → 溢出到下一页并告警', () => {
  const list = [];
  for (let i = 0; i < 32; i++) list.push(el(`e${i}`, { pageHint: 0 }));
  const r = placeElements(list, TN);
  assert.strictEqual(r.pages[0].elementIds.length, 30);
  assert.strictEqual(r.pages[1].elementIds.length, 2);
  assert.ok(r.warnings.some((w) => w.code === WARN.ELEMENT_PAGE_OVERFLOW));
});

test('上限常量为 30', () => {
  assert.strictEqual(ELEMENT_PER_PAGE_MAX, 30);
});

/* ───────── 边界收敛：缩放 ───────── */

test('页内元素不调整', () => {
  const r = placeElements([el('e1', { x: 40, y: 60, w: 100, h: 100 })], TN);
  const b = boxesOf(r, 0)[0];
  assert.strictEqual(b.x, 40);
  assert.strictEqual(b.y, 60);
  assert.strictEqual(b.w, 100);
  assert.strictEqual(b.h, 100);
  assert.strictEqual(b.adjusted, false);
});

test('右侧越界 → 平移回安全区内（尺寸不变）', () => {
  const r = placeElements([el('e1', { x: 300, y: 60, w: 100, h: 100 })], TN);
  const b = boxesOf(r, 0)[0];
  assertInside(b, TN, '右侧越界');
  assert.strictEqual(b.w, 100, '尺寸不应变');
  assert.strictEqual(b.h, 100);
  assert.strictEqual(b.x + b.w, 328, '应贴到安全区右边界');
  assert.strictEqual(b.adjusted, true);
});

test('左侧越界 → 平移回安全区内', () => {
  const r = placeElements([el('e1', { x: -50, y: 60, w: 100, h: 100 })], TN);
  const b = boxesOf(r, 0)[0];
  assertInside(b, TN, '左侧越界');
  assert.strictEqual(b.x, 32);
  assert.strictEqual(b.w, 100);
});

test('下侧越界 → 平移回安全区内', () => {
  const r = placeElements([el('e1', { x: 40, y: 700, w: 100, h: 100 })], TN);
  const b = boxesOf(r, 0)[0];
  assertInside(b, TN, '下侧越界');
  assert.strictEqual(b.y + b.h, 644);
});

test('尺寸超过安全区 → 等比缩放回页内', () => {
  const r = placeElements([el('e1', { x: 40, y: 60, w: 600, h: 300 })], TN);
  const b = boxesOf(r, 0)[0];
  assertInside(b, TN, '超宽');
  assert.ok(b.w <= 296 + 1e-6, `宽 ${b.w} 应 ≤ 296`);
  // 等比：600:300 = 2:1
  assert.ok(Math.abs(b.w / b.h - 2) < 1e-6, `应保持 2:1，实际 ${b.w / b.h}`);
  assert.strictEqual(b.adjusted, true);
});

test('超高元素 → 等比缩放并完整落在页内', () => {
  const r = placeElements([el('e1', { x: 40, y: 60, w: 100, h: 2000 })], TN);
  const b = boxesOf(r, 0)[0];
  assertInside(b, TN, '超高');
  assert.ok(b.h <= 604 + 1e-6);
  assert.ok(Math.abs(b.w / b.h - 100 / 2000) < 1e-9, '应保持原比例');
});

test('极端比例缩放：优先保证完整落在页内并保持比例（允许某边 < 40rpx）', () => {
  // 10000×10：输入先按最小边长把 h 抬到 40（尺寸兜底），再等比缩到安全区宽 296。
  // 缩放后 h ≈ 1.184rpx —— 不再抬回 40，因为抬回必然越界，
  // 而规则 8「元素必须完整落在一面内」是硬要求。
  // 优先级：完整落在页内 > 等比 > 最小边长。
  const r = placeElements([el('e1', { x: 40, y: 60, w: 10000, h: 10 })], TN);
  const b = boxesOf(r, 0)[0];
  assertInside(b, TN, '极端比例');
  assert.ok(Math.abs(b.w - 296) < 1e-6, `宽应贴满安全区 296，实际 ${b.w}`);
  // 比例基于兜底后的输入尺寸 10000×40 = 250:1
  assert.ok(Math.abs(b.w / b.h - 250) < 1e-6, `应保持 250:1，实际 ${b.w / b.h}`);
  assert.strictEqual(b.adjusted, true);
});

test('极小元素放大到最小边长', () => {
  const r = placeElements([el('e1', { x: 40, y: 60, w: 5, h: 5 })], TN);
  const b = boxesOf(r, 0)[0];
  assert.strictEqual(b.w, ELEMENT_MIN_SIZE, '宽应被抬到 40');
  assert.strictEqual(b.h, ELEMENT_MIN_SIZE, '高应被抬到 40');
  assertInside(b, TN, '极小');
});

test('非法尺寸（0 / 负数 / NaN）回落到最小边长', () => {
  const r = placeElements(
    [el('e1', { w: 0, h: -5 }), el('e2', { w: NaN, h: undefined })],
    TN
  );
  for (const b of boxesOf(r, 0)) {
    assert.ok(b.w >= ELEMENT_MIN_SIZE - 1e-6, `宽 ${b.w} 应 ≥ 40`);
    assert.ok(b.h >= ELEMENT_MIN_SIZE - 1e-6, `高 ${b.h} 应 ≥ 40`);
    assertInside(b, TN, '非法尺寸');
  }
});

/* ───────── 边界收敛：旋转 ───────── */

test('旋转 90° 的元素按 AABB 收敛', () => {
  // 100×300 旋转 90° → AABB 300×100
  const r = placeElements([el('e1', { x: 40, y: 60, w: 100, h: 300, rotate: 90 })], TN);
  const b = boxesOf(r, 0)[0];
  assert.strictEqual(b.rotate, 90, '旋转角应保留');
  // AABB 宽 300 > 296 → 需缩放
  assertInside(b, TN, '旋转90');
});

test('旋转 45° 的元素 AABB 更大，仍完整落在页内', () => {
  const r = placeElements([el('e1', { x: 40, y: 60, w: 250, h: 250, rotate: 45 })], TN);
  const b = boxesOf(r, 0)[0];
  assertInside(b, TN, '旋转45');
});

test('旋转角为 0 时 AABB 等于 box 本身', () => {
  const b = clampElement(el('e1', { x: 40, y: 60, w: 100, h: 100, rotate: 0 }), TN).box;
  assert.strictEqual(b.w, 100);
  assert.strictEqual(b.h, 100);
});

/* ───────── 边界收敛：贴纸裁切 ───────── */

test('贴纸越界 → 裁切回页内并同步调整 crop', () => {
  const sticker = el('s1', {
    type: 'sticker',
    x: 300,
    y: 60,
    w: 100,
    h: 100,
    crop: { x: 0, y: 0, w: 1, h: 1 },
  });
  const r = placeElements([sticker], TN);
  const b = boxesOf(r, 0)[0];
  assertInside(b, TN, '贴纸');
  assert.strictEqual(b.strategy, 'crop');
  // 右边界被裁：可见宽度 = 328 - 300 = 28，占原宽 100 的 0.28
  assert.ok(Math.abs(b.w - 28) < 1e-6, `宽应为 28，实际 ${b.w}`);
  assert.ok(b.crop && b.crop.w < 1, `crop.w 应小于 1，实际 ${b.crop && b.crop.w}`);
  assert.ok(Math.abs(b.crop.w - 0.28) < 1e-6, `crop.w 应为 0.28，实际 ${b.crop.w}`);
  assert.ok(Math.abs(b.crop.x - 0) < 1e-6, 'crop.x 应保持 0');
  assert.ok(Math.abs(b.crop.h - 1) < 1e-6, 'crop.h 应保持 1');
});

test('贴纸完全在页内 → 不裁切，crop 原样保留', () => {
  const sticker = el('s1', {
    type: 'sticker',
    x: 40,
    y: 60,
    w: 100,
    h: 100,
    crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.5 },
  });
  const r = placeElements([sticker], TN);
  const b = boxesOf(r, 0)[0];
  assert.strictEqual(b.adjusted, false);
  assert.deepStrictEqual(b.crop, { x: 0.1, y: 0.2, w: 0.5, h: 0.5 });
});

test('贴纸裁切后仍是完整矩形（crop 四个值都在 [0,1] 且 w/h > 0）', () => {
  const sticker = el('s1', {
    type: 'sticker',
    x: -80,
    y: -50,
    w: 400,
    h: 400,
    crop: { x: 0, y: 0, w: 1, h: 1 },
  });
  const r = placeElements([sticker], TN);
  const b = boxesOf(r, 0)[0];
  assertInside(b, TN, '大面积贴纸');
  const c = b.crop;
  assert.ok(c.x >= 0 && c.x <= 1, `crop.x ${c.x}`);
  assert.ok(c.y >= 0 && c.y <= 1, `crop.y ${c.y}`);
  assert.ok(c.w > 0 && c.w <= 1, `crop.w ${c.w}`);
  assert.ok(c.h > 0 && c.h <= 1, `crop.h ${c.h}`);
  assert.ok(c.x + c.w <= 1 + 1e-9, 'crop 不得超出源图');
  assert.ok(c.y + c.h <= 1 + 1e-9, 'crop 不得超出源图');
});

test('旋转的贴纸退化为缩放（旋转盒无法干净裁切）', () => {
  const sticker = el('s1', {
    type: 'sticker',
    x: 300,
    y: 60,
    w: 100,
    h: 100,
    rotate: 30,
    crop: { x: 0, y: 0, w: 1, h: 1 },
  });
  const r = placeElements([sticker], TN);
  const b = boxesOf(r, 0)[0];
  assert.strictEqual(b.strategy, 'scale', '旋转贴纸应退化为缩放');
  assertInside(b, TN, '旋转贴纸');
});

/* ───────── 规则 3 / 8：不跨页 ───────── */

test('规则 3/8：所有元素完整落在单页安全区内', () => {
  const list = [];
  for (let i = 0; i < 40; i++) {
    list.push(
      el(`e${i}`, {
        type: i % 3 === 0 ? 'image' : i % 3 === 1 ? 'sticker' : 'video',
        x: -100 + i * 20,
        y: -50 + i * 30,
        w: 80 + i * 10,
        h: 60 + i * 12,
        rotate: (i * 37) % 360,
      })
    );
  }
  const r = placeElements(list, TN);
  assert.ok(r.pages.length >= 2);
  let total = 0;
  for (let p = 0; p < r.pages.length; p++) {
    for (const b of boxesOf(r, p)) {
      assertInside(b, TN, `第 ${p} 页 ${b.id}`);
      total++;
    }
  }
  assert.strictEqual(total, 40, '元素总数应守恒');
});

test('规则 3/8：每个元素只出现在一个页', () => {
  const list = [];
  for (let i = 0; i < 45; i++) list.push(el(`e${i}`));
  const r = placeElements(list, TN);
  const seen = new Set();
  for (const p of r.pages) {
    for (const id of p.elementIds) {
      assert.ok(!seen.has(id), `${id} 出现在多个页`);
      seen.add(id);
    }
  }
  assert.strictEqual(seen.size, 45);
});

/* ───────── 纯函数与可复现 ───────── */

test('可复现：同一输入两次输出深度相等', () => {
  const list = [el('e1', { x: 300 }), el('e2', { pageHint: 1 }), el('s1', { type: 'sticker', x: 320 })];
  const a = placeElements(list, TN);
  const b = placeElements(list, TN);
  assert.deepStrictEqual(a, b);
});

test('纯函数：不修改入参 elements', () => {
  const list = [el('e1', { x: 300, w: 600 }), el('s1', { type: 'sticker', x: 320 })];
  const snap = JSON.stringify(list);
  placeElements(list, TN);
  assert.strictEqual(JSON.stringify(list), snap, 'elements 不应被修改');
});

test('非法元素（null / 非对象）被忽略', () => {
  const r = placeElements([null, undefined, 42, el('e1')], TN);
  assert.strictEqual(r.pages.length, 1);
  assert.deepStrictEqual(r.pages[0].elementIds, ['e1']);
});

test('缺失 id 的元素用稳定索引兜底', () => {
  const r = placeElements([{ type: 'image', x: 40, y: 60, w: 100, h: 100 }], TN);
  assert.strictEqual(r.pages.length, 1);
  assert.strictEqual(r.pages[0].elementIds.length, 1);
  assert.strictEqual(typeof r.pages[0].elementIds[0], 'string');
});

test('zIndex 保留在 box 上供渲染层排序', () => {
  const r = placeElements([el('e1', { zIndex: 5 })], TN);
  assert.strictEqual(boxesOf(r, 0)[0].zIndex, 5);
});

test('调整过的元素给出 ELEMENT_ADJUSTED 告警', () => {
  const r = placeElements([el('e1', { x: 300 }), el('e2')], TN);
  assert.ok(r.warnings.some((w) => w.code === WARN.ELEMENT_ADJUSTED), '应有调整告警');
  const w = r.warnings.find((x) => x.code === WARN.ELEMENT_ADJUSTED);
  assert.strictEqual(w.elementId, 'e1', '告警应指向被调整的元素');
});

/* ───────── clampElement 单元行为 ───────── */

test('clampElement：返回 box 与 strategy', () => {
  const r = clampElement(el('e1'), TN);
  assert.ok(r.box && typeof r.box === 'object');
  assert.ok(['none', 'scale', 'crop'].includes(r.strategy), `strategy=${r.strategy}`);
});

test('clampElement：图片用 scale 策略', () => {
  const r = clampElement(el('e1', { type: 'image', x: 300, w: 600, h: 300 }), TN);
  assert.strictEqual(r.strategy, 'scale');
});

test('clampElement：贴纸用 crop 策略', () => {
  const r = clampElement(el('s1', { type: 'sticker', x: 300 }), TN);
  assert.strictEqual(r.strategy, 'crop');
});

test('clampElement：完全在页内时 strategy 为 none', () => {
  const r = clampElement(el('e1', { x: 40, y: 60, w: 100, h: 100 }), TN);
  assert.strictEqual(r.strategy, 'none');
  assert.strictEqual(r.box.adjusted, false);
});

/* ───────── 汇总 ───────── */

note(`TN 安全区 296×604rpx；单页上限 ${ELEMENT_PER_PAGE_MAX}；最小边长 ${ELEMENT_MIN_SIZE}rpx`);
note(`40 个混合元素 → ${placeElements(Array.from({ length: 40 }, (_, i) => el(`e${i}`)), TN).pages.length} 页`);

finish('ISSUE-05 place');
