/**
 * 图片批注（pkg-editor 分包）
 *
 * MVP 阶段（ISSUE-01）：分包占位页，用于验证分包配置与跳转。
 * 真实功能在 ISSUE-17 实现。
 *
 * 说明：多段批注、跟随图片缩放
 */

Page({
  data: {
    pkg: 'pkg-editor',
    issue: 'ISSUE-17',
  },

  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
