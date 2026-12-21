/**
 * hd-slider · 手绘风格滑块
 *
 * 规范：不用系统原生 slider。手绘轨道 + 水彩填充 + 手绘圆钮。
 *
 * 交互：bindtouchstart / bindtouchmove 计算相对轨道的比例，
 * 松手后触发 change。用 Touch.pageX（距文档左上角）减去轨道自身 left，
 * 换算成 0~1 比例。
 */

Component({
  properties: {
    /** 当前值 */
    value: { type: Number, value: 0 },
    min: { type: Number, value: 0 },
    max: { type: Number, value: 100 },
    /** 步长；0 表示连续 */
    step: { type: Number, value: 1 },
    disabled: { type: Boolean, value: false },
    /** 填充色，默认暖棕 */
    activeColor: { type: String, value: '#C78A68' },
    /** 是否显示当前值 */
    showValue: { type: Boolean, value: false },
  },

  data: {
    inner: 0,
    /** 0~1，用于样式定位 */
    percent: 0,
    dragging: false,
    trackLeft: 0,
    trackWidth: 0,
  },

  lifetimes: {
    ready() {
      this.measure();
    },
  },

  observers: {
    value(v) {
      const clamped = this.clamp(v);
      if (clamped !== this.data.inner) {
        this.setData({ inner: clamped, percent: this.toPercent(clamped) });
      }
    },
  },

  methods: {
    clamp(v) {
      const { min, max, step } = this.data;
      let n = Number(v);
      if (Number.isNaN(n)) n = min;
      n = Math.min(max, Math.max(min, n));
      if (step > 0) {
        const steps = Math.round((n - min) / step);
        n = min + steps * step;
        n = Math.min(max, Math.max(min, n));
      }
      // 消除浮点误差
      return Math.round(n * 1000) / 1000;
    },

    toPercent(v) {
      const { min, max } = this.data;
      if (max === min) return 0;
      return ((v - min) / (max - min)) * 100;
    },

    measure() {
      this.createSelectorQuery()
        .select('.hd-slider__track')
        .boundingClientRect((rect) => {
          if (!rect || !rect.width) return;
          this.setData({ trackLeft: rect.left, trackWidth: rect.width });
        })
        .exec();
    },

    onTouchStart(e) {
      if (this.data.disabled) return;
      this.setData({ dragging: true });
      this.measure();
      this.updateByTouch(e);
    },

    onTouchMove(e) {
      if (this.data.disabled || !this.data.dragging) return;
      this.updateByTouch(e);
    },

    onTouchEnd() {
      if (!this.data.dragging) return;
      this.setData({ dragging: false });
      this.triggerEvent('change', { value: this.data.inner });
    },

    updateByTouch(e) {
      const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!touch || !this.data.trackWidth) return;
      const ratio = (touch.pageX - this.data.trackLeft) / this.data.trackWidth;
      const { min, max } = this.data;
      const next = this.clamp(min + ratio * (max - min));
      if (next === this.data.inner) return;
      this.setData({ inner: next, percent: this.toPercent(next) });
      this.triggerEvent('input', { value: next });
    },
  },
});
