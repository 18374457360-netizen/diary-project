/**
 * element-video · 视频元素
 *
 * 展示封面 + 播放标记 + 时长；点击播放的真实交互留给后续 Issue，
 * 本轮只做静态渲染（几何来自 core/render 的元素视图）。
 */

Component({
  properties: {
    /** 元素视图（core/render buildElementView 的返回值） */
    view: { type: Object, value: null },
  },

  data: {},
});
