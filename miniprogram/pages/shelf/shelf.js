/**
 * 首页 · 月度书架
 *
 * MVP 阶段（ISSUE-01）：脚手架骨架页，仅验证主包页面与分包跳转。
 * 真实书架逻辑在 ISSUE-07 实现。
 */

Page({
  data: {
    /** 分包入口清单，用于验证分包配置是否正确 */
    subpackages: [
      { name: '录入编辑', path: '/pkg-editor/entry-edit/entry-edit' },
      { name: '风格选择', path: '/pkg-decor/style-picker/style-picker' },
      { name: '素材中心', path: '/pkg-decor/material-center/material-center' },
      { name: '抠图', path: '/pkg-cutout/cutout/cutout' },
      { name: '设置', path: '/pkg-settings/settings/settings' },
      { name: '组件演示', path: '/pkg-settings/demo-ui/demo-ui' },
    ],
  },

  onLoad() {
    const app = getApp();
    this.setData({
      sdkVersion: app.globalData.env ? app.globalData.env.sdkVersion : '(未知)',
    });
  },

  goBook() {
    wx.navigateTo({ url: '/pages/book/book' });
  },

  goLock() {
    wx.navigateTo({ url: '/pages/lock/lock' });
  },

  goSub(e) {
    const { path } = e.currentTarget.dataset;
    wx.navigateTo({
      url: path,
      fail: (err) => {
        wx.showToast({ title: '分包跳转失败', icon: 'none' });
        console.error('[shelf] 分包跳转失败', path, err);
      },
    });
  },
});
