/**
 * hd-input · 手绘风格输入框
 *
 * 规范：底色 #FDFBF7（比页面底色更浅）+ 细手绘边框 + 圆角 12rpx。
 * 不用原生 <input> 的默认外观，通过 background-color / border 覆盖。
 *
 * 支持单行（input）与多行（textarea）两种形态。
 */

Component({
  properties: {
    /** 当前值 */
    value: { type: String, value: '' },
    /** 占位文字 */
    placeholder: { type: String, value: '' },
    /** 单行 input｜多行 textarea */
    mode: { type: String, value: 'input' },
    /** 多行时的初始行数 */
    rows: { type: Number, value: 3 },
    /** 最大输入长度；-1 表示不限制 */
    maxlength: { type: Number, value: -1 },
    disabled: { type: Boolean, value: false },
    /** 是否显示右侧字数统计 */
    showCount: { type: Boolean, value: false },
    /** 聚焦时是否自动抬高（避免软键盘遮挡） */
    adjustPosition: { type: Boolean, value: true },
  },

  data: {
    focused: false,
    innerValue: '',
  },

  observers: {
    value(v) {
      // 外部受控值变化时同步到内部，避免输入被覆盖
      if (v !== this.data.innerValue) {
        this.setData({ innerValue: v });
      }
    },
  },

  methods: {
    onInput(e) {
      const v = e.detail.value || '';
      this.setData({ innerValue: v });
      this.triggerEvent('input', { value: v });
    },

    onFocus(e) {
      this.setData({ focused: true });
      this.triggerEvent('focus', e.detail);
    },

    onBlur(e) {
      this.setData({ focused: false });
      this.triggerEvent('blur', e.detail);
    },

    onConfirm(e) {
      this.triggerEvent('confirm', { value: e.detail.value || '' });
    },
  },
});
