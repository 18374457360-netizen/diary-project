/**
 * 备份（pkg-settings 分包）
 *
 * MVP 阶段（ISSUE-01）：分包占位页，用于验证分包配置与跳转。
 * 真实功能在 ISSUE-29 实现。
 *
 * 说明：静默登录、密文上传、备份列表
 */

Page({
  data: {
    pkg: 'pkg-settings',
    issue: 'ISSUE-29',
  },

  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
