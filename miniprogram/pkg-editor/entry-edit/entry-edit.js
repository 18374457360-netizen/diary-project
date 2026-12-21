/**
 * 写手账（pkg-editor 分包）
 *
 * MVP 阶段（ISSUE-01）：分包占位页，用于验证分包配置与跳转。
 * 真实功能在 ISSUE-12 实现。
 *
 * 说明：文字流编辑、段落样式、心情、一天一条、2 万字软上限
 */

Page({
  data: {
    pkg: 'pkg-editor',
    issue: 'ISSUE-12',
  },

  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
