/**
 * 生活多媒体手账本小程序 —— App 入口
 *
 * MVP 阶段说明：
 *  - openid 尚未接入（ISSUE-29 静默登录在第二批），本地用固定占位 'local'
 *  - 不做登录、不做网络请求，全部数据本地存储（ISSUE-04）
 */

const { initRepo } = require('./core/repo/index.js');

App({
  globalData: {
    /** 本地占位 openid；ISSUE-29 接入静默登录后替换为真实 openid */
    openid: 'local',
    /** 仓储层实例，onLaunch 初始化后可用 */
    repo: null,
    /** 运行环境信息，调试用 */
    env: null,
  },

  onLaunch() {
    const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync();
    this.globalData.env = {
      sdkVersion: info.SDKVersion,
      platform: info.platform,
      model: info.model,
    };

    this.globalData.repo = initRepo({ openid: this.globalData.openid });

    if (typeof wx.getAppBaseInfo !== 'function') {
      console.warn('[app] wx.getAppBaseInfo 不可用，已降级 getSystemInfoSync');
    }
  },

  onShow() {
    // MVP 阶段无需处理；ISSUE-28 密码锁接入后在此判断前后台切换加锁
  },

  onHide() {
    // MVP 阶段无需处理
  },
});
