/**
 * 背景层（5 类信纸背景）
 *
 * 来源：
 *   - ISSUE-06 验收②：方格 / 横线 / 牛皮纸 / 纯色 / 渐变 5 类可切换
 *   - ISSUE-06 验收⑤：纸纹透明度 6%~10%，不抢内容
 *   - PRD 9.4：内页四周留白 32rpx，内容不顶到书页边缘
 *   - docs/UI设计Token落地清单.md：纸底 #F8F5EE、炭灰 #3A3734（代替纯黑）
 *
 * 纯函数：不依赖 wx.*，Node 中可直接单测。
 * 非法输入一律兜底并打 fallback 标记，绝不抛错阻塞渲染。
 */

const { resolvePageSpec } = require('../layout/constants.js');

/** 5 类背景，顺序即 UI 展示顺序（方格/横线/牛皮纸/纯色/渐变） */
const BG_TYPES = ['grid', 'line', 'kraft', 'plain', 'gradient'];

const BG_LABELS = {
  grid: '方格',
  line: '横线',
  kraft: '牛皮纸',
  plain: '纯色',
  gradient: '渐变',
};

/** 纸纹透明度（百分比）。验收⑤要求 6%~10% */
const TEXTURE_OPACITY = { min: 6, max: 10, default: 8 };

/** 默认纸底色 */
const PAPER_COLOR = '#F8F5EE';

/** 牛皮纸默认色（docs/UI设计Token落地清单.md 纸色板） */
const KRAFT_COLOR = '#D9BFA0';

/** 渐变默认末端色与角度 */
const GRADIENT_DEFAULT_TO = '#E6EEF2';
const GRADIENT_DEFAULT_ANGLE = 135;

/** 方格：格子边长（rpx）与钳制区间 */
const GRID_SIZE_DEFAULT = 32;
const GRID_SIZE_MIN = 16;
const GRID_SIZE_MAX = 64;

/** 横线：行距（rpx）与钳制区间。默认 44.8 = 正文 28rpx × 行高 1.6 */
const LINE_GAP_DEFAULT = 44.8;
const LINE_GAP_MIN = 24;
const LINE_GAP_MAX = 96;

/** 线条颜色：炭灰低透明度，绝不用纯黑 */
const GRID_LINE_COLOR = 'rgba(58,55,52,0.06)';
const RULE_LINE_COLOR = 'rgba(58,55,52,0.08)';
const KRAFT_FIBER_COLOR = 'rgba(58,55,52,0.03)';

const EPS = 1e-6;

/** 是否为合法十六进制色（#RGB / #RRGGBB） */
function isHexColor(v) {
  return typeof v === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v);
}

/** 数值钳制；非数字回退到 fallback */
function clampNum(v, min, max, fallback) {
  const n = typeof v === 'number' && isFinite(v) ? v : fallback;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

/**
 * 纸纹透明度钳制（验收⑤）
 * @param {number} v 百分比
 * @returns {number} 落在 [6, 10] 内；非数字回默认 8
 */
function clampTextureOpacity(v) {
  if (typeof v !== 'number' || !isFinite(v)) return TEXTURE_OPACITY.default;
  if (v < TEXTURE_OPACITY.min) return TEXTURE_OPACITY.min;
  if (v > TEXTURE_OPACITY.max) return TEXTURE_OPACITY.max;
  return v;
}

/**
 * 解析背景描述符
 *
 * @param {object|null} bg 风格包或单页覆盖给出的背景：{ type, color, gridSize, lineGap, gradientTo, angle }
 * @param {object|string} [pageSpec] 书页规格，用于横线对齐正文首行
 * @returns {object} 背景描述符
 */
function resolveBackground(bg, pageSpec) {
  const spec = resolvePageSpec(pageSpec);

  const base = {
    type: 'plain',
    color: PAPER_COLOR,
    gridSize: null,
    lineGap: null,
    gradient: null,
    insetTop: 0,
    fallback: false,
    fallbackReason: null,
  };

  if (!bg || typeof bg !== 'object') {
    return Object.assign(base, {
      fallback: true,
      fallbackReason: `背景必须是对象，实际收到 ${bg === null ? 'null' : typeof bg}`,
    });
  }

  const rawType = bg.type;
  const typeOk = BG_TYPES.indexOf(rawType) !== -1;
  const type = typeOk ? rawType : 'plain';

  let fallback = false;
  let fallbackReason = null;
  if (!typeOk) {
    fallback = true;
    fallbackReason = `未知背景类型 "${String(rawType)}"，已兜底为 plain`;
  }

  // 颜色：非法一律回默认色
  const defaultColor = type === 'kraft' ? KRAFT_COLOR : PAPER_COLOR;
  let color = defaultColor;
  if (bg.color != null) {
    if (isHexColor(bg.color)) {
      color = bg.color;
    } else {
      fallback = true;
      fallbackReason = fallbackReason || `非法背景色 "${String(bg.color)}"，已兜底为 ${defaultColor}`;
    }
  }

  const out = Object.assign(base, { type, color, fallback, fallbackReason });

  if (type === 'grid') {
    out.gridSize = clampNum(bg.gridSize, GRID_SIZE_MIN, GRID_SIZE_MAX, GRID_SIZE_DEFAULT);
  } else if (type === 'line') {
    out.lineGap = clampNum(bg.lineGap, LINE_GAP_MIN, LINE_GAP_MAX, LINE_GAP_DEFAULT);
    // 横线必须对齐正文首行，不能顶到页边（PRD 9.4 留白）
    out.insetTop = spec.marginY;
  } else if (type === 'gradient') {
    const to = isHexColor(bg.gradientTo) ? bg.gradientTo : GRADIENT_DEFAULT_TO;
    out.gradient = {
      from: color,
      to,
      angle: clampNum(bg.angle, 0, 360, GRADIENT_DEFAULT_ANGLE),
    };
  }

  return out;
}

/**
 * 背景描述符 → 内联 CSS 字符串
 *
 * 约束：不得出现纯黑；所有线条 alpha ≤ 0.12（不抢内容）。
 *
 * @param {object} desc resolveBackground 的返回值
 * @returns {string} 内联 CSS
 */
function backgroundCss(desc) {
  const d = desc && typeof desc === 'object' && BG_TYPES.indexOf(desc.type) !== -1
    ? desc
    : resolveBackground(null);

  const color = isHexColor(d.color) ? d.color : PAPER_COLOR;

  switch (d.type) {
    case 'grid': {
      const size = clampNum(d.gridSize, GRID_SIZE_MIN, GRID_SIZE_MAX, GRID_SIZE_DEFAULT);
      return (
        `background-color:${color};` +
        `background-image:linear-gradient(to right, ${GRID_LINE_COLOR} 1rpx, transparent 1rpx),` +
        `linear-gradient(to bottom, ${GRID_LINE_COLOR} 1rpx, transparent 1rpx);` +
        `background-size:${size}rpx ${size}rpx;`
      );
    }
    case 'line': {
      const gap = clampNum(d.lineGap, LINE_GAP_MIN, LINE_GAP_MAX, LINE_GAP_DEFAULT);
      return (
        `background-color:${color};` +
        `background-image:repeating-linear-gradient(to bottom, ${RULE_LINE_COLOR} 0, ` +
        `${RULE_LINE_COLOR} 1rpx, transparent 1rpx, transparent ${gap}rpx);`
      );
    }
    case 'kraft': {
      return (
        `background-color:${color};` +
        `background-image:repeating-linear-gradient(45deg, ${KRAFT_FIBER_COLOR} 0, ` +
        `${KRAFT_FIBER_COLOR} 2rpx, transparent 2rpx, transparent 8rpx);`
      );
    }
    case 'gradient': {
      const g = d.gradient && typeof d.gradient === 'object' ? d.gradient : {};
      const from = isHexColor(g.from) ? g.from : color;
      const to = isHexColor(g.to) ? g.to : GRADIENT_DEFAULT_TO;
      const angle = clampNum(g.angle, 0, 360, GRADIENT_DEFAULT_ANGLE);
      return (
        `background-color:${color};` +
        `background-image:linear-gradient(${angle}deg, ${from}, ${to});`
      );
    }
    case 'plain':
    default:
      return `background-color:${color};`;
  }
}

module.exports = {
  BG_TYPES,
  BG_LABELS,
  TEXTURE_OPACITY,
  PAPER_COLOR,
  KRAFT_COLOR,
  resolveBackground,
  backgroundCss,
  clampTextureOpacity,
  EPS,
};
