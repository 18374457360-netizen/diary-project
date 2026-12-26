/**
 * element-sticker · 贴纸元素（自制抠图贴纸 / 系统贴纸）
 *
 * 本轮为占位版：stickers 集合的真实图片地址（bakedFileId）由后续 Issue 接入，
 * 接入前显示占位块。几何、crop、描边/阴影参数已由 core/render 透传到 view，
 * 这里不自行计算位置。
 */

Component({
  properties: {
    /** 元素视图（core/render buildElementView 的返回值） */
    view: { type: Object, value: null },
  },

  data: {},
});
