/**
 * 风格微调（pkg-decor 分包）
 *
 * MVP 阶段（ISSUE-01）：分包占位页，用于验证分包配置与跳转。
 * 真实功能在 ISSUE-22 实现。
 *
 * 说明：各维度微调与实时预览
 */

Page({
  data: {
    pkg: 'pkg-decor',
    issue: 'ISSUE-22',
  },

  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
