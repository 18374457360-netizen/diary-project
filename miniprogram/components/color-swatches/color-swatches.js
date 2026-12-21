/**
 * color-swatches · 预设色板选择器
 *
 * 规范（ISSUE-02 验收⑤）：**只展示预设色，无自由取色入口**。
 * 用户调色限制在预设色板内（2026-12-11 已确认）。
 *
 * 两种模式：
 *  - body=false（默认）：文字色板，含 4 个深色扩展色
 *  - paper=true：纸色/背景色板
 *
 * 文字色板中 body=false 的颜色（对比度 < 4.5:1）在 onlyBody=true 时不展示，
 * 用于「正文文字色」场景强制只给合规色。
 */

const { PALETTE, PAPER_PALETTE } = require('../../core/theme/tokens.js');

Component({
  properties: {
    /** 当前选中色值（hex） */
    value: { type: String, value: '' },
    /** true 用纸色板，false 用文字色板 */
    paper: { type: Boolean, value: false },
    /** 只展示可用于正文的颜色（对比度 ≥ 4.5:1） */
    onlyBody: { type: Boolean, value: false },
    /** 每行几个色块 */
    columns: { type: Number, value: 5 },
    disabled: { type: Boolean, value: false },
  },

  data: {
    swatches: [],
    inner: '',
  },

  observers: {
    'paper, onlyBody'() {
      this.buildSwatches();
    },
    value(v) {
      if (v !== this.data.inner) this.setData({ inner: v });
    },
  },

  lifetimes: {
    attached() {
      this.buildSwatches();
    },
  },

  methods: {
    buildSwatches() {
      let list = this.data.paper ? PAPER_PALETTE : PALETTE;
      if (this.data.onlyBody && !this.data.paper) {
        list = list.filter((c) => c.body);
      }
      this.setData({ swatches: list });
    },

    onPick(e) {
      if (this.data.disabled) return;
      const { value, key } = e.currentTarget.dataset;
      if (value === this.data.inner) return;
      this.setData({ inner: value });
      this.triggerEvent('change', { value, key });
    },
  },
});
