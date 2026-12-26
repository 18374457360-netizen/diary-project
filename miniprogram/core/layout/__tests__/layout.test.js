/**
 * ISSUE-05 验收单测 · layout（端到端）
 *
 * 运行：node miniprogram/core/layout/__tests__/layout.test.js
 *
 * 覆盖 PRD 1.2 硬规则与 ISSUE-05 验收标准：
 *   规则 2  长正文双页跨页连续，无页数上限
 *   规则 3  媒体/贴纸一律禁止跨页
 *   规则 4  文字跨页后，该条记录的所有多媒体素材全部另起全新单页
 *   规则 6  无内容日期不生成页、不占位
 *   规则 9  文字不足一页保留留白
 *   规则 10 有内容的日期至少生成一面
 *   验收②  500 / 3000 / 20000 字 textRange 连续无缺口无重叠
 *   验收⑥  同一输入输出稳定可复现
 */

const { assert, test, note, finish } = require('./_harness.js');
const { layout, ENGINE_VERSION, needsRelayout } = require('../index.js');
const { resolvePageSpec, WARN } = require('../constants.js');

const TN = resolvePageSpec('TN');
const A5 = resolvePageSpec('A5');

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

/** 构造元素 */
function el(id, opts) {
  return Object.assign(
    { id, type: 'image', x: 40, y: 60, w: 100, h: 100, rotate: 0, zIndex: 0 },
    opts || {}
  );
}

/** 文字页（textRange 非 null） */
function textPages(result) {
  return result.pages.filter((p) => p.textRange !== null);
}

/** 媒体页（textRange 为 null） */
function mediaPages(result) {
  return result.pages.filter((p) => p.textRange === null);
}

/** 校验文字页 textRange 连续 */
function assertTextContiguous(result, label) {
  const tps = textPages(result);
  for (let i = 0; i < tps.length; i++) {
    const p = tps[i];
    assert.ok(p.textRange, `${label} 第 ${i} 页应有 textRange`);
    if (i === 0) {
      assert.strictEqual(p.textRange.blockStart, 0, `${label} 首页应从 block 0 开始`);
      assert.strictEqual(p.textRange.offsetStart, 0, `${label} 首页应从 offset 0 开始`);
    } else {
      const prev = tps[i - 1];
      assert.strictEqual(
        p.globalStart,
        prev.globalEnd,
        `${label} 第 ${i} 页起点 ${p.globalStart} 应等于上一页终点 ${prev.globalEnd}（无缺口、无重叠）`
      );
    }
  }
}

console.log('\n=== ISSUE-05 layout 端到端单测 ===\n');

/* ───────── LayoutResult 结构（PRD 6.5） ───────── */

test('LayoutResult 结构符合 PRD 6.5', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(50) }] }), null, 'TN');
  assert.ok(r.entryId, '应有 entryId');
  assert.ok(r.styleId, '应有 styleId');
  assert.strictEqual(r.engineVersion, ENGINE_VERSION, '应有 engineVersion');
  assert.ok(Array.isArray(r.pages), '应有 pages');
  assert.ok(Array.isArray(r.spreads), '应有 spreads');
  assert.ok(Array.isArray(r.warnings), '应有 warnings');
});

test('engineVersion 为 layout_v1', () => {
  assert.strictEqual(ENGINE_VERSION, 'layout_v1');
});

test('页结构含 pageKey / index / side / date / textRange / elements', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(50) }] }), null, 'TN');
  const p = r.pages[0];
  assert.ok(typeof p.pageKey === 'string' && p.pageKey.includes('#'), `pageKey=${p.pageKey}`);
  assert.strictEqual(p.index, 0);
  assert.strictEqual(p.side, 'left');
  assert.strictEqual(p.date, '2026-12-24');
  assert.ok(p.textRange, '文字页应有 textRange');
  assert.ok(Array.isArray(p.elements), '应有 elements 数组');
});

test('side 按奇偶交替 left / right', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(500) }] }), null, 'TN');
  for (let i = 0; i < r.pages.length; i++) {
    assert.strictEqual(r.pages[i].side, i % 2 === 0 ? 'left' : 'right', `第 ${i} 页 side`);
    assert.strictEqual(r.pages[i].index, i, `第 ${i} 页 index`);
  }
});

test('pageKey 全局唯一', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(1000) }] }), null, 'TN');
  const keys = r.pages.map((p) => p.pageKey);
  assert.strictEqual(new Set(keys).size, keys.length, 'pageKey 不应重复');
});

/* ───────── 规则 10：有内容至少一面 ───────── */

test('规则 10：只有一句话 → 至少 1 页', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: '今天天气很好' }] }), null, 'TN');
  assert.strictEqual(r.pages.length, 1, '应生成 1 页');
  assert.ok(r.pages[0].textRange, '应为文字页');
});

test('规则 10：只有图片没有文字 → 至少 1 页（媒体页）', () => {
  const r = layout(makeEntry({ elements: [el('e1')] }), null, 'TN');
  assert.strictEqual(r.pages.length, 1, '应生成 1 页');
  assert.strictEqual(r.pages[0].textRange, null, '媒体页 textRange 应为 null');
  assert.deepStrictEqual(r.pages[0].elements, ['e1']);
});

test('规则 10：只有一个贴纸 → 至少 1 页', () => {
  const r = layout(makeEntry({ elements: [el('s1', { type: 'sticker' })] }), null, 'TN');
  assert.strictEqual(r.pages.length, 1);
});

/* ───────── 规则 6：无内容不生成页 ───────── */

test('规则 6：无文字无元素 → 0 页', () => {
  const r = layout(makeEntry({ blocks: [], elements: [] }), null, 'TN');
  assert.strictEqual(r.pages.length, 0, '不应生成页');
  assert.deepStrictEqual(r.spreads, [], '不应有 spreads');
});

test('规则 6：全空段落 → 0 页', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: '' }] }), null, 'TN');
  assert.strictEqual(r.pages.length, 0);
});

test('规则 6：纯空白字符 → 0 页', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: '   \n  ' }] }), null, 'TN');
  assert.strictEqual(r.pages.length, 0, '纯空白不应生成页');
});

test('规则 6：空 entry 的 date 不出现在任何页上', () => {
  const r = layout(makeEntry({ date: '2026-12-25', blocks: [] }), null, 'TN');
  assert.strictEqual(r.pages.length, 0);
  assert.ok(!r.pages.some((p) => p.date === '2026-12-25'), '无内容日期不应显示');
});

/* ───────── 规则 2：跨页连续、无页数上限 ───────── */

test('规则 2：500 字 → 4 个文字页，textRange 连续', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(500) }] }), null, 'TN');
  assert.strictEqual(textPages(r).length, 4, `应 4 个文字页，实际 ${textPages(r).length}`);
  assertTextContiguous(r, '500字');
});

test('规则 2：3000 字 → 24 个文字页', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(3000) }] }), null, 'TN');
  assert.strictEqual(textPages(r).length, 24);
  assertTextContiguous(r, '3000字');
});

test('规则 2：20000 字 → 154 个文字页，textRange 连续无缺口无重叠', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20000) }] }), null, 'TN');
  assert.strictEqual(textPages(r).length, 154);
  assertTextContiguous(r, '20000字');

  // 逐行校验：全局区间首尾相接，渲染文本与原文一致
  let cursor = 0;
  const rendered = [];
  for (const p of textPages(r)) {
    for (const l of p.lines) {
      assert.strictEqual(l.globalStart, cursor, `行起点 ${l.globalStart} 应等于 ${cursor}`);
      cursor = l.globalEnd;
      rendered.push(l.text);
    }
  }
  assert.strictEqual(cursor, 20000, '行区间应完整覆盖 20000 字');
  assert.strictEqual(rendered.join('').length, 20000, '渲染文本长度应守恒');
});

test('规则 2：无页数上限（20000 字不报错、不截断）', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20000) }] }), null, 'TN');
  assert.ok(r.pages.length > 100, '应支持上百页');
  const total = textPages(r).reduce((s, p) => s + p.lines.length, 0);
  assert.strictEqual(total, 2000, '应 2000 行');
});

/* ───────── 规则 3 / 4：媒体不跨页 + 另起新页 ───────── */

test('规则 4：文字 + 图片 → 图片全部落在文字页之后的新页', () => {
  const r = layout(
    makeEntry({
      blocks: [{ id: 'b1', type: 'p', text: cjk(500) }],
      elements: [el('e1'), el('e2')],
    }),
    null,
    'TN'
  );
  const tps = textPages(r);
  const mps = mediaPages(r);
  assert.strictEqual(tps.length, 4);
  assert.strictEqual(mps.length, 1, '图片应另起 1 个媒体页');
  // 媒体页序号必须全部大于文字页序号
  const maxTextIndex = Math.max(...tps.map((p) => p.index));
  const minMediaIndex = Math.min(...mps.map((p) => p.index));
  assert.ok(minMediaIndex > maxTextIndex, `媒体页 ${minMediaIndex} 应在文字页 ${maxTextIndex} 之后`);
});

test('规则 4：文字只有 1 页时，图片也另起新页（不挤进文字页）', () => {
  const r = layout(
    makeEntry({
      blocks: [{ id: 'b1', type: 'p', text: '今天天气很好' }],
      elements: [el('e1')],
    }),
    null,
    'TN'
  );
  assert.strictEqual(textPages(r).length, 1);
  assert.strictEqual(mediaPages(r).length, 1);
  assert.strictEqual(r.pages.length, 2, '共 2 页');
  // 文字页不放元素
  assert.deepStrictEqual(r.pages[0].elements, [], '文字页不应有元素');
  assert.deepStrictEqual(r.pages[1].elements, ['e1']);
});

test('规则 3：媒体页 textRange 为 null', () => {
  const r = layout(
    makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(50) }], elements: [el('e1')] }),
    null,
    'TN'
  );
  for (const p of mediaPages(r)) {
    assert.strictEqual(p.textRange, null, '媒体页不应有 textRange');
    assert.strictEqual(p.lines.length, 0, '媒体页不应有文字行');
  }
});

test('规则 3：元素只在媒体页出现，不出现在文字页', () => {
  const r = layout(
    makeEntry({
      blocks: [{ id: 'b1', type: 'p', text: cjk(500) }],
      elements: [el('e1'), el('e2'), el('e3')],
    }),
    null,
    'TN'
  );
  for (const p of textPages(r)) {
    assert.deepStrictEqual(p.elements, [], `文字页 ${p.index} 不应有元素`);
  }
  const allMediaIds = mediaPages(r).flatMap((p) => p.elements);
  assert.deepStrictEqual(allMediaIds.sort(), ['e1', 'e2', 'e3']);
});

test('规则 3：多元素自动装箱到媒体页，单页不超 30', () => {
  const elements = [];
  for (let i = 0; i < 70; i++) elements.push(el(`e${i}`));
  const r = layout(
    makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(50) }], elements }),
    null,
    'TN'
  );
  const mps = mediaPages(r);
  assert.strictEqual(mps.length, 3, '70 个元素应占 3 个媒体页');
  for (const p of mps) {
    assert.ok(p.elements.length <= 30, `单页元素数 ${p.elements.length} 不应超 30`);
  }
  assert.ok(r.warnings.some((w) => w.code === WARN.ELEMENT_PAGE_OVERFLOW), '应有溢出告警');
});

test('规则 3：媒体页带 boxes 供渲染层使用', () => {
  const r = layout(
    makeEntry({ blocks: [{ id: 'b1', type: 'p', text: '一' }], elements: [el('e1')] }),
    null,
    'TN'
  );
  const mp = mediaPages(r)[0];
  assert.ok(Array.isArray(mp.boxes) && mp.boxes.length === 1, '应有 boxes');
  assert.strictEqual(mp.boxes[0].id, 'e1');
});

/* ───────── 规则 9：留白 ───────── */

test('规则 9：文字不足一页保留留白', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: '今天天气很好' }] }), null, 'TN');
  assert.strictEqual(r.pages.length, 1, '不应为填充而新增页');
  assert.ok(r.pages[0].usedHeight < TN.textHeight, '应保留留白');
});

test('规则 9：留白不被媒体页占用（媒体另起页）', () => {
  const r = layout(
    makeEntry({
      blocks: [{ id: 'b1', type: 'p', text: '今天天气很好' }],
      elements: [el('e1')],
    }),
    null,
    'TN'
  );
  // 文字页留白保留，图片不塞进文字页
  assert.ok(r.pages[0].usedHeight < TN.textHeight);
  assert.deepStrictEqual(r.pages[0].elements, []);
});

/* ───────── spreads ───────── */

test('spreads：偶数页两两成组', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(260) }] }), null, 'TN');
  assert.strictEqual(r.pages.length, 2);
  assert.strictEqual(r.spreads.length, 1);
  assert.deepStrictEqual(r.spreads[0], [r.pages[0].pageKey, r.pages[1].pageKey]);
});

test('spreads：奇数页末组右位为 null（不伪造空白页）', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(500) }] }), null, 'TN');
  assert.strictEqual(r.pages.length, 4);
  assert.strictEqual(r.spreads.length, 2);
  // 4 页 → 2 组，都是满组
  assert.ok(r.spreads.every((s) => s[0] && s[1]), '4 页应都是满组');

  const odd = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(131) }] }), null, 'TN');
  assert.strictEqual(odd.pages.length, 2, '131 字（14 行）应 2 页');

  // 300 字 = 30 行 → ⌈30/13⌉ = 3 页（奇数页）
  const odd2 = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(300) }] }), null, 'TN');
  assert.strictEqual(odd2.pages.length, 3, '300 字（30 行）应 3 页');
  assert.strictEqual(odd2.spreads.length, 2);
  assert.strictEqual(odd2.spreads[1][1], null, '末组右位应为 null');
  assert.strictEqual(odd2.spreads[1][0], odd2.pages[2].pageKey, '末组左位应是第 3 页');
});

test('spreads：0 页时为空数组', () => {
  const r = layout(makeEntry({ blocks: [] }), null, 'TN');
  assert.deepStrictEqual(r.spreads, []);
});

test('spreads：每页恰好出现一次', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(1000) }] }), null, 'TN');
  const flat = r.spreads.flat().filter((k) => k !== null);
  assert.strictEqual(flat.length, r.pages.length, '每页应恰好出现一次');
  assert.deepStrictEqual(flat.sort(), r.pages.map((p) => p.pageKey).sort());
});

/* ───────── 验收⑤：删段重排 ───────── */

test('验收⑤：删掉中间一段后重排，后续页正确前移', () => {
  const a = cjk(130);
  const b = cjk(260);
  const c = cjk(130);

  const before = layout(
    makeEntry({ blocks: [{ id: 'b1', type: 'p', text: a }, { id: 'b2', type: 'p', text: b }, { id: 'b3', type: 'p', text: c }] }),
    null,
    'TN'
  );
  const after = layout(
    makeEntry({ blocks: [{ id: 'b1', type: 'p', text: a }, { id: 'b3', type: 'p', text: c }] }),
    null,
    'TN'
  );

  assert.ok(after.pages.length < before.pages.length, '删段后页数应减少');
  assertTextContiguous(after, '删段后');

  // 原第 3 段应前移到 global 130
  const firstOfC = textPages(after)
    .flatMap((p) => p.lines)
    .find((l) => l.blockIndex === 1);
  assert.strictEqual(firstOfC.globalStart, 130, '原第 3 段应前移到 global 130');
});

test('验收⑤：删段后文字总长与渲染文本守恒', () => {
  const a = cjk(200);
  const c = cjk(150);
  const r = layout(
    makeEntry({ blocks: [{ id: 'b1', type: 'p', text: a }, { id: 'b2', type: 'p', text: c }] }),
    null,
    'TN'
  );
  const rendered = textPages(r)
    .flatMap((p) => p.lines)
    .map((l) => l.text)
    .join('');
  assert.strictEqual(rendered, a + c, '渲染文本应为 a + c');
});

/* ───────── 验收⑥：可复现 ───────── */

test('验收⑥：同一输入两次输出深度相等', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(500) + '，' + cjk(300) }, { id: 'b2', type: 'p', text: '第二段\n第三行' }],
    elements: [el('e1'), el('s1', { type: 'sticker', x: 320 })],
  });
  const r1 = layout(entry, null, 'TN');
  const r2 = layout(entry, null, 'TN');
  assert.deepStrictEqual(r1, r2, '两次输出应完全一致');
});

test('验收⑥：纯函数，不修改入参 entry', () => {
  const entry = makeEntry({
    blocks: [{ id: 'b1', type: 'p', text: cjk(500) }],
    elements: [el('e1', { x: 300, w: 600 })],
  });
  const snap = JSON.stringify(entry);
  layout(entry, null, 'TN');
  assert.strictEqual(JSON.stringify(entry), snap, 'entry 不应被修改');
});

test('验收⑥：不同 entry 不串扰', () => {
  const r1 = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(500) }] }), null, 'TN');
  const r2 = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(300) }] }), null, 'TN');
  const r3 = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(500) }] }), null, 'TN');
  assert.strictEqual(r1.pages.length, 4);
  assert.strictEqual(r2.pages.length, 3);
  assert.deepStrictEqual(r3, r1, '重复调用应一致');
});

/* ───────── 风格与背景 ───────── */

test('style 提供 bg 时写入页', () => {
  const r = layout(
    makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(50) }] }),
    { id: 'style_ins_kr', bg: { type: 'grid', color: '#FFFDF9' } },
    'TN'
  );
  assert.deepStrictEqual(r.pages[0].bg, { type: 'grid', color: '#FFFDF9' });
});

test('pageOverrides 覆盖指定页背景', () => {
  const r = layout(
    makeEntry({
      blocks: [{ id: 'b1', type: 'p', text: cjk(260) }],
      pageOverrides: { 0: { bgColor: '#FFF9E6', gridType: 'plain' } },
    }),
    { id: 'style_default', bg: { type: 'grid', color: '#FFFDF9' } },
    'TN'
  );
  assert.strictEqual(r.pages[0].bg.color, '#FFF9E6', '第 0 页应被覆盖');
  assert.strictEqual(r.pages[1].bg.color, '#FFFDF9', '第 1 页应保持风格默认');
});

test('无 style 时使用默认背景', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(50) }] }), null, 'TN');
  assert.ok(r.pages[0].bg && r.pages[0].bg.color, '应有默认背景');
});

test('styleId 取自 entry.styleId', () => {
  const r = layout(
    makeEntry({ styleId: 'style_pixel', blocks: [{ id: 'b1', type: 'p', text: '一' }] }),
    null,
    'TN'
  );
  assert.strictEqual(r.styleId, 'style_pixel');
});

/* ───────── 书页规格 ───────── */

test('A5 规格：90 字 1 页，页高 509', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(90) }] }), null, 'A5');
  assert.strictEqual(r.pages.length, 1);
  assert.strictEqual(r.pageSpec.height, 509);
  assert.strictEqual(r.pageSpec.key, 'A5');
});

test('默认规格为 TN', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(50) }] }), null);
  assert.strictEqual(r.pageSpec.key, 'TN');
  assert.strictEqual(r.pageSpec.height, 684);
});

test('未知规格抛错', () => {
  assert.throws(
    () => layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: '一' }] }), null, 'B5'),
    /未知书页规格/,
    '应抛错'
  );
});

/* ───────── 警告 ───────── */

test('2 万字软上限：超出只告警不硬拦', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20001) }] }), null, 'TN');
  assert.ok(r.pages.length > 0, '不应硬拦');
  assert.ok(
    r.warnings.some((w) => w.code === WARN.TEXT_SOFT_MAX),
    '应有 TEXT_SOFT_MAX 告警'
  );
});

test('恰好 2 万字不告警', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20000) }] }), null, 'TN');
  assert.ok(!r.warnings.some((w) => w.code === WARN.TEXT_SOFT_MAX), '2 万字不应告警');
});

test('元素调整告警透传到 LayoutResult', () => {
  const r = layout(
    makeEntry({ blocks: [{ id: 'b1', type: 'p', text: '一' }], elements: [el('e1', { x: 300 })] }),
    null,
    'TN'
  );
  assert.ok(r.warnings.some((w) => w.code === WARN.ELEMENT_ADJUSTED));
});

/* ───────── needsRelayout ───────── */

test('needsRelayout：引擎版本变化 → 需要重排', () => {
  const r = layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: '一' }] }), null, 'TN');
  assert.strictEqual(needsRelayout(r, 'layout_v0'), true, '版本不同应重排');
  assert.strictEqual(needsRelayout(r, ENGINE_VERSION), false, '版本相同不应重排');
});

test('needsRelayout：无缓存结果 → 需要重排', () => {
  assert.strictEqual(needsRelayout(null, ENGINE_VERSION), true);
  assert.strictEqual(needsRelayout(undefined, ENGINE_VERSION), true);
});

test('needsRelayout：缓存缺 engineVersion → 需要重排', () => {
  assert.strictEqual(needsRelayout({ pages: [] }, ENGINE_VERSION), true);
});

/* ───────── 健壮性 ───────── */

test('entry 缺 textFlow → 0 页', () => {
  const r = layout({ _id: 'x', date: '2026-12-24', elements: [] }, null, 'TN');
  assert.strictEqual(r.pages.length, 0);
});

test('entry 为 null → 抛错', () => {
  assert.throws(() => layout(null, null, 'TN'), /entry/, '应抛错');
});

test('blocks 非数组 → 按空处理', () => {
  const r = layout({ _id: 'x', date: '2026-12-24', textFlow: { blocks: 'oops' } }, null, 'TN');
  assert.strictEqual(r.pages.length, 0);
});

test('elements 非数组 → 按空处理', () => {
  const r = layout(
    { _id: 'x', date: '2026-12-24', textFlow: { blocks: [{ id: 'b1', type: 'p', text: '一' }] }, elements: 'oops' },
    null,
    'TN'
  );
  assert.strictEqual(r.pages.length, 1);
});

test('entryId 缺失时用 date 兜底', () => {
  const r = layout({ date: '2026-12-24', textFlow: { blocks: [{ id: 'b1', type: 'p', text: '一' }] } }, null, 'TN');
  assert.strictEqual(r.entryId, '2026-12-24');
});

test('textFlow.defaultStyle 缺失时用引擎默认值', () => {
  const r = layout(
    { _id: 'x', date: '2026-12-24', textFlow: { blocks: [{ id: 'b1', type: 'p', text: cjk(130) }] } },
    null,
    'TN'
  );
  assert.strictEqual(r.pages.length, 1, '130 字应 1 页（默认 28rpx / 1.6）');
});

/* ───────── 汇总 ───────── */

note(`引擎版本 ${ENGINE_VERSION}`);
note(`500 字 → ${layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(500) }] }), null, 'TN').pages.length} 页`);
note(`3000 字 → ${layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(3000) }] }), null, 'TN').pages.length} 页`);
note(`20000 字 → ${layout(makeEntry({ blocks: [{ id: 'b1', type: 'p', text: cjk(20000) }] }), null, 'TN').pages.length} 页`);

finish('ISSUE-05 layout 端到端');
