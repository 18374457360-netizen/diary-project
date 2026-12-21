/**
 * 素材中心（pkg-decor 分包）
 *
 * MVP 阶段（ISSUE-01）：分包占位页，用于验证分包配置与跳转。
 * 真实功能在 ISSUE-18 实现。
 *
 * 说明：背景 / 版式 / 装饰 / 边框，全部代码绘制
 */

Page({
  data: {
    pkg: 'pkg-decor',
    issue: 'ISSUE-18',
  },

  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
