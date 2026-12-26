/**
 * 布局引擎常量
 *
 * 来源：
 *   - PRD 9.3 字体（正文 28rpx / 行高 1.6）
 *   - PRD 9.4 书页规格（每页 360rpx 宽，TN 1:1.9 默认，A5 1:1.414 备选）
 *   - PRD 6.6 分页规则（单页元素上限 30、软上限 2 万字）
 *   - PRD 1.2 核心固定规则（规则 3/4/6/9/10）
 *
 * 全部为纯数据，不依赖 wx.*，Node 中可直接 require。
 */

/** 引擎版本号：布局算法或字宽表任一变化都必须递增，用于判断是否需要重排 */
const ENGINE_VERSION = 'layout_v1';

/**
 * 书页规格
 *
 * textWidth  = width  - marginX * 2
 * textHeight = height - marginY * 2
 *
 * 交叉验证（正文 28rpx / 行高 1.6 → 行高 44.8rpx）：
 *   TN：296 ÷ 28 = 10.57 → 10 字/行；604 ÷ 44.8 = 13.48 → 13 行 → 130 字/页
 *   A5：296 ÷ 28 = 10.57 → 10 字/行；429 ÷ 44.8 =  9.57 →  9 行 →  90 字/页
 */
const PAGE_SPECS = {
  TN: {
    key: 'TN',
    ratio: 1.9,
    width: 360,
    height: 684,
    marginX: 32,
    marginY: 40,
    textWidth: 296,
    textHeight: 604,
  },
  A5: {
    key: 'A5',
    ratio: 1.414,
    width: 360,
    height: 509,
    marginX: 32,
    marginY: 40,
    textWidth: 296,
    textHeight: 429,
  },
};

/** 默认书页规格 */
const DEFAULT_PAGE_SPEC_KEY = 'TN';

/**
 * 正文默认样式
 *
 * 行高取 1.6（PRD 9.3），不是 6.3 示例里的 1.8 ——
 * 只有 1.6 能让「13 行 ≈ 130 字/页」成立（1.8 只有 11 行）。
 */
const DEFAULT_TEXT_STYLE = {
  fontFamily: 'system',
  fontSize: 28,
  lineHeight: 1.6,
  letterSpacing: 0,
  color: '#3A3734',
  align: 'left',
};

/** 段落间距（rpx）。默认 0：段落之间不留额外空隙，行数与容量计算保持可推导 */
const DEFAULT_PARAGRAPH_SPACING = 0;

/** 默认背景（风格包未提供时） */
const DEFAULT_BG = { type: 'plain', color: '#F8F5EE' };

/**
 * 标点避头尾字符集
 *
 * NO_LINE_START：不能出现在行首（收尾类标点）
 * NO_LINE_END  ：不能出现在行尾（起始类标点）
 *
 * 策略为「推字下行」——把违规字符连同必要的前置字符推到下一行，
 * 而不是悬挂标点（悬挂会压进 32rpx 留白，违反 PRD 9.4）。
 */
const NO_LINE_START = new Set(
  ('，。、；：？！）］｝〉》」』】〕”’…—·～%‰℃°' + ',.;:!?)]}').split('')
);

const NO_LINE_END = new Set(('（［｛〈《「『【〔“‘' + '([{').split(''));

/** 单页元素上限（图片 + 贴纸等合计） */
const ELEMENT_PER_PAGE_MAX = 30;

/** 元素最小边长（rpx），缩放收敛时不允许小于此值 */
const ELEMENT_MIN_SIZE = 40;

/** 单日文字软上限：超出只给 warning，不硬拦 */
const TEXT_SOFT_MAX = 20000;

/** 浮点比较容差 */
const EPS = 1e-6;

/**
 * 规范化书页规格
 * @param {string|object} [pageSpec] 'TN' | 'A5' | 覆盖对象
 * @returns {object} 完整规格（含 textWidth / textHeight）
 */
function resolvePageSpec(pageSpec) {
  if (pageSpec == null) return Object.assign({}, PAGE_SPECS[DEFAULT_PAGE_SPEC_KEY]);

  if (typeof pageSpec === 'string') {
    const base = PAGE_SPECS[pageSpec];
    if (!base) {
      throw new Error(
        `[layout] 未知书页规格 "${pageSpec}"，可选：${Object.keys(PAGE_SPECS).join(' / ')}`
      );
    }
    return Object.assign({}, base);
  }

  if (typeof pageSpec !== 'object') {
    throw new Error('[layout] pageSpec 必须是字符串或对象');
  }

  const base = Object.assign(
    {},
    PAGE_SPECS[pageSpec.key] || PAGE_SPECS[DEFAULT_PAGE_SPEC_KEY]
  );
  const merged = Object.assign(base, pageSpec);

  // textWidth / textHeight 若未显式给出，则由 width/height 与留白推导
  if (pageSpec.textWidth == null) {
    merged.textWidth = merged.width - merged.marginX * 2;
  }
  if (pageSpec.textHeight == null) {
    merged.textHeight = merged.height - merged.marginY * 2;
  }

  if (!(merged.textWidth > 0) || !(merged.textHeight > 0)) {
    throw new Error('[layout] 书页文本区尺寸非法（textWidth / textHeight 必须 > 0）');
  }

  return merged;
}

/** 警告码 */
const WARN = {
  TEXT_SOFT_MAX: 'TEXT_SOFT_MAX',
  ELEMENT_PAGE_OVERFLOW: 'ELEMENT_PAGE_OVERFLOW',
  ELEMENT_ADJUSTED: 'ELEMENT_ADJUSTED',
  ORPHAN_UNRESOLVED: 'ORPHAN_UNRESOLVED',
  KINSOKU_UNRESOLVED: 'KINSOKU_UNRESOLVED',
};

module.exports = {
  ENGINE_VERSION,
  PAGE_SPECS,
  DEFAULT_PAGE_SPEC_KEY,
  DEFAULT_TEXT_STYLE,
  DEFAULT_PARAGRAPH_SPACING,
  DEFAULT_BG,
  NO_LINE_START,
  NO_LINE_END,
  ELEMENT_PER_PAGE_MAX,
  ELEMENT_MIN_SIZE,
  TEXT_SOFT_MAX,
  EPS,
  WARN,
  resolvePageSpec,
};
