/**
 * element-image · 图片元素
 *
 * 几何（left / top / width / height / rotate / opacity / zIndex）全部来自
 * core/render 的元素视图，本组件只负责把图画进去。
 *
 * 优先用缩略图（thumbFileId），没有再回退原图（fileId）；
 * 两者都没有时显示占位块（初版占位样式，真实数据由后续 Issue 接入）。
 */

Component({
  properties: {
    /** 元素视图（core/render buildElementView 的返回值） */
    view: { type: Object, value: null },
  },

  data: {},
});
