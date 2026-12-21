/**
 * 我的贴纸（pkg-decor 分包）
 *
 * MVP 阶段（ISSUE-01）：分包占位页，用于验证分包配置与跳转。
 * 真实功能在 ISSUE-26 实现。
 *
 * 说明：贴纸管理、任意页复用、容量上限
 */

Page({
  data: {
    pkg: 'pkg-decor',
    issue: 'ISSUE-26',
  },

  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
