/**
 * 抠图（pkg-cutout 分包）
 *
 * MVP 阶段（ISSUE-01）：分包占位页，用于验证分包配置与跳转。
 * 真实功能在 ISSUE-24 实现。
 *
 * 说明：端侧推理（u2netp.onnx，模型运行时下载到 USER_DATA_PATH）
 */

Page({
  data: {
    pkg: 'pkg-cutout',
    issue: 'ISSUE-24',
  },

  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
