/**
 * hd-dialog · 手绘风格弹窗
 *
 * 规范：
 *  - 底色 #F8F5EE + 纸纹，圆角 16rpx，内边距 32rpx，标题手写字体
 *  - 遮罩 rgba(58,55,52,0.4)
 *  - 弹出：淡渐入 + 缓慢缩放
 *
 * 用法：
 *   <hd-dialog id="dlg" title="提示" content="..." />
 *   this.selectComponent('#dlg').open()
 */

Component({
  options: {
    multipleSlots: true,
  },

  properties: {
    title: { type: String, value: '' },
    /** 正文文字；也可以用 slot 自定义内容 */
    content: { type: String, value: '' },
    /** 确认按钮文字 */
    confirmText: { type: String, value: '确定' },
    /** 取消按钮文字；传空字符串则不显示取消按钮 */
    cancelText: { type: String, value: '取消' },
    /** 点击遮罩是否关闭 */
    maskClosable: { type: Boolean, value: true },
    /** 是否显示关闭图标 */
    showClose: { type: Boolean, value: false },
  },

  data: {
    visible: false,
    /** 动画阶段：in 淡入中｜out 淡出中 */
    phase: '',
  },

  methods: {
    open() {
      this.setData({ visible: true, phase: 'in' });
      this.triggerEvent('open');
    },

    close(reason) {
      if (!this.data.visible) return;
      this.setData({ phase: 'out' });
      // 等淡出动画结束再真正移除节点
      setTimeout(() => {
        this.setData({ visible: false, phase: '' });
        this.triggerEvent('close', { reason: reason || 'manual' });
      }, 220);
    },

    onMaskTap() {
      if (this.data.maskClosable) this.close('mask');
    },

    onConfirm() {
      this.triggerEvent('confirm');
      this.close('confirm');
    },

    onCancel() {
      this.triggerEvent('cancel');
      this.close('cancel');
    },

    /** 阻止弹窗内部点击冒泡到遮罩 */
    noop() {},
  },
});
