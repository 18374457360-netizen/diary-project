/**
 * 渲染层统一入口
 *
 * 用法（组件 / 页面）：
 *   const render = require('./core/render/index.js');
 *   const spreads = render.renderSpreads(layoutResult, entry);
 *   // spreads[i].left / .right  —— 单页视图，交给 page-spread 渲染
 *
 * 纯函数：不依赖 wx.*，Node 中可直接单测；不修改入参。
 *
 * 层序（ISSUE-06 验收④）：背景（纸色 → 纸纹 → 图案）< 文字 < 元素
 */

const background = require('./background.js');
const elements = require('./elements.js');
const spread = require('./spread.js');

module.exports = {
  // 主入口
  renderSpreads: spread.renderSpreads,
  buildSpreadView: spread.buildSpreadView,
  buildPageView: spread.buildPageView,

  // 版本与层序
  RENDER_VERSION: spread.RENDER_VERSION,
  LAYER_Z: spread.LAYER_Z,
  LAYER_ORDER: spread.LAYER_ORDER,
  SPINE: spread.SPINE,
  describeLayers: spread.describeLayers,

  // 连续性与行样式
  checkContinuity: spread.checkContinuity,
  lineStyle: spread.lineStyle,

  // 背景
  BG_TYPES: background.BG_TYPES,
  BG_LABELS: background.BG_LABELS,
  TEXTURE_OPACITY: background.TEXTURE_OPACITY,
  PAPER_COLOR: background.PAPER_COLOR,
  KRAFT_COLOR: background.KRAFT_COLOR,
  resolveBackground: background.resolveBackground,
  backgroundCss: background.backgroundCss,
  clampTextureOpacity: background.clampTextureOpacity,

  // 元素
  ELEMENT_COMPONENTS: elements.ELEMENT_COMPONENTS,
  SUPPORTED_TYPES: elements.SUPPORTED_TYPES,
  WAVEFORM_BAR_COUNT: elements.WAVEFORM_BAR_COUNT,
  resolveElementComponent: elements.resolveElementComponent,
  buildElementView: elements.buildElementView,
  buildElementViews: elements.buildElementViews,
  sortByZIndex: elements.sortByZIndex,
  elementStyle: elements.elementStyle,
  formatDuration: elements.formatDuration,
  normalizeWaveform: elements.normalizeWaveform,
  waveformBars: elements.waveformBars,
};
