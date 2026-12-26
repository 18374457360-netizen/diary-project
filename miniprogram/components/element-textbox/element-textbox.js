/**
 * element-textbox · 文本框元素（气泡）
 *
 * 文本与气泡样式来自 view.payload，几何来自 view.style；
 * 本组件不做排版，气泡内文字由 WXSS 控制换行（贴纸类文本框不参与正文流式排版）。
 */

Component({
  properties: {
    /** 元素视图（core/render buildElementView 的返回值） */
    view: { type: Object, value: null },
  },

  data: {},
});
