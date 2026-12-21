/**
 * hd-switch · 手绘风格开关
 *
 * 规范：手绘速写样式 + 水彩淡填充，**不用系统原生 switch**。
 * 关闭态：纸灰底 + 炭灰描边；开启态：水彩淡填充（默认水彩蓝）。
 */

Component({
  properties: {
    /** 当前是否开启 */
    checked: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false },
    /** 开启态填充色，默认水彩蓝 */
    activeColor: { type: String, value: '#87A8B8' },
    /** 无障碍描述 */
    label: { type: String, value: '' },
  },

  data: {
    inner: false,
  },

  observers: {
    checked(v) {
      if (v !== this.data.inner) this.setData({ inner: v });
    },
  },

  methods: {
    onTap() {
      if (this.data.disabled) return;
      const next = !this.data.inner;
      this.setData({ inner: next });
      this.triggerEvent('change', { value: next });
    },
  },
});
