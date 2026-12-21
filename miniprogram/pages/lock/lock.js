/**
 * 解锁页
 *
 * 为什么在主包：冷启动必经页，密码锁启用后每次启动都要走这里，
 * 放分包会导致首屏多一次分包下载。
 *
 * MVP 阶段（ISSUE-01）：骨架页。真实密码 / 恢复码 / 生物解锁在 ISSUE-28 实现，
 * 届时本页面接入 core/crypto 与 core/repo/users。
 */

Page({
  data: {
    locked: false,
  },

  onLoad() {
    // ISSUE-28 接入后：读取本地安全设置判断是否需要解锁
    this.setData({ locked: false });
  },

  onUnlock() {
    // ISSUE-28 接入后：校验密码 / 恢复码 / 生物识别
    wx.navigateBack({
      delta: 1,
      fail: () => wx.reLaunch({ url: '/pages/shelf/shelf' }),
    });
  },
});
