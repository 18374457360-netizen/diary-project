/**
 * 月度手账册 · 阅览
 *
 * MVP 阶段（ISSUE-01）：脚手架骨架页。
 * 真实阅览逻辑（页序列、虚拟化、翻页）在 ISSUE-09 实现。
 */

Page({
  data: {
    month: '',
  },

  onLoad(query) {
    // 例：/pages/book/book?month=2026-12
    this.setData({ month: (query && query.month) || '(未指定)' });
  },

  goShelf() {
    wx.navigateBack({ delta: 1 });
  },

  goEdit() {
    wx.navigateTo({ url: '/pkg-editor/entry-edit/entry-edit' });
  },
});
