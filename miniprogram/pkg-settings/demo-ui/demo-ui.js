/**
 * 组件演示页（ISSUE-02 验收用）
 *
 * 用途：集中展示 6 个手绘基础组件 + 纸纹背景，逐条自查禁用清单：
 *   ① 无纯黑 ② 无直角 ③ 无硬阴影 ④ 无胶囊圆角 ⑤ 无系统默认控件样式
 *
 * 放在主包，验收后保留为内部页（不作为对外页面）。
 */

Page({
  data: {
    inputValue: '',
    multiValue: '',
    switchOn: false,
    sliderValue: 30,
    bodyColor: '#3A3734',
    paperColor: '#F8F5EE',
    dialogResult: '(未操作)',
  },

  onReady() {
    this.dialog = this.selectComponent('#demoDialog');
  },

  onInput(e) {
    this.setData({ inputValue: e.detail.value });
  },

  onMultiInput(e) {
    this.setData({ multiValue: e.detail.value });
  },

  onSwitchChange(e) {
    this.setData({ switchOn: e.detail.value });
  },

  onSliderInput(e) {
    this.setData({ sliderValue: e.detail.value });
  },

  onSliderChange(e) {
    this.setData({ sliderValue: e.detail.value });
  },

  onBodyColor(e) {
    this.setData({ bodyColor: e.detail.value });
  },

  onPaperColor(e) {
    this.setData({ paperColor: e.detail.value });
  },

  openDialog() {
    if (this.dialog) this.dialog.open();
  },

  onDialogConfirm() {
    this.setData({ dialogResult: '点了确定' });
  },

  onDialogCancel() {
    this.setData({ dialogResult: '点了取消' });
  },
});
