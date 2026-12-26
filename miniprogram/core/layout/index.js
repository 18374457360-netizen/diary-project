/**
 * 布局引擎统一入口
 *
 * 用法（渲染层 / 编辑页）：
 *   const { layout } = require('./core/layout/index.js');
 *   const result = layout(entry, style, 'TN');
 *   // result.pages[i].lines  —— 逐行渲染数据（引擎是排版唯一权威，按行 nowrap 渲染）
 *   // result.pages[i].textRange —— PRD 6.5 结构，只用于渲染，不作为操作锚点
 *   // result.pages[i].boxes —— 媒体页元素盒
 *
 * 纯函数：不依赖 wx.*，不修改入参，同一输入输出完全一致。
 *
 * 硬规则落地（PRD 1.2）：
 *   规则 2  长正文双页跨页连续，无页数上限
 *   规则 3  媒体/贴纸一律禁止跨页
 *   规则 4  文字跨页后，所有多媒体素材全部另起全新单页
 *   规则 6  无内容日期不生成页、不占位、不显示日期
 *   规则 9  文字不足一页保留留白
 *   规则 10 有内容的日期至少生成一面
 *
 * 页是派生数据：LayoutResult 仅在内存，不落库（PRD 6.2）。
 */

const {
  ENGINE_VERSION,
  DEFAULT_TEXT_STYLE,
  DEFAULT_BG,
  TEXT_SOFT_MAX,
  WARN,
  PAGE_SPECS,
  resolvePageSpec,
} = require('./constants.js');
const { paginate, breakParagraph } = require('./paginate.js');
const { placeElements, clampElement, safeAreaOf } = require('./place.js');
const measure = require('./measure.js');

/**
 * 解析单页背景
 * 优先级：entry.pageOverrides[index] > style.bg > DEFAULT_BG
 */
function resolveBg(style, pageOverrides, index) {
  const base = style && style.bg && typeof style.bg === 'object' ? style.bg : DEFAULT_BG;
  const bg = { type: base.type || DEFAULT_BG.type, color: base.color || DEFAULT_BG.color };

  const ov = pageOverrides && pageOverrides[String(index)];
  if (ov && typeof ov === 'object') {
    if (ov.gridType) bg.type = ov.gridType;
    if (ov.bgColor) bg.color = ov.bgColor;
    if (ov.type) bg.type = ov.type;
    if (ov.color) bg.color = ov.color;
  }
  return bg;
}

/**
 * 布局主函数
 *
 * @param {object} entry 每日手账记录（PRD 6.3）
 * @param {object|null} [style] 风格包（可空，缺省用默认背景）
 * @param {string|object} [pageSpec] 'TN' | 'A5' | 覆盖对象，默认 TN
 * @returns {object} LayoutResult（PRD 6.5）
 */
function layout(entry, style, pageSpec) {
  if (!entry || typeof entry !== 'object') {
    throw new Error('[layout] entry 必填且必须是对象');
  }

  const spec = resolvePageSpec(pageSpec);
  const entryId = entry._id || entry.id || entry.date || 'entry';
  const styleId = entry.styleId || (style && style.id) || 'style_default';

  const textFlow = entry.textFlow && typeof entry.textFlow === 'object' ? entry.textFlow : {};
  const blocks = Array.isArray(textFlow.blocks) ? textFlow.blocks : [];
  const elements = Array.isArray(entry.elements) ? entry.elements : [];
  const pageOverrides = entry.pageOverrides && typeof entry.pageOverrides === 'object' ? entry.pageOverrides : {};

  const defaultStyle = textFlow.defaultStyle && typeof textFlow.defaultStyle === 'object'
    ? textFlow.defaultStyle
    : DEFAULT_TEXT_STYLE;

  /* ── 文字页 ── */
  const textResult = paginate(blocks, defaultStyle, spec);
  const warnings = textResult.warnings.slice();

  /* ── 媒体页（规则 4：一律另起新页，排在全部文字页之后） ── */
  const mediaResult = placeElements(elements, spec);
  for (const w of mediaResult.warnings) warnings.push(w);

  /* ── 组装 pages ── */
  const pages = [];

  for (const tp of textResult.pages) {
    pages.push({
      pageKey: `${entryId}#${pages.length}`,
      index: pages.length,
      side: pages.length % 2 === 0 ? 'left' : 'right',
      date: entry.date || null,
      kind: 'text',
      bg: resolveBg(style, pageOverrides, pages.length),
      textRange: tp.textRange,
      globalStart: tp.globalStart,
      globalEnd: tp.globalEnd,
      lines: tp.lines,
      usedHeight: tp.usedHeight,
      elements: [],
      boxes: [],
    });
  }

  for (const mp of mediaResult.pages) {
    pages.push({
      pageKey: `${entryId}#${pages.length}`,
      index: pages.length,
      side: pages.length % 2 === 0 ? 'left' : 'right',
      date: entry.date || null,
      kind: 'media',
      bg: resolveBg(style, pageOverrides, pages.length),
      textRange: null,
      globalStart: null,
      globalEnd: null,
      lines: [],
      usedHeight: 0,
      elements: mp.elementIds.slice(),
      boxes: mp.boxes,
    });
  }

  /* ── spreads：两两成组；奇数页时末组右位为 null（不伪造空白页） ── */
  const spreads = [];
  for (let i = 0; i < pages.length; i += 2) {
    spreads.push([pages[i].pageKey, pages[i + 1] ? pages[i + 1].pageKey : null]);
  }

  /* ── 文字软上限告警（不硬拦） ── */
  if (textResult.totalLength > TEXT_SOFT_MAX) {
    warnings.push({
      code: WARN.TEXT_SOFT_MAX,
      length: textResult.totalLength,
      limit: TEXT_SOFT_MAX,
    });
  }

  return {
    entryId,
    styleId,
    engineVersion: ENGINE_VERSION,
    date: entry.date || null,
    pageSpec: spec,
    pages,
    spreads,
    warnings,
    stats: {
      textLength: textResult.totalLength,
      coveredLength: textResult.coveredLength,
      lineCount: textResult.lineCount,
      textPageCount: textResult.pages.length,
      mediaPageCount: mediaResult.pages.length,
      pageCount: pages.length,
      elementCount: elements.length,
    },
  };
}

/**
 * 是否需要重排
 *
 * 引擎版本或书页规格变化都会改变分页结果，缓存的 LayoutResult 不可继续使用。
 *
 * @param {object|null} cached 已缓存的 LayoutResult
 * @param {string} [engineVersion] 当前引擎版本
 * @param {string|object} [pageSpec] 当前书页规格
 * @returns {boolean}
 */
function needsRelayout(cached, engineVersion, pageSpec) {
  if (!cached || typeof cached !== 'object') return true;
  if (cached.engineVersion !== (engineVersion || ENGINE_VERSION)) return true;
  if (pageSpec != null) {
    const spec = resolvePageSpec(pageSpec);
    const cs = cached.pageSpec;
    if (!cs || cs.key !== spec.key || cs.width !== spec.width || cs.height !== spec.height) return true;
  }
  return false;
}

module.exports = {
  layout,
  needsRelayout,
  ENGINE_VERSION,
  PAGE_SPECS,
  resolvePageSpec,
  // 细分能力，供编辑页 / 渲染层按需使用
  paginate,
  breakParagraph,
  placeElements,
  clampElement,
  safeAreaOf,
  measure,
};
