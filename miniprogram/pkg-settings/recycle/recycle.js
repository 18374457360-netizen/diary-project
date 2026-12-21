/**
 * 回收站（pkg-settings 分包）
 *
 * MVP 阶段（ISSUE-01）：分包占位页，用于验证分包配置与跳转。
 * 真实功能在 ISSUE-31 实现。
 *
 * 说明：软删除恢复、30 天清理
 */

Page({
  data: {
    pkg: 'pkg-settings',
    issue: 'ISSUE-31',
  },

  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
