/**
 * 设计 Token 常量（JS 侧）
 *
 * 与 app.wxss 中的 CSS 变量保持一致。JS 侧需要用色值/尺寸时读这里，
 * 不要在业务代码里散落硬编码色值。
 *
 * 来源：docs/UI设计Token落地清单.md
 */

/* ── 色彩 ── */
const COLOR = {
  paperBg: '#F8F5EE',
  ink: '#3A3734',
  inkSub: '#6B655F',
  inputBg: '#FDFBF7',

  accent: '#C78A68',
  wcBlue: '#87A8B8',
  wcRose: '#D8A8A0',
  wcGray: '#C8C2B8',
  wcOrange: '#E8C99B',

  success: '#78A888',
  warning: '#D8A868',
  error: '#C87870',

  mask: 'rgba(58,55,52,0.4)',
  shadowSoft: 'rgba(58,55,52,0.12)',
  shadowSticker: 'rgba(58,55,52,0.15)',
};

/**
 * 用户可选色板（预设色，无自由取色入口）
 *
 * body 字段：是否允许用于正文文字。
 * 判定依据：对纸底 #F8F5EE 的对比度 ≥ 4.5:1（WCAG AA 正文标准），已用脚本实测。
 *   ink        #3A3734  10.86:1  ✅
 *   深灰蓝      #5A6B75   5.08:1  ✅
 *   深棕        #7A5A4A   5.69:1  ✅
 *   深灰绿      #4A5A4A   6.76:1  ✅
 *   深灰紫      #6A5A6A   5.87:1  ✅
 *   accent     #C78A68   2.66:1  ❌ 仅装饰/批注
 *   wcBlue     #87A8B8   2.32:1  ❌ 仅装饰/批注
 *   wcRose     #D8A8A0   1.92:1  ❌ 仅装饰/批注
 *   wcGray     #C8C2B8   1.63:1  ❌ 仅装饰/批注
 *   wcOrange   #E8C99B   1.45:1  ❌ 仅装饰/批注
 *
 * 其中 4 个深色（深灰蓝/深棕/深灰绿/深灰紫）为 2026-12-21 确认的扩展色，
 * 超出原 UI 规范的 5 主色 + 4 水彩 + 4 功能色范围。
 */
const PALETTE = [
  { key: 'ink', label: '炭灰', value: '#3A3734', body: true },
  { key: 'slate', label: '深灰蓝', value: '#5A6B75', body: true },
  { key: 'brown', label: '深棕', value: '#7A5A4A', body: true },
  { key: 'moss', label: '深灰绿', value: '#4A5A4A', body: true },
  { key: 'plum', label: '深灰紫', value: '#6A5A6A', body: true },
  { key: 'accent', label: '暖棕', value: '#C78A68', body: false },
  { key: 'wcBlue', label: '水彩蓝', value: '#87A8B8', body: false },
  { key: 'wcRose', label: '水彩粉', value: '#D8A8A0', body: false },
  { key: 'wcGray', label: '水彩灰', value: '#C8C2B8', body: false },
  { key: 'wcOrange', label: '水彩橙', value: '#E8C99B', body: false },
];

/** 纸色/背景色板（用于风格与封面调色，与文字色板不同） */
const PAPER_PALETTE = [
  { key: 'paper', label: '米白', value: '#F8F5EE' },
  { key: 'warm', label: '暖米', value: '#FFF9E6' },
  { key: 'kraft', label: '牛皮', value: '#D9BFA0' },
  { key: 'mist', label: '雾蓝', value: '#E6EEF2' },
  { key: 'blush', label: '浅粉', value: '#F7E9E6' },
  { key: 'sage', label: '灰绿', value: '#E8EDE6' },
];

/* ── 圆角 ── */
const RADIUS = {
  input: 12,
  card: 16,
  photo: 20,
  cover: 24,
};

/* ── 间距（rpx，基数 8） ── */
const SPACING = {
  xs: 8,
  sm: 16,
  md: 24,
  lg: 32,
  xl: 40,
};

/* ── 字体 ── */
const FONT = {
  titleFamily: '"ZCOOL KuaiLe", "PingFang SC", "Hiragino Sans GB", sans-serif',
  bodyFamily:
    '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
  titleSize: 44,
  labelSize: 32,
  bodySize: 28,
  tipSize: 24,
  btnSize: 30,
};

/* ── 书页规格 ── */
const PAGE = {
  width: 360, // rpx
  height: 684, // rpx，TN 1:1.9
  marginX: 32,
  marginY: 40,
  spineWidth: 20,
  ratio: 'TN',
};

/* ── 动效 ── */
const MOTION = {
  flipMs: 480, // 400–550ms 区间
  baseMs: 260,
  fastMs: 180,
};

/* ── 容量上限（PRD 第七章） ── */
const LIMIT = {
  textSoftMax: 20000, // 单日文字软上限，超出提示不硬拦
  imagePerDay: 50,
  videoPerDay: 3,
  videoMaxSec: 60,
  videoMaxBytes: 50 * 1024 * 1024,
  audioPerDay: 10,
  audioMaxSec: 300,
  elementPerPage: 30, // 单页 图片 + 贴纸 合计
  stickerLib: 200,
  stickerMaxPx: 1024,
  stickerMaxBytes: 2 * 1024 * 1024,
};

module.exports = {
  COLOR,
  PALETTE,
  PAPER_PALETTE,
  RADIUS,
  SPACING,
  FONT,
  PAGE,
  MOTION,
  LIMIT,
};
