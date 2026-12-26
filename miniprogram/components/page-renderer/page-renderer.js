/**
 * page-renderer · 单页渲染（纸色 + 纸纹 + 5 类背景 + 文字层 + 元素层）
 *
 * 职责：把单页视图（core/render 的 buildPageView 产出）按三层摆出来，
 * 本身不做任何排版计算，也不改写几何。
 *
 * 层序（ISSUE-06 验收④）：背景 < 文字 < 元素，z 值来自视图的 layers。
 *
 * ⚠️ 与 ISSUE-05 的接口约定：
 *   文字按 page.lines[] 逐行渲染，每行 white-space: nowrap，
 *   渲染层绝不自行折行 —— 布局引擎是排版的唯一权威。
 */

Component({
  properties: {
    /** 单页视图（core/render buildPageView 的返回值） */
    page: { type: Object, value: null },
  },

  data: {},
});
