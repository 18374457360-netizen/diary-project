/**
 * 设置（pkg-settings 分包）
 *
 * MVP 阶段（ISSUE-01）：分包占位页，用于验证分包配置与跳转。
 * 真实功能在 ISSUE-32 实现。
 *
 * 说明：权限管理、翻页动画开关、水印说明
 */

Page({
  data: {
    pkg: 'pkg-settings',
    issue: 'ISSUE-32',
  },

  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
