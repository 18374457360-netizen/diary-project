/**
 * ISSUE-05 验收单测 · paginate（断行与填页）
 *
 * 运行：node miniprogram/core/layout/__tests__/paginate.test.js
 *
 * 覆盖验收标准：
 *   ① 10 字/行 × 13 行 ≈ 130 字/页 容量计算正确
 *   ② 500 / 3000 / 20000 字，页数正确且 textRange 连续无缺口、无重叠
 *   ③ 段落末行不出现单字
 *   ④ 文字不足一页时保留留白
 *   ⑤ 删掉中间一段后重排，后续页正确前移
 *   ⑥ 同一输入输出稳定可复现
 */

const { assert, test, note, finish } = require('./_harness.js');
const { DEFAULT_TEXT_STYLE, PAGE_SPECS, NO_LINE_START, NO_LINE_END } = require('../constants.js');
const { resolvePageSpec } = require('../constants.js');
const { breakParagraph, paginate } = require('../paginate.js');

const TN = resolvePageSpec('TN');
const A5 = resolvePageSpec('A5');
const S = Object.assign({}, DEFAULT_TEXT_STYLE);

/** n 个汉字 */
function cjk(n) {
  return '字'.repeat(n);
}

/** 构造 blocks */
function blocks(...texts) {
  return texts.map((t, i) => ({ id: `b${i}`, type: 'p', text: t }));
}

/** 把所有页的所有行按顺序取出 */
function allLines(pages) {
  const out = [];
  for (const p of pages) for (const l of p.lines) out.push(l);
  return out;
}

/** 所有行渲染文本拼接（不含硬换行符） */
function renderedText(pages) {
  return allLines(pages)
    .map((l) => l.text)
    .join('');
}

/** 原始文字流去掉硬换行后的期望文本 */
function expectedText(blockList) {
  return blockList.map((b) => b.text).join('').replace(/\n/g, '');
}

/** 校验页序列的全局区间连续、无缺口、无重叠 */
function assertContiguous(pages, totalLength, label) {
  let cursor = 0;
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    assert.strictEqual(
      p.globalStart,
      cursor,
      `${label} 第 ${i} 页 globalStart=${p.globalStart} 应等于 ${cursor}（无缺口、无重叠）`
    );
    assert.ok(p.globalEnd >= p.globalStart, `${label} 第 ${i} 页区间非法`);
    cursor = p.globalEnd;
  }
  assert.strictEqual(cursor, totalLength, `${label} 末页 globalEnd=${cursor} 应等于总长 ${totalLength}`);
}

/** 校验页内行区间也连续 */
function assertLinesContiguous(pages, label) {
  let cursor = 0;
  for (const l of allLines(pages)) {
    assert.strictEqual(l.globalStart, cursor, `${label} 行 globalStart=${l.globalStart} 应等于 ${cursor}`);
    assert.ok(l.globalEnd >= l.globalStart, `${label} 行区间非法`);
    cursor = l.globalEnd;
  }
}

console.log('\n=== ISSUE-05 paginate 单测 ===\n');

/* ───────── 验收①：容量 10 字/行 × 13 行 ───────── */

test('① 单段落 130 字 = 13 行 × 10 字，正好 1 页', () => {
  const r = paginate(blocks(cjk(130)), S, TN);
  assert.strictEqual(r.pages.length, 1, '应为 1 页');
  const lines = allLines(r.pages);
  assert.strictEqual(lines.length, 13, `应为 13 行，实际 ${lines.length}`);
  for (const l of lines) {
    assert.strictEqual(l.text.length, 10, `每行应 10 字，实际 ${l.text.length}`);
  }
  assert.ok(Math.abs(r.pages[0].usedHeight - 13 * 44.8) < 1e-6, 'usedHeight 应为 13 行');
});

test('① 每行 10 字：131 字 → 13 行 + 1 行（末行 1 字触发不落单字）', () => {
  const r = paginate(blocks(cjk(131)), S, TN);
  const lines = allLines(r.pages);
  assert.strictEqual(lines.length, 14, '131 字应 14 行');
  // 末行不落单字：末行应为 2 字，倒数第二行 9 字
  assert.strictEqual(lines[13].text.length, 2, `末行应 2 字，实际 ${lines[13].text.length}`);
  assert.strictEqual(lines[12].text.length, 9, `倒数第二行应 9 字，实际 ${lines[12].text.length}`);
});

test('① A5 规格：90 字 = 9 行 × 10 字，1 页', () => {
  const r = paginate(blocks(cjk(90)), S, A5);
  assert.strictEqual(r.pages.length, 1, '应为 1 页');
  const lines = allLines(r.pages);
  assert.strictEqual(lines.length, 9, `A5 应 9 行，实际 ${lines.length}`);
});

test('① 第 14 行放不下：130 字 + 1 字 → 2 页', () => {
  const r = paginate(blocks(cjk(131)), S, TN);
  // 131 字 → 14 行，13 行放第 1 页，第 14 行进第 2 页
  assert.strictEqual(r.pages.length, 2, `应为 2 页，实际 ${r.pages.length}`);
  assert.strictEqual(r.pages[0].lines.length, 13);
  assert.strictEqual(r.pages[1].lines.length, 1);
});

test('① 行高不同的段落按高度预算填页，不是按固定行数', () => {
  // 24rpx / 1.5 → 行高 36；604 ÷ 36 = 16.7 → 16 行
  const big = { id: 'b0', type: 'p', text: cjk(10), fontSize: 24, lineHeight: 1.5 };
  const r = paginate([big], S, TN);
  assert.strictEqual(r.pages.length, 1);
  assert.ok(Math.abs(r.pages[0].lines[0].height - 36) < 1e-9, '行高应为 36');
});

/* ───────── 验收②：500 / 3000 / 20000 字 ───────── */

test('② 500 字 → 50 行 → 4 页', () => {
  const list = blocks(cjk(500));
  const r = paginate(list, S, TN);
  assert.strictEqual(allLines(r.pages).length, 50, '应 50 行');
  assert.strictEqual(r.pages.length, 4, `应 4 页，实际 ${r.pages.length}`);
  assertContiguous(r.pages, r.totalLength, '500字');
  assertLinesContiguous(r.pages, '500字');
  assert.strictEqual(renderedText(r.pages), expectedText(list), '渲染文本应与原文一致');
});

test('② 3000 字 → 300 行 → 24 页', () => {
  const list = blocks(cjk(3000));
  const r = paginate(list, S, TN);
  assert.strictEqual(allLines(r.pages).length, 300, '应 300 行');
  assert.strictEqual(r.pages.length, 24, `应 24 页，实际 ${r.pages.length}`);
  assertContiguous(r.pages, r.totalLength, '3000字');
});

test('② 20000 字 → 2000 行 → 154 页，textRange 连续无缺口无重叠', () => {
  const list = blocks(cjk(20000));
  const r = paginate(list, S, TN);
  assert.strictEqual(allLines(r.pages).length, 2000, '应 2000 行');
  assert.strictEqual(r.pages.length, 154, `应 154 页，实际 ${r.pages.length}`);
  assertContiguous(r.pages, r.totalLength, '20000字');
  assertLinesContiguous(r.pages, '20000字');
  assert.strictEqual(renderedText(r.pages).length, 20000, '渲染文本长度应守恒');
  assert.strictEqual(r.totalLength, 20000);
});

test('② textRange 结构符合 PRD 6.5（blockStart/offsetStart/blockEnd/offsetEnd）', () => {
  const r = paginate(blocks(cjk(500)), S, TN);
  for (const p of r.pages) {
    const tr = p.textRange;
    assert.ok(tr && typeof tr === 'object', '应有 textRange');
    for (const k of ['blockStart', 'offsetStart', 'blockEnd', 'offsetEnd']) {
      assert.ok(Number.isInteger(tr[k]), `textRange.${k} 应为整数，实际 ${tr[k]}`);
    }
    assert.ok(tr.blockStart <= tr.blockEnd, 'blockStart ≤ blockEnd');
  }
  // 首页从 (0,0) 开始
  assert.strictEqual(r.pages[0].textRange.blockStart, 0);
  assert.strictEqual(r.pages[0].textRange.offsetStart, 0);
});

test('② 多段落混排：区间连续且跨 block 边界正确', () => {
  const list = blocks(cjk(130), cjk(130), cjk(130));
  const r = paginate(list, S, TN);
  assertContiguous(r.pages, r.totalLength, '多段落');
  assertLinesContiguous(r.pages, '多段落');
  assert.strictEqual(r.totalLength, 390);
  // 第 2 段正好接在第 1 段之后
  const lines = allLines(r.pages);
  const firstOfB1 = lines.find((l) => l.blockIndex === 1);
  assert.strictEqual(firstOfB1.offsetStart, 0);
  assert.strictEqual(firstOfB1.globalStart, 130);
});

/* ───────── 验收③：段落末行不落单字 ───────── */

test('③ 末行单字：从上一行借 1 字，总字数守恒', () => {
  const r = paginate(blocks(cjk(11)), S, TN);
  const lines = allLines(r.pages);
  assert.strictEqual(lines.length, 2);
  assert.strictEqual(lines[1].text.length, 2, '末行不应为单字');
  assert.strictEqual(lines[0].text.length, 9);
  assert.strictEqual(renderedText(r.pages), cjk(11), '总字数应守恒');
});

test('③ 末行单字：21 字（10+10+1）→ 末行 2 字', () => {
  const r = paginate(blocks(cjk(21)), S, TN);
  const lines = allLines(r.pages);
  assert.strictEqual(lines.length, 3);
  assert.strictEqual(lines[2].text.length, 2, `末行应 2 字，实际 ${lines[2].text.length}`);
  assert.strictEqual(lines[1].text.length, 9);
  assert.strictEqual(renderedText(r.pages), cjk(21));
});

test('③ 单行段落只有 1 字时不强行拆（无上一行可借）', () => {
  const r = paginate(blocks('字'), S, TN);
  const lines = allLines(r.pages);
  assert.strictEqual(lines.length, 1);
  assert.strictEqual(lines[0].text, '字');
});

test('③ 硬换行造成的末行单字不处理（用户显式换行是意图）', () => {
  const r = paginate(blocks('一二三四五六七八九十\n字'), S, TN);
  const lines = allLines(r.pages);
  assert.strictEqual(lines.length, 2, '应 2 行');
  assert.strictEqual(lines[1].text, '字', '硬换行后的单字应保留');
});

test('③ 末行不落单字不破坏连续性', () => {
  const r = paginate(blocks(cjk(11)), S, TN);
  assertContiguous(r.pages, r.totalLength, '末行不落单字');
  assertLinesContiguous(r.pages, '末行不落单字');
});

/* ───────── 标点避头尾 ───────── */

test('避头尾：禁首标点不出现在行首', () => {
  const text = cjk(10) + '，' + cjk(5);
  const r = paginate(blocks(text), S, TN);
  for (const l of allLines(r.pages)) {
    const first = l.text[0];
    assert.ok(!NO_LINE_START.has(first), `行首不应为禁首标点 "${first}"`);
  }
  assert.strictEqual(renderedText(r.pages), expectedText(blocks(text)), '文本应守恒');
});

test('避头尾：禁尾标点不出现在行尾', () => {
  const text = cjk(9) + '（' + cjk(5);
  const r = paginate(blocks(text), S, TN);
  for (const l of allLines(r.pages)) {
    const last = l.text[l.text.length - 1];
    assert.ok(!NO_LINE_END.has(last), `行尾不应为禁尾标点 "${last}"`);
  }
  assert.strictEqual(renderedText(r.pages), expectedText(blocks(text)), '文本应守恒');
});

test('避头尾：连续标点不会把行推空', () => {
  const text = cjk(8) + '，，，' + cjk(5);
  const r = paginate(blocks(text), S, TN);
  const lines = allLines(r.pages);
  for (const l of lines) {
    assert.ok(l.text.length > 0, '不应出现空行（除硬换行空行外）');
  }
  assert.strictEqual(renderedText(r.pages), expectedText(blocks(text)), '文本应守恒');
});

test('避头尾：长文本中禁首/禁尾标点均不越界', () => {
  // 大量标点穿插的长段落
  const unit = '今天天气很好，我们去公园散步吧！';
  const text = unit.repeat(120);
  const r = paginate(blocks(text), S, TN);
  for (const l of allLines(r.pages)) {
    if (l.text.length === 0) continue;
    assert.ok(!NO_LINE_START.has(l.text[0]), `行首禁首标点：${l.text.slice(0, 4)}`);
    assert.ok(!NO_LINE_END.has(l.text[l.text.length - 1]), `行尾禁尾标点：${l.text.slice(-4)}`);
  }
  assertContiguous(r.pages, r.totalLength, '标点长文');
});

/* ───────── 硬换行 ───────── */

test('硬换行：强制断行，且换行符计入区间保证连续', () => {
  const list = blocks('一二三\n四五六');
  const r = paginate(list, S, TN);
  const lines = allLines(r.pages);
  assert.strictEqual(lines.length, 2, '应 2 行');
  assert.strictEqual(lines[0].text, '一二三');
  assert.strictEqual(lines[1].text, '四五六');
  assert.strictEqual(lines[0].hardBreak, true, '第 1 行应以硬换行结束');
  assert.strictEqual(lines[1].hardBreak, false);
  // 换行符占 1 个偏移：第 1 行 [0,4)，第 2 行 [4,7)
  assert.strictEqual(lines[0].offsetStart, 0);
  assert.strictEqual(lines[0].offsetEnd, 4);
  assert.strictEqual(lines[1].offsetStart, 4);
  assert.strictEqual(lines[1].offsetEnd, 7);
  assertContiguous(r.pages, r.totalLength, '硬换行');
});

test('硬换行：连续换行产生空行', () => {
  const r = paginate(blocks('一\n\n二'), S, TN);
  const lines = allLines(r.pages);
  assert.strictEqual(lines.length, 3, '应 3 行');
  assert.strictEqual(lines[1].text, '', '中间应为空行');
  assertContiguous(r.pages, r.totalLength, '连续换行');
});

test('硬换行：行尾换行符不计入渲染文本', () => {
  const r = paginate(blocks('一二三\n'), S, TN);
  const lines = allLines(r.pages);
  assert.strictEqual(lines[0].text, '一二三');
  assert.ok(!renderedText(r.pages).includes('\n'), '渲染文本不应含换行符');
});

/* ───────── 验收④：留白 ───────── */

test('④ 文字不足一页保留留白：不填充、不新增页', () => {
  const r = paginate(blocks('今天天气很好'), S, TN);
  assert.strictEqual(r.pages.length, 1, '应只有 1 页');
  assert.strictEqual(r.pages[0].lines.length, 1);
  assert.ok(
    r.pages[0].usedHeight < TN.textHeight,
    `usedHeight ${r.pages[0].usedHeight} 应小于文本区高 ${TN.textHeight}（留白保留）`
  );
  // 末行 y 远小于文本区底部
  const last = r.pages[0].lines[0];
  assert.ok(last.y + last.height < TN.height - TN.marginY + 1e-6, '末行底部不应触到文本区底');
});

test('④ 留白：usedHeight 精确等于行数 × 行高', () => {
  const r = paginate(blocks(cjk(25)), S, TN);
  const p = r.pages[0];
  assert.strictEqual(p.lines.length, 3);
  assert.ok(Math.abs(p.usedHeight - 3 * 44.8) < 1e-6, `usedHeight 应为 134.4，实际 ${p.usedHeight}`);
});

/* ───────── 验收⑤：删段重排 ───────── */

test('⑤ 删掉中间一段后重排，后续页正确前移', () => {
  const a = cjk(130);
  const b = cjk(260);
  const c = cjk(130);

  const before = paginate(blocks(a, b, c), S, TN);
  const after = paginate(blocks(a, c), S, TN);

  assert.strictEqual(before.totalLength, 520);
  assert.strictEqual(after.totalLength, 260);
  assert.ok(after.pages.length < before.pages.length, '删段后页数应减少');

  // 删段后：第 3 段的内容应前移到原来第 2 段的位置
  const afterLines = allLines(after.pages);
  const cFirst = afterLines.find((l) => l.blockIndex === 1);
  assert.strictEqual(cFirst.globalStart, 130, '原第 3 段应前移到 global 130');
  assert.strictEqual(cFirst.offsetStart, 0);

  // 连续性与守恒
  assertContiguous(after.pages, after.totalLength, '删段后');
  assert.strictEqual(renderedText(after.pages), a + c, '内容应为 a + c');
});

test('⑤ 删段后每页区间仍连续无缺口', () => {
  const before = paginate(blocks(cjk(400), cjk(400), cjk(400)), S, TN);
  const after = paginate(blocks(cjk(400), cjk(400)), S, TN);
  assertContiguous(before.pages, before.totalLength, '删前');
  assertContiguous(after.pages, after.totalLength, '删后');
  assert.ok(after.pages.length <= before.pages.length);
});

/* ───────── 验收⑥：可复现 ───────── */

test('⑥ 可复现：同一输入两次输出深度相等', () => {
  const list = blocks(cjk(500) + '，' + cjk(300), '第二段\n第三行');
  const r1 = paginate(list, S, TN);
  const r2 = paginate(list, S, TN);
  assert.deepStrictEqual(r1, r2, '两次输出应完全一致');
});

test('⑥ 可复现：不同输入不产生相同页数（无缓存串扰）', () => {
  const r1 = paginate(blocks(cjk(500)), S, TN);
  const r2 = paginate(blocks(cjk(300)), S, TN);
  assert.strictEqual(r1.pages.length, 4);
  assert.strictEqual(r2.pages.length, 3);
  // 再次测 500 字，结果应与第一次一致
  const r3 = paginate(blocks(cjk(500)), S, TN);
  assert.deepStrictEqual(r3, r1);
});

test('⑥ 纯函数：不修改入参 blocks 与 style', () => {
  const list = blocks(cjk(50));
  const snap = JSON.stringify(list);
  const styleSnap = JSON.stringify(S);
  paginate(list, S, TN);
  assert.strictEqual(JSON.stringify(list), snap, 'blocks 不应被修改');
  assert.strictEqual(JSON.stringify(S), styleSnap, 'style 不应被修改');
});

/* ───────── 无空白页 ───────── */

test('无空白页：尾部全空白的页被丢弃', () => {
  // 130 字正好填满 1 页，空段落会挤到第 2 页 → 第 2 页全空白 → 丢弃
  const r = paginate(blocks(cjk(130), ''), S, TN);
  assert.strictEqual(r.pages.length, 1, `应 1 页，实际 ${r.pages.length}`);
  for (const p of r.pages) {
    assert.ok(p.lines.some((l) => l.text.length > 0), '不应存在全空白页');
  }
});

test('无空白页：中间的空行所在页仍保留（有可见内容）', () => {
  const r = paginate(blocks('', '一二三'), S, TN);
  assert.strictEqual(r.pages.length, 1);
  assert.strictEqual(r.pages[0].lines.length, 2);
  assert.strictEqual(r.pages[0].lines[0].text, '');
  assert.strictEqual(r.pages[0].lines[1].text, '一二三');
});

test('空 blocks → 0 页', () => {
  const r = paginate([], S, TN);
  assert.strictEqual(r.pages.length, 0, '无 blocks 不应有页');
  assert.strictEqual(r.totalLength, 0);
});

test('全空段落 → 0 页（无可见内容）', () => {
  const r = paginate(blocks('', ''), S, TN);
  assert.strictEqual(r.pages.length, 0, '全空段落不应生成页');
});

/* ───────── 样式与对齐 ───────── */

test('段落级样式覆盖默认样式', () => {
  const list = [{ id: 'b0', type: 'p', text: '一二三', fontSize: 24, color: '#5A6B75', align: 'center' }];
  const r = paginate(list, S, TN);
  const l = r.pages[0].lines[0];
  assert.strictEqual(l.style.fontSize, 24);
  assert.strictEqual(l.style.color, '#5A6B75');
  assert.ok(Math.abs(l.height - 38.4) < 1e-9, '24 × 1.6 = 38.4');
});

test('align 影响行内 x 坐标（left / center / right）', () => {
  const mk = (align) =>
    paginate([{ id: 'b0', type: 'p', text: cjk(4), align }], S, TN).pages[0].lines[0];

  const left = mk('left');
  const center = mk('center');
  const right = mk('right');

  assert.strictEqual(left.x, TN.marginX);
  assert.ok(Math.abs(center.x - (TN.marginX + (TN.textWidth - 112) / 2)) < 1e-6, 'center x');
  assert.ok(Math.abs(right.x - (TN.marginX + TN.textWidth - 112)) < 1e-6, 'right x');
  assert.ok(left.x < center.x && center.x < right.x, 'left < center < right');
});

test('行的 y 坐标从 marginY 起逐行累加', () => {
  const r = paginate(blocks(cjk(30)), S, TN);
  const lines = r.pages[0].lines;
  assert.strictEqual(lines[0].y, TN.marginY);
  assert.ok(Math.abs(lines[1].y - (TN.marginY + 44.8)) < 1e-6);
  assert.ok(Math.abs(lines[2].y - (TN.marginY + 89.6)) < 1e-6);
});

test('letterSpacing 影响每行字数', () => {
  const tight = paginate([{ id: 'b0', type: 'p', text: cjk(30) }], S, TN);
  const loose = paginate([{ id: 'b0', type: 'p', text: cjk(30), letterSpacing: 8 }], S, TN);
  const n1 = allLines(tight.pages)[0].text.length;
  const n2 = allLines(loose.pages)[0].text.length;
  assert.strictEqual(n1, 10);
  assert.ok(n2 < n1, `字间距 8 时每行字数应减少，实际 ${n2}`);
});

/* ───────── 健壮性 ───────── */

test('行高超过文本区高时不死循环（至少放 1 行）', () => {
  const huge = { id: 'b0', type: 'p', text: '字', fontSize: 700, lineHeight: 1.6 };
  const r = paginate([huge], S, TN);
  assert.strictEqual(r.pages.length, 1, '应 1 页');
  assert.strictEqual(r.pages[0].lines.length, 1);
});

test('单行超宽（1 个字符就超宽）时仍能断行不死循环', () => {
  const narrow = Object.assign({}, TN, { textWidth: 10 });
  const r = paginate(blocks(cjk(5)), S, narrow);
  assert.ok(r.pages.length >= 1);
  assert.strictEqual(renderedText(r.pages), cjk(5), '文本应守恒');
  assertContiguous(r.pages, r.totalLength, '超宽');
});

test('非法 blocks 被忽略而不是抛错', () => {
  const r = paginate([null, undefined, { id: 'b2', type: 'p', text: '一二三' }], S, TN);
  assert.strictEqual(r.pages.length, 1);
  assert.strictEqual(renderedText(r.pages), '一二三');
});

test('text 非字符串时按空串处理', () => {
  const r = paginate([{ id: 'b0', type: 'p', text: 123 }], S, TN);
  assert.strictEqual(r.totalLength, 0);
  assert.strictEqual(r.pages.length, 0);
});

test('emoji 与代理对不破坏连续性', () => {
  const text = '今天😀很好🎉明天';
  const r = paginate(blocks(text), S, TN);
  assertContiguous(r.pages, r.totalLength, 'emoji');
  assert.strictEqual(renderedText(r.pages), text, '文本应守恒');
});

/* ───────── breakParagraph 单元行为 ───────── */

test('breakParagraph：返回行数组，含 offsetStart/offsetEnd/text/width', () => {
  const lines = breakParagraph(cjk(25), S, TN.textWidth);
  assert.strictEqual(lines.length, 3);
  for (const l of lines) {
    assert.ok(Number.isInteger(l.offsetStart) && Number.isInteger(l.offsetEnd));
    assert.ok(l.offsetEnd > l.offsetStart);
    assert.ok(l.width > 0);
    assert.strictEqual(l.width, l.text.length * 28);
  }
});

test('breakParagraph：空串返回 1 个空行', () => {
  const lines = breakParagraph('', S, TN.textWidth);
  assert.strictEqual(lines.length, 1);
  assert.strictEqual(lines[0].text, '');
  assert.strictEqual(lines[0].offsetStart, 0);
  assert.strictEqual(lines[0].offsetEnd, 0);
});

test('breakParagraph：区间首尾相接覆盖全文', () => {
  const text = cjk(37) + '，' + cjk(12);
  const lines = breakParagraph(text, S, TN.textWidth);
  assert.strictEqual(lines[0].offsetStart, 0);
  assert.strictEqual(lines[lines.length - 1].offsetEnd, text.length);
  for (let i = 1; i < lines.length; i++) {
    assert.strictEqual(lines[i].offsetStart, lines[i - 1].offsetEnd, '行区间应首尾相接');
  }
});

/* ───────── 汇总 ───────── */

note(`TN 文本区 ${TN.textWidth}×${TN.textHeight}rpx，行高 44.8 → 每页 ${Math.floor(TN.textHeight / 44.8)} 行`);
note(`500 字 → ${paginate(blocks(cjk(500)), S, TN).pages.length} 页`);
note(`3000 字 → ${paginate(blocks(cjk(3000)), S, TN).pages.length} 页`);
note(`20000 字 → ${paginate(blocks(cjk(20000)), S, TN).pages.length} 页`);

finish('ISSUE-05 paginate');
