/**
 * 文字测量（字宽表）
 *
 * 设计要点：
 *  1. 纯 em 相对值字宽表，宽度 = em × fontSize，不依赖画布测量，
 *     因此在 Node / 模拟器 / 真机三端结果完全一致，引擎输出可复现。
 *  2. 字宽表是近似值（对系统无衬线字体的经验拟合，偏差约 ±5%）。
 *     引擎是排版的唯一权威：渲染层按引擎给出的 lines 逐行 nowrap 渲染，
 *     偏差只表现为行尾留白不均，不会造成错行或跨页错位。
 *  3. 未知字符一律保守估宽（宁大不小），避免渲染溢出文本区。
 *
 * 字宽表来源：对系统无衬线字体（PingFang SC / SF Pro 系）advance width 的
 * 经验拟合，保留 3 位小数；不是官方度量值，渲染层不应据此做像素级对齐。
 */

/* ───────── em 宽度表（ASCII 可打印字符） ───────── */

const ASCII_EM = {
  ' ': 0.278, '!': 0.278, '"': 0.355, '#': 0.556, '$': 0.556, '%': 0.889,
  '&': 0.667, "'": 0.191, '(': 0.333, ')': 0.333, '*': 0.389, '+': 0.584,
  ',': 0.278, '-': 0.333, '.': 0.278, '/': 0.278,
  0: 0.555, 1: 0.555, 2: 0.555, 3: 0.555, 4: 0.555,
  5: 0.555, 6: 0.555, 7: 0.555, 8: 0.555, 9: 0.555,
  ':': 0.278, ';': 0.278, '<': 0.584, '=': 0.584, '>': 0.584, '?': 0.556,
  '@': 0.975,
  A: 0.667, B: 0.667, C: 0.722, D: 0.722, E: 0.667, F: 0.611, G: 0.722,
  H: 0.722, I: 0.278, J: 0.5, K: 0.667, L: 0.556, M: 0.833, N: 0.722,
  O: 0.722, P: 0.667, Q: 0.722, R: 0.667, S: 0.667, T: 0.611, U: 0.722,
  V: 0.667, W: 0.944, X: 0.667, Y: 0.667, Z: 0.611,
  '[': 0.278, '\\': 0.278, ']': 0.278, '^': 0.469, _: 0.556, '`': 0.333,
  a: 0.556, b: 0.556, c: 0.5, d: 0.556, e: 0.556, f: 0.278, g: 0.556,
  h: 0.556, i: 0.222, j: 0.222, k: 0.5, l: 0.222, m: 0.833, n: 0.556,
  o: 0.556, p: 0.556, q: 0.556, r: 0.333, s: 0.5, t: 0.278, u: 0.556,
  v: 0.5, w: 0.722, x: 0.5, y: 0.5, z: 0.5,
  '{': 0.334, '|': 0.26, '}': 0.334, '~': 0.584,
};

/** 全角字符（1em）区间：CJK 标点、假名、汉字、谚文、全角 ASCII 等 */
const FULLWIDTH_RANGES = [
  [0x1100, 0x115f], // 谚文字母
  [0x2e80, 0x303e], // CJK 部首、康熙部首、CJK 符号与标点
  [0x3041, 0x33ff], // 平假名、片假名、注音、CJK 兼容
  [0x3400, 0x4dbf], // CJK 扩展 A
  [0x4e00, 0x9fff], // CJK 统一表意文字
  [0xa000, 0xa4cf], // 彝文
  [0xac00, 0xd7a3], // 谚文音节
  [0xf900, 0xfaff], // CJK 兼容表意文字
  [0xfe30, 0xfe4f], // CJK 竖排标点
  [0xff00, 0xff60], // 全角 ASCII 与全角标点
  [0xffe0, 0xffe6], // 全角符号
];

/** emoji 区间：按 1.2em 保守估宽（emoji 实际宽度通常略大于 1em） */
const EMOJI_RANGES = [
  [0x1f000, 0x1f2ff],
  [0x1f300, 0x1faff],
  [0x2600, 0x27bf],
];

/** 零宽字符：宽度不占位 */
const ZERO_WIDTH_RANGES = [
  [0x200b, 0x200f], // 零宽空格 / ZWNJ / ZWJ / LRM / RLM
  [0x2060, 0x2064], // 不可见运算符
  [0xfe00, 0xfe0f], // 变体选择符
  [0xfeff, 0xfeff], // BOM
];

/** 兜底宽度（em）：未收录字符按半角估，宁大不小 */
const FALLBACK_EM = 0.5;

/** emoji 宽度（em） */
const EMOJI_EM = 1.2;

function inRanges(cp, ranges) {
  for (const [lo, hi] of ranges) {
    if (cp >= lo && cp <= hi) return true;
  }
  return false;
}

/**
 * 单个字符的 em 宽度（相对 fontSize 的倍数）
 * @param {string} ch 单个码点字符串（可能是代理对）
 * @returns {number} em 倍数，恒为有限非负数
 */
function charWidthEm(ch) {
  if (typeof ch !== 'string' || ch === '') return 0;
  const cp = ch.codePointAt(0);
  if (cp === undefined) return 0;

  // 控制字符（C0 / DEL / C1）不占宽度；换行由分页层处理
  if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) return 0;

  if (cp < 0x7f) {
    const em = ASCII_EM[ch];
    return em === undefined ? FALLBACK_EM : em;
  }

  if (inRanges(cp, ZERO_WIDTH_RANGES)) return 0;
  if (inRanges(cp, FULLWIDTH_RANGES)) return 1;
  if (inRanges(cp, EMOJI_RANGES)) return EMOJI_EM;

  return FALLBACK_EM;
}

/**
 * 规范化段落样式：block 字段覆盖 defaultStyle，非法值回落默认
 *
 * 纯函数：不修改任何入参。
 *
 * @param {object} defaultStyle 文字流默认样式
 * @param {object} [blockStyle] 段落级覆盖
 * @returns {object} 完整样式
 */
function resolveStyle(defaultStyle, blockStyle) {
  const base = defaultStyle || {};
  const out = Object.assign({}, base);

  const pick = (key, validator, fallback) => {
    const fromBlock = blockStyle ? blockStyle[key] : undefined;
    if (fromBlock !== undefined && validator(fromBlock)) return fromBlock;
    const fromBase = base[key];
    if (fromBase !== undefined && validator(fromBase)) return fromBase;
    return fallback;
  };

  const isPositive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const isNonNegative = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const isString = (v) => typeof v === 'string' && v !== '';

  out.fontSize = pick('fontSize', isPositive, 28);
  out.lineHeight = pick('lineHeight', isPositive, 1.6);
  out.letterSpacing = pick('letterSpacing', isNonNegative, 0);
  out.fontFamily = pick('fontFamily', isString, 'system');
  out.color = pick('color', isString, '#3A3734');
  out.align = pick('align', isString, 'left');

  return out;
}

/**
 * 把文本切成 token（按码点，代理对不拆分）
 *
 * start / end 为 UTF-16 码元偏移，可直接用于 text.slice(start, end)，
 * 保证 textRange 与原文字符串可精确互转。
 *
 * @param {string} text
 * @returns {Array<{ch:string, start:number, end:number}>}
 */
function tokenize(text) {
  const out = [];
  if (typeof text !== 'string' || text === '') return out;

  let i = 0;
  while (i < text.length) {
    const cp = text.codePointAt(i);
    const len = cp > 0xffff ? 2 : 1;
    out.push({ ch: text.slice(i, i + len), start: i, end: i + len });
    i += len;
  }
  return out;
}

/**
 * 单个 token 的像素宽度（rpx）
 * @param {string} ch
 * @param {object} style 已 resolve 的样式
 * @returns {number}
 */
function charWidth(ch, style) {
  const fontSize = style && typeof style.fontSize === 'number' ? style.fontSize : 28;
  return charWidthEm(ch) * fontSize;
}

/**
 * 文本宽度（rpx）
 *
 * 字间距只加在字符之间：n 个 token 的宽度 = Σw + letterSpacing × (n - 1)。
 * 行尾不留字间距，否则会吃掉文本区宽度。
 *
 * @param {string} text
 * @param {object} style 已 resolve 的样式
 * @returns {number}
 */
function measureText(text, style) {
  const toks = tokenize(text);
  if (toks.length === 0) return 0;

  const fontSize = style && typeof style.fontSize === 'number' ? style.fontSize : 28;
  const ls = style && typeof style.letterSpacing === 'number' ? style.letterSpacing : 0;

  let sum = 0;
  for (const t of toks) sum += charWidthEm(t.ch) * fontSize;

  return sum + ls * (toks.length - 1);
}

/**
 * 文本是否放得进给定宽度（含等号边界）
 * @param {string} text
 * @param {object} style
 * @param {number} maxWidth
 * @returns {boolean}
 */
function fitsWidth(text, style, maxWidth) {
  if (!(maxWidth > 0)) return measureText(text, style) === 0;
  return measureText(text, style) <= maxWidth + 1e-9;
}

/**
 * 行高（rpx）= fontSize × lineHeight
 * @param {object} style
 * @returns {number}
 */
function lineHeightOf(style) {
  const fontSize = style && typeof style.fontSize === 'number' ? style.fontSize : 28;
  const lh = style && typeof style.lineHeight === 'number' ? style.lineHeight : 1.6;
  return fontSize * lh;
}

module.exports = {
  ASCII_EM,
  FALLBACK_EM,
  EMOJI_EM,
  charWidthEm,
  charWidth,
  measureText,
  fitsWidth,
  lineHeightOf,
  tokenize,
  resolveStyle,
};
