/**
 * ISSUE-05 验收单测 · measure（字宽表）
 *
 * 运行：node miniprogram/core/layout/__tests__/measure.test.js
 *
 * 覆盖：
 *   - 字宽表为纯 em 相对值，不依赖 Canvas / wx，同输入结果可复现
 *   - 10 字/行 的容量前提：28rpx 汉字 10 个 = 280 ≤ 296，11 个 = 308 > 296
 *   - tokenize 的 UTF-16 偏移连续、代理对不拆分
 */

const fs = require('fs');
const path = require('path');
const { assert, test, note, finish } = require('./_harness.js');
const { DEFAULT_TEXT_STYLE } = require('../constants.js');
const measure = require('../measure.js');

const { charWidth, charWidthEm, measureText, fitsWidth, lineHeightOf, tokenize, resolveStyle } = measure;

const S = Object.assign({}, DEFAULT_TEXT_STYLE); // 28rpx / 1.6 / letterSpacing 0
const W = 296; // 文本区宽度

/** 生成 n 个相同汉字 */
function cjk(n) {
  return '字'.repeat(n);
}

console.log('\n=== ISSUE-05 measure 单测 ===\n');

/* ───────── 字宽表基本性质 ───────── */

test('单个汉字宽度 = fontSize（1em）', () => {
  assert.strictEqual(charWidth('字', S), 28);
  assert.strictEqual(charWidthEm('字'), 1);
});

test('全角标点宽度 = 1em', () => {
  for (const ch of ['，', '。', '！', '？', '、', '；', '：', '（', '）', '《', '》', '「', '」']) {
    assert.strictEqual(charWidthEm(ch), 1, `${ch} 应为 1em`);
  }
});

test('半角数字/字母宽度为正且小于 1em', () => {
  for (const ch of '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const em = charWidthEm(ch);
    assert.ok(em > 0 && em < 1, `${ch} 宽度 ${em}em 应在 (0,1) 内`);
  }
});

test('半角标点宽度为正且小于 1em', () => {
  for (const ch of ',.:;!?\'"()[]{}-_/\\+=*&%#@$^~`<>') {
    const em = charWidthEm(ch);
    assert.ok(em > 0 && em < 1, `${ch} 宽度 ${em}em 应在 (0,1) 内`);
  }
});

test('空格宽度为正且小于 0.5em', () => {
  const em = charWidthEm(' ');
  assert.ok(em > 0 && em < 0.5, `空格 ${em}em 应在 (0,0.5) 内`);
});

test('窄字符（i/l/1/./,）明显窄于宽字符（m/W）', () => {
  assert.ok(charWidthEm('i') < charWidthEm('m'), 'i 应窄于 m');
  assert.ok(charWidthEm('l') < charWidthEm('W'), 'l 应窄于 W');
  assert.ok(charWidthEm('.') < charWidthEm('m'), '. 应窄于 m');
});

test('emoji 宽度 ≥ 1em（保守估宽，宁大不小）', () => {
  for (const ch of ['😀', '🎉', '🐱']) {
    assert.ok(charWidthEm(ch) >= 1, `${ch} 应 ≥ 1em，实际 ${charWidthEm(ch)}`);
  }
});

test('零宽字符宽度为 0', () => {
  for (const ch of ['\u200B', '\u200D', '\uFE0F']) {
    assert.strictEqual(charWidthEm(ch), 0, `U+${ch.codePointAt(0).toString(16)} 应为 0`);
  }
});

test('控制字符与换行宽度为 0（换行由分页处理，不占宽度）', () => {
  for (const ch of ['\n', '\r', '\t', '\u0000']) {
    assert.strictEqual(charWidthEm(ch), 0, `控制字符应宽 0，实际 ${charWidthEm(ch)}`);
  }
});

test('未收录字符有保守兜底：非零、非 NaN、且 ≥ 0.5em', () => {
  // 拉丁扩展、希腊、西里尔、泰文等均无逐字表，走兜底
  for (const ch of ['é', 'Ω', 'Д', 'ก', 'ｱ', '½']) {
    const em = charWidthEm(ch);
    assert.ok(Number.isFinite(em), `${ch} 宽度应为有限数`);
    assert.ok(em >= 0.5, `${ch} 兜底宽度 ${em}em 应 ≥ 0.5em`);
  }
});

test('字宽为 em 比例：fontSize 翻倍则宽度翻倍', () => {
  const s2 = Object.assign({}, S, { fontSize: 56 });
  assert.strictEqual(charWidth('字', s2), 56);
  const ratio = charWidth('a', s2) / charWidth('a', S);
  assert.ok(Math.abs(ratio - 2) < 1e-9, `比例应为 2，实际 ${ratio}`);
});

/* ───────── measureText ───────── */

test('measureText：n 个汉字 = n × fontSize', () => {
  assert.strictEqual(measureText(cjk(1), S), 28);
  assert.strictEqual(measureText(cjk(10), S), 280);
  assert.strictEqual(measureText(cjk(13), S), 364);
});

test('measureText：空串宽度为 0', () => {
  assert.strictEqual(measureText('', S), 0);
});

test('measureText：混合文本 = 各字符宽度之和', () => {
  const text = '今天abc123。';
  let sum = 0;
  for (const ch of text) sum += charWidth(ch, S);
  assert.ok(Math.abs(measureText(text, S) - sum) < 1e-9, '应等于逐字累加');
});

test('letterSpacing 只加在字符之间：n 字 = Σw + ls × (n-1)', () => {
  const s = Object.assign({}, S, { letterSpacing: 4 });
  // 3 个汉字：3×28 + 4×2 = 92
  assert.strictEqual(measureText(cjk(3), s), 92);
  // 单字符不受 letterSpacing 影响
  assert.strictEqual(measureText(cjk(1), s), 28);
});

test('letterSpacing 为 0 时与默认一致', () => {
  const s = Object.assign({}, S, { letterSpacing: 0 });
  assert.strictEqual(measureText(cjk(10), s), measureText(cjk(10), S));
});

test('measureText 结果恒为有限非负数', () => {
  const text = '今天天气很好😀abc 123\n第二行';
  const w = measureText(text, S);
  assert.ok(Number.isFinite(w) && w >= 0, `宽度应有限非负，实际 ${w}`);
});

/* ───────── 容量前提：10 字/行 ───────── */

test('容量前提：10 个汉字放得下 296rpx，11 个放不下', () => {
  assert.ok(measureText(cjk(10), S) <= W, `10 字 ${measureText(cjk(10), S)} 应 ≤ ${W}`);
  assert.ok(measureText(cjk(11), S) > W, `11 字 ${measureText(cjk(11), S)} 应 > ${W}`);
});

test('fitsWidth：边界判定正确（含等号边界）', () => {
  assert.strictEqual(fitsWidth(cjk(10), S, W), true);
  assert.strictEqual(fitsWidth(cjk(11), S, W), false);
  // 恰好等于上限应算放得下
  assert.strictEqual(fitsWidth(cjk(10), S, 280), true);
  assert.strictEqual(fitsWidth(cjk(10), S, 279.999), false);
});

test('fitsWidth：空串恒为 true', () => {
  assert.strictEqual(fitsWidth('', S, 0), true);
});

/* ───────── 行高 ───────── */

test('lineHeightOf = fontSize × lineHeight（28 × 1.6 = 44.8）', () => {
  assert.ok(Math.abs(lineHeightOf(S) - 44.8) < 1e-9, `实际 ${lineHeightOf(S)}`);
});

test('lineHeightOf 随 fontSize / lineHeight 变化', () => {
  const s = Object.assign({}, S, { fontSize: 24, lineHeight: 1.5 });
  assert.ok(Math.abs(lineHeightOf(s) - 36) < 1e-9, `实际 ${lineHeightOf(s)}`);
});

/* ───────── tokenize ───────── */

test('tokenize：偏移连续且完整覆盖全文', () => {
  const text = '今天abc😀好';
  const toks = tokenize(text);
  assert.strictEqual(toks[0].start, 0, '首 token 应从 0 开始');
  assert.strictEqual(toks[toks.length - 1].end, text.length, '末 token 应到 text.length');
  for (let i = 1; i < toks.length; i++) {
    assert.strictEqual(toks[i].start, toks[i - 1].end, `token ${i} 起点应等于前一终点`);
  }
});

test('tokenize：代理对（emoji）不拆分', () => {
  const text = 'a😀b';
  const toks = tokenize(text);
  assert.strictEqual(toks.length, 3, '应为 3 个 token');
  assert.strictEqual(toks[1].ch, '😀');
  assert.strictEqual(toks[1].end - toks[1].start, 2, 'emoji 占 2 个 UTF-16 码元');
  assert.strictEqual(text.slice(toks[1].start, toks[1].end), '😀');
});

test('tokenize：空串返回空数组', () => {
  assert.deepStrictEqual(tokenize(''), []);
});

test('tokenize：每个 token 可用 slice 还原', () => {
  const text = '手账😀本abc';
  for (const t of tokenize(text)) {
    assert.strictEqual(text.slice(t.start, t.end), t.ch, 'slice 应还原 token');
  }
});

/* ───────── resolveStyle ───────── */

test('resolveStyle：block 覆盖 defaultStyle，未指定字段继承', () => {
  const st = resolveStyle(S, { fontSize: 24, color: '#5A6B75' });
  assert.strictEqual(st.fontSize, 24);
  assert.strictEqual(st.color, '#5A6B75');
  assert.strictEqual(st.lineHeight, S.lineHeight, 'lineHeight 应继承');
  assert.strictEqual(st.letterSpacing, S.letterSpacing, 'letterSpacing 应继承');
});

test('resolveStyle：block 为空时等于 defaultStyle', () => {
  assert.deepStrictEqual(resolveStyle(S, undefined), S);
  assert.deepStrictEqual(resolveStyle(S, {}), S);
});

test('resolveStyle：不修改入参（纯函数）', () => {
  const block = { fontSize: 24 };
  const snapshot = JSON.stringify(block);
  resolveStyle(S, block);
  assert.strictEqual(JSON.stringify(block), snapshot, 'block 不应被修改');
  const defSnapshot = JSON.stringify(S);
  resolveStyle(S, block);
  assert.strictEqual(JSON.stringify(S), defSnapshot, 'defaultStyle 不应被修改');
});

test('resolveStyle：非法 fontSize / lineHeight 回落到默认值', () => {
  const st = resolveStyle(S, { fontSize: 0, lineHeight: -1, letterSpacing: NaN });
  assert.strictEqual(st.fontSize, DEFAULT_TEXT_STYLE.fontSize);
  assert.strictEqual(st.lineHeight, DEFAULT_TEXT_STYLE.lineHeight);
  assert.strictEqual(st.letterSpacing, DEFAULT_TEXT_STYLE.letterSpacing);
});

/* ───────── 可复现性与依赖约束 ───────── */

test('可复现：同一输入重复调用结果严格相等', () => {
  const text = '今天去了一个很美的地方😀abc 123';
  const a = measureText(text, S);
  const b = measureText(text, S);
  assert.strictEqual(a, b, '两次测量应完全一致');
  assert.deepStrictEqual(tokenize(text), tokenize(text), '两次分词应完全一致');
});

test('不依赖 Canvas / wx：源码中无相关 API 调用', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'measure.js'), 'utf8');
  // 只查真实调用，不查注释里的「不依赖 Canvas」字样
  for (const pat of [/wx\./, /getContext\s*\(/, /createSelectorQuery/, /CanvasRenderingContext/]) {
    assert.ok(!pat.test(src), `measure.js 不应出现 ${pat}`);
  }
});

test('不依赖 Canvas / wx：在无 wx 全局环境下可正常测量', () => {
  assert.strictEqual(typeof wx, 'undefined', 'Node 环境不应有 wx');
  assert.strictEqual(measureText(cjk(10), S), 280);
});

/* ───────── 汇总 ───────── */

note(`文本区宽 ${W}rpx：10 字 = ${measureText(cjk(10), S)}rpx，11 字 = ${measureText(cjk(11), S)}rpx`);
note(`行高 = ${lineHeightOf(S)}rpx；文本区高 604rpx → ${Math.floor(604 / lineHeightOf(S))} 行`);

finish('ISSUE-05 measure');
