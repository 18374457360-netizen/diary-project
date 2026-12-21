/**
 * paper-bg · 水彩纸纹背景
 *
 * 规范（docs/UI设计Token落地清单.md §6）：
 *   书页底色 #F8F5EE + 低透明度水彩纸纹（平铺，6%~10%）
 *
 * 实现：OffscreenCanvas 生成一张小尺寸噪点纹理（默认 128×128），
 * 转成 data URL 后作为 background-image 平铺。零外部素材、零授权。
 *
 * ⚠️ 移植坑（Spike 实测）：小程序 Canvas 2D 的绘制缓冲区默认 300×150，
 * 必须显式设置 width/height，否则生成的是错尺寸纹理。
 *
 * ⚠️ 性能：纹理只在 attached 时生成一次，之后作为 CSS 背景平铺，
 * 不在滚动/翻页路径上重绘。真机性能待 ISSUE-33 验证。
 */

Component({
  properties: {
    /** 纸底色 */
    color: { type: String, value: '#F8F5EE' },
    /** 纹理不透明度，6~10（百分比） */
    opacity: { type: Number, value: 8 },
    /** 纹理边长（px） */
    size: { type: Number, value: 128 },
    /** 是否叠加纹理；false 时只输出纯色底 */
    textured: { type: Boolean, value: true },
  },

  data: {
    /** 生成的纹理 data URL；空字符串表示降级为纯色 */
    texture: '',
    ready: false,
  },

  lifetimes: {
    attached() {
      this.setData({ ready: true });
      if (this.data.textured) {
        this.buildTexture();
      }
    },
  },

  methods: {
    buildTexture() {
      const size = Math.max(32, Math.min(512, this.data.size));

      let canvas;
      try {
        canvas = wx.createOffscreenCanvas({ type: '2d', width: size, height: size });
      } catch (e) {
        // 不支持 OffscreenCanvas 时降级为纯色，不阻塞渲染
        console.warn('[paper-bg] OffscreenCanvas 不可用，降级纯色', e);
        return;
      }

      const ctx = canvas.getContext('2d');
      // 显式设置缓冲区尺寸，避免默认 300×150
      if (canvas.width !== size) canvas.width = size;
      if (canvas.height !== size) canvas.height = size;

      // 透明底上画噪点：每个像素随机灰度 + 随机透明度
      const img = ctx.createImageData(size, size);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = Math.random();
        // 炭灰色调，与纸底协调，不用纯黑
        d[i] = 58;
        d[i + 1] = 55;
        d[i + 2] = 52;
        // 透明度：集中在低值区间，模拟纸纤维的疏密
        d[i + 3] = Math.floor(v * v * 90);
      }
      ctx.putImageData(img, 0, 0);

      // 少量横向纤维线，增强纸感
      ctx.strokeStyle = 'rgba(58,55,52,0.06)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        const y = Math.random() * size;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y + (Math.random() - 0.5) * 6);
        ctx.stroke();
      }

      try {
        const url = canvas.toDataURL('image/png');
        this.setData({ texture: url });
      } catch (e) {
        console.warn('[paper-bg] toDataURL 失败，降级纯色', e);
      }
    },
  },
});
