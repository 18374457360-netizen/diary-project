/**
 * 页面与双页视图组装
 *
 * 来源：
 *   - ISSUE-06：page-spread（双页容器 + 书脊装订线）与 page-renderer（单页三层）
 *   - PRD 9.4：屏宽 750rpx − 书脊 20rpx → 每页 360rpx；内页四周留白 32rpx
 *   - ISSUE-05 接口约定：按 pages[i].lines[] 逐行 nowrap 渲染，渲染层不自行折行
 *
 * 层序（验收④）：背景（纸色 → 纸纹 → 图案）< 文字 < 元素
 *
 * 纯函数：不依赖 wx.*，Node 中可直接单测；不修改入参。
 */

const { resolvePageSpec } = require('../layout/constants.js');
const { resolveBackground, backgroundCss, clampTextureOpacity } = require('./background.js');
const { buildElementViews } = require('./elements.js');

/** 渲染层版本号：视图结构或层序任一变化都必须递增 */
const RENDER_VERSION = 'render_v1';

/** 三层叠放顺序与 z 值（验收④） */
const LAYER_Z = { bg: 0, text: 1, element: 2 };
const LAYER_ORDER = ['bg', 'text', 'element'];

/** 书脊装订线：20rpx 宽、淡淡炭灰虚线（PRD 9.4） */
const SPINE = {
  width: 20,
  color: 'rgba(58,55,52,0.35)',
  style: 'dashed',
};

/** 正文兜底色：炭灰，代替纯黑 */
const INK_COLOR = '#3A3734';

/** 字号兜底（rpx） */
const FONT_SIZE_FALLBACK = 28;

const EPS = 1e-6;

function num(v, fallback) {
  return typeof v === 'number' && isFinite(v) ? v : fallback;
}

function isHexColor(v) {
  return typeof v === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v);
}

/** 是否为纯黑（禁用清单：纯黑 #000000 大面积使用） */
function isPureBlack(v) {
  if (typeof v !== 'string') return false;
  const s = v.trim().toLowerCase();
  return s === '#000' || s === '#000000' || s === 'black' || s === 'rgb(0,0,0)';
}

/**
 * 三层描述（验收④）
 * @returns {Array<{key:string, z:number}>}
 */
function describeLayers() {
  return LAYER_ORDER.map((key) => ({ key, z: LAYER_Z[key] }));
}

/**
 * 单行 → 内联 CSS 串
 *
 * 关键约束：
 *   - 必须 white-space:nowrap —— 引擎是排版唯一权威，渲染层不自行折行
 *   - 不写 width —— 字宽表有 ±5% 偏差，写死宽度会裁掉文字
 *   - 不写 text-align —— x 已由引擎按对齐方式算好
 *
 * @param {object} line 布局引擎产出的行
 * @returns {string}
 */
function lineStyle(line) {
  const l = line && typeof line === 'object' ? line : {};
  const st = l.style && typeof l.style === 'object' ? l.style : {};

  const x = num(l.x, 0);
  const y = num(l.y, 0);
  const fontSize = num(st.fontSize, FONT_SIZE_FALLBACK);
  const height = num(l.height, fontSize * num(st.lineHeight, 1.6));
  const letterSpacing = num(st.letterSpacing, 0);

  let color = INK_COLOR;
  if (isHexColor(st.color) && !isPureBlack(st.color)) color = st.color;

  let css =
    `left:${x}rpx;top:${y}rpx;` +
    `height:${height}rpx;line-height:${height}rpx;` +
    `font-size:${fontSize}rpx;color:${color};` +
    `letter-spacing:${letterSpacing}rpx;` +
    `white-space:nowrap;`;

  // 字体族：system 交给 WXSS 的 --font-body-family，不写内联
  if (typeof st.fontFamily === 'string' && st.fontFamily && st.fontFamily !== 'system') {
    css += `font-family:${st.fontFamily};`;
  }

  return css;
}

/**
 * 跨中缝连续性校验（验收①）
 *
 * @param {object|null} left 左页视图（或任意带 kind / lines 的对象）
 * @param {object|null} right 右页视图
 * @returns {{continuous: boolean|null, leftEnd: number|null, rightStart: number|null, note: string|null}}
 */
function checkContinuity(left, right) {
  const none = { continuous: null, leftEnd: null, rightStart: null, note: null };

  if (!left || !right) {
    return Object.assign({}, none, { note: '缺页，不判定连续性' });
  }
  if (left.kind !== 'text' || right.kind !== 'text') {
    return Object.assign({}, none, { note: '右页不是文字页（媒体页/空位），不判定文字连续性' });
  }

  const ll = Array.isArray(left.lines) ? left.lines : [];
  const rl = Array.isArray(right.lines) ? right.lines : [];
  if (ll.length === 0 || rl.length === 0) {
    return Object.assign({}, none, { note: '有一侧没有文字行，不判定连续性' });
  }

  const leftEnd = num(ll[ll.length - 1].globalEnd, null);
  const rightStart = num(rl[0].globalStart, null);

  if (leftEnd === null || rightStart === null) {
    return Object.assign({}, none, { note: '缺少 globalStart / globalEnd，无法判定' });
  }

  const continuous = Math.abs(leftEnd - rightStart) < EPS;
  return {
    continuous,
    leftEnd,
    rightStart,
    note: continuous ? null : `中缝出现缺口：左页末行止于 ${leftEnd}，右页首行起于 ${rightStart}`,
  };
}

/**
 * 单页视图
 *
 * @param {object} page 布局引擎产出的页
 * @param {object} [entry] 原始 entry（提供元素内容）
 * @param {object|string} [pageSpec] 书页规格
 * @param {object} [options] { textureOpacity }
 * @returns {object} 页面视图
 */
function buildPageView(page, entry, pageSpec, options) {
  const p = page && typeof page === 'object' ? page : {};
  const spec = resolvePageSpec(pageSpec);
  const opts = options && typeof options === 'object' ? options : {};
  const src = entry && typeof entry === 'object' ? entry : {};

  const bg = resolveBackground(p.bg, spec);

  const engineLines = Array.isArray(p.lines) ? p.lines : [];
  const lines = engineLines.map((ln, i) => {
    const l = ln && typeof ln === 'object' ? ln : {};
    const blockId = l.blockId != null ? String(l.blockId) : 'b';
    return {
      key: `${blockId}:${num(l.offsetStart, 0)}:${i}`,
      text: typeof l.text === 'string' ? l.text : '',
      style: lineStyle(l),
      geometry: {
        x: num(l.x, 0),
        y: num(l.y, 0),
        width: num(l.width, 0),
        height: num(l.height, 0),
      },
      blockIndex: num(l.blockIndex, 0),
      blockId,
      offsetStart: num(l.offsetStart, 0),
      offsetEnd: num(l.offsetEnd, 0),
      globalStart: num(l.globalStart, 0),
      globalEnd: num(l.globalEnd, 0),
      hardBreak: l.hardBreak === true,
    };
  });

  const elements = buildElementViews(p.boxes, src.elements);

  return {
    pageKey: p.pageKey != null ? String(p.pageKey) : `page#${num(p.index, 0)}`,
    index: num(p.index, 0),
    side: p.side === 'right' ? 'right' : 'left',
    kind: p.kind === 'media' ? 'media' : 'text',
    date: p.date || null,
    width: spec.width,
    height: spec.height,
    bg,
    bgCss: backgroundCss(bg),
    bgInsetTop: bg.insetTop,
    textureOpacity: clampTextureOpacity(opts.textureOpacity),
    layers: describeLayers(),
    contentBox: {
      left: spec.marginX,
      top: spec.marginY,
      width: spec.textWidth,
      height: spec.textHeight,
    },
    textRange: p.textRange || null,
    usedHeight: num(p.usedHeight, 0),
    lines,
    elements,
  };
}

/**
 * 一组双页视图
 *
 * @param {object} layoutResult 布局引擎的 LayoutResult
 * @param {object} [entry] 原始 entry
 * @param {number} spreadIndex 第几组双页（0 起）
 * @param {object} [options]
 * @returns {object} 双页视图；越界时左右页位为 null
 */
function buildSpreadView(layoutResult, entry, spreadIndex, options) {
  const lr = layoutResult && typeof layoutResult === 'object' ? layoutResult : {};
  const pages = Array.isArray(lr.pages) ? lr.pages : [];
  const spec = resolvePageSpec(lr.pageSpec);
  const i = num(spreadIndex, 0);

  const total = Math.ceil(pages.length / 2);
  const leftPage = pages[i * 2];
  const rightPage = pages[i * 2 + 1];

  const left = leftPage ? buildPageView(leftPage, entry, spec, options) : null;
  const right = rightPage ? buildPageView(rightPage, entry, spec, options) : null;

  return {
    index: i,
    total,
    pageWidth: spec.width,
    pageHeight: spec.height,
    spine: Object.assign({}, SPINE),
    left,
    right,
    continuity: checkContinuity(left, right),
  };
}

/**
 * 全部双页视图
 *
 * @param {object} layoutResult
 * @param {object} [entry]
 * @param {object} [options]
 * @returns {Array} 双页视图数组；无内容时为空数组（规则 6）
 */
function renderSpreads(layoutResult, entry, options) {
  const lr = layoutResult && typeof layoutResult === 'object' ? layoutResult : {};
  const pages = Array.isArray(lr.pages) ? lr.pages : [];
  const total = Math.ceil(pages.length / 2);
  const out = [];
  for (let i = 0; i < total; i++) out.push(buildSpreadView(lr, entry, i, options));
  return out;
}

module.exports = {
  RENDER_VERSION,
  LAYER_Z,
  LAYER_ORDER,
  SPINE,
  INK_COLOR,
  describeLayers,
  lineStyle,
  checkContinuity,
  buildPageView,
  buildSpreadView,
  renderSpreads,
};
