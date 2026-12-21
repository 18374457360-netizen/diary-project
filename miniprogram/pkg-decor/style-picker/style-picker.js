/**
 * 选择风格（pkg-decor 分包）
 *
 * MVP 阶段（ISSUE-01）：分包占位页，用于验证分包配置与跳转。
 * 真实功能在 ISSUE-20 实现。
 *
 * 说明：韩系 ins / 像素风 / 日系 y2k
 */

Page({
  data: {
    pkg: 'pkg-decor',
    issue: 'ISSUE-20',
  },

  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
