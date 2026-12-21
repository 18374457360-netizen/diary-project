/**
 * hd-button · 手绘风格按钮
 *
 * 规范（docs/UI设计Token落地清单.md §5）：
 *  - 主按钮：暖棕 #C78A68 + 浅色文字
 *  - 次要按钮：白底 + 1rpx 炭灰手绘描边
 *  - 阴影：rgba(58,55,52,0.12) 弥散，禁硬阴影
 *  - 圆角：16rpx，禁直角、禁胶囊
 *  - 点击反馈：淡水彩扩散涟漪
 *
 * 不使用原生 <button>，避免系统默认样式污染。
 */

Component({
  options: {
    multipleSlots: true,
  },

  properties: {
    /** 按钮文字 */
    text: { type: String, value: '' },
    /** primary 暖棕主按钮｜ghost 白底描边次要按钮｜text 纯文字按钮 */
    type: { type: String, value: 'primary' },
    /** 尺寸：lg 48rpx 高｜md 40rpx 高（默认）｜sm 32rpx 高 */
    size: { type: String, value: 'md' },
    disabled: { type: Boolean, value: false },
    loading: { type: Boolean, value: false },
    /** 是否占满父容器宽度 */
    block: { type: Boolean, value: false },
  },

  data: {
    /** 涟漪动画状态 */
    rippleOn: false,
    rippleX: 0,
    rippleY: 0,
    rippleId: 0,
  },

  lifetimes: {
    detached() {
      // E-09：组件销毁时清理定时器，避免泄漏
      if (this._rippleTimer) {
        clearTimeout(this._rippleTimer);
        this._rippleTimer = null;
      }
    },
  },

  methods: {
    onTap(e) {
      if (this.data.disabled || this.data.loading) return;

      // 涟漪从触点扩散：需要「触点相对按钮左上角」的坐标。
      // 注意：tap 事件的 detail.x/y 等同 pageX/pageY（距文档左上角），
      // 不是相对按钮的坐标，所以必须减去按钮自身的文档偏移。
      const touch = (e.changedTouches && e.changedTouches[0]) || null;
      if (touch) {
        this.createSelectorQuery()
          .select('.hd-btn')
          .boundingClientRect((rect) => {
            if (!rect) return;
            this.playRipple(touch.pageX - rect.left, touch.pageY - rect.top);
          })
          .exec();
      } else {
        // 拿不到触点（如键盘触发）时，从中心扩散
        this.playRipple(-1, -1);
      }

      this.triggerEvent('tap', e.detail);
    },

    /**
     * 播放涟漪
     * @param {number} x 相对按钮左上角的 X（px）；传 -1 表示居中
     * @param {number} y 相对按钮左上角的 Y（px）；传 -1 表示居中
     */
    playRipple(x, y) {
      // 每次点击换 rippleId，确保连续点击时动画能重新触发
      this.setData({
        rippleOn: false,
        rippleX: x,
        rippleY: y,
        rippleId: this.data.rippleId + 1,
      });

      // 下一帧再开启，保证动画重播
      wx.nextTick(() => {
        this.setData({ rippleOn: true });
      });

      // 动画结束后移除节点。小程序没有 animationend 事件，用定时器兜底，
      // 时长与 wxss 中 --dur-base（260ms）一致。
      if (this._rippleTimer) clearTimeout(this._rippleTimer);
      this._rippleTimer = setTimeout(() => {
        this.setData({ rippleOn: false });
        this._rippleTimer = null;
      }, 320);
    },
  },
});
