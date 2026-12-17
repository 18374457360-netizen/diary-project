/**
 * ISSUE-23 抠图技术验证（Spike）
 *
 * 验证目标：
 *  1. wx.createInferenceSession 在当前基础库是否可用
 *  2. 模型从「代码包路径」与「USER_DATA_PATH」两条路径加载是否都可行
 *  3. u2netp（U²-Net 轻量版）单张推理耗时
 *  4. precisionLevel 对耗时的影响
 *  5. 端到端链路：图片 → 预处理 → 推理 → 后处理 → 透明底贴纸
 *
 * 不做任何业务封装，只验证能力边界。
 */

const SIZE = 320;
const INPUT_NAME = 'input.1';
const OUTPUT_NAME = '1959'; // u2netp 的 d0 主输出
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

Page({
  data: {
    env: {},
    logs: [],
    report: null,
    running: false,
  },

  onLoad() {
    this.setData({
      env: {
        sdk: wx.getAppBaseInfo ? wx.getAppBaseInfo().SDKVersion : wx.getSystemInfoSync().SDKVersion,
        hasApi: typeof wx.createInferenceSession,
        hasWasm: typeof WXWebAssembly,
        userDataPath: wx.env ? wx.env.USER_DATA_PATH : '(无)',
      },
    });
    this.log(`基础库 ${this.data.env.sdk}｜createInferenceSession=${this.data.env.hasApi}`);
    this.runAll();
  },

  log(msg) {
    const logs = this.data.logs.concat([String(msg)]);
    this.setData({ logs });
    console.log('[SPIKE]', msg);
  },

  /** 创建推理会话并计时 */
  createSession(modelPath, opts = {}) {
    return new Promise((resolve, reject) => {
      const t0 = Date.now();
      let session;
      try {
        session = wx.createInferenceSession({
          model: modelPath,
          precisionLevel: opts.precisionLevel !== undefined ? opts.precisionLevel : 4,
          allowNPU: false,
          allowQuantize: !!opts.allowQuantize,
          typicalShape: { [INPUT_NAME]: [1, 3, SIZE, SIZE] },
        });
      } catch (e) {
        return reject(new Error(`createInferenceSession 抛错: ${e && e.message}`));
      }
      session.onError((err) => {
        reject(new Error(`onError: ${JSON.stringify(err)}`));
      });
      session.onLoad(() => {
        resolve({ session, loadMs: Date.now() - t0 });
      });
    });
  },

  /** 单次推理并计时 */
  runOnce(session, inputBuffer) {
    const t0 = Date.now();
    return session
      .run({
        [INPUT_NAME]: {
          type: 'float32',
          data: inputBuffer,
          shape: [1, 3, SIZE, SIZE],
        },
      })
      .then((res) => ({ res, ms: Date.now() - t0 }));
  },

  /** 读取图片并预处理为 NCHW float32，与 cutout_core.py 保持一致 */
  preprocess(img) {
    const cv = wx.createSelectorQuery().in(this).select('#src').fields({ node: true, size: true });
    return new Promise((resolve, reject) => {
      cv.exec((res) => {
        const node = res && res[0] && res[0].node;
        if (!node) return reject(new Error('拿不到 #src canvas 节点'));
        const ctx = node.getContext('2d');
        ctx.clearRect(0, 0, SIZE, SIZE);
        ctx.drawImage(img, 0, 0, SIZE, SIZE);
        const imgData = ctx.getImageData(0, 0, SIZE, SIZE).data;

        let maxv = 1;
        for (let i = 0; i < imgData.length; i += 4) {
          if (imgData[i] > maxv) maxv = imgData[i];
          if (imgData[i + 1] > maxv) maxv = imgData[i + 1];
          if (imgData[i + 2] > maxv) maxv = imgData[i + 2];
        }

        const plane = SIZE * SIZE;
        const out = new Float32Array(3 * plane);
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            const i = (y * SIZE + x) * 4;
            const p = y * SIZE + x;
            out[p] = (imgData[i] / maxv - MEAN[0]) / STD[0];
            out[plane + p] = (imgData[i + 1] / maxv - MEAN[1]) / STD[1];
            out[2 * plane + p] = (imgData[i + 2] / maxv - MEAN[2]) / STD[2];
          }
        }
        resolve({ buffer: out.buffer, maxv });
      });
    });
  },

  /** 后处理：d0 输出 → 0..1 蒙版 → 画到 canvas（透明底贴纸） */
  postprocess(output, origImg) {
    const cv = wx.createSelectorQuery().in(this).select('#out').fields({ node: true, size: true });
    return new Promise((resolve, reject) => {
      cv.exec((res) => {
        const node = res && res[0] && res[0].node;
        if (!node) return reject(new Error('拿不到 #out canvas 节点'));
        const ctx = node.getContext('2d');

        const raw = output && output.data;
        if (!raw) return reject(new Error(`输出无 data 字段: ${JSON.stringify(Object.keys(output || {}))}`));
        const arr = raw instanceof ArrayBuffer ? new Float32Array(raw) : new Float32Array(raw.buffer || raw);

        let mn = Infinity;
        let mx = -Infinity;
        for (let i = 0; i < arr.length; i++) {
          if (arr[i] < mn) mn = arr[i];
          if (arr[i] > mx) mx = arr[i];
        }
        const span = Math.max(mx - mn, 1e-6);

        const imgData = ctx.createImageData(SIZE, SIZE);
        const src = ctx.createImageData(SIZE, SIZE);
        ctx.clearRect(0, 0, SIZE, SIZE);
        ctx.drawImage(origImg, 0, 0, SIZE, SIZE);
        const srcData = ctx.getImageData(0, 0, SIZE, SIZE).data;

        let fg = 0;
        for (let i = 0; i < SIZE * SIZE; i++) {
          const v = (arr[i] - mn) / span;
          const a = Math.round(v * 255);
          if (a > 128) fg++;
          imgData.data[i * 4] = srcData[i * 4];
          imgData.data[i * 4 + 1] = srcData[i * 4 + 1];
          imgData.data[i * 4 + 2] = srcData[i * 4 + 2];
          imgData.data[i * 4 + 3] = a;
        }
        ctx.clearRect(0, 0, SIZE, SIZE);
        ctx.putImageData(imgData, 0, 0);
        resolve({ fgRatio: fg / (SIZE * SIZE), range: [mn, mx], len: arr.length });
      });
    });
  },

  loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = wx.createOffscreenCanvas({ type: '2d', width: SIZE, height: SIZE });
      const ctx = img.getContext('2d');
      const image = ctx.createImage ? ctx.createImage() : null;
      // 2d canvas 的 createImage 在小程序里挂在 canvas 实例上
      const ImageCtor = img.createImage ? img.createImage() : image;
      if (!ImageCtor) return reject(new Error('拿不到 createImage'));
      ImageCtor.onload = () => resolve(ImageCtor);
      ImageCtor.onerror = (e) => reject(new Error('图片加载失败'));
      ImageCtor.src = src;
    });
  },

  async runAll() {
    if (this.data.running) return;
    this.setData({ running: true });
    const report = {
      sdk: this.data.env.sdk,
      hasApi: this.data.env.hasApi,
      tests: {},
      errors: [],
    };

    if (typeof wx.createInferenceSession !== 'function') {
      this.log('❌ wx.createInferenceSession 不存在，后续测试跳过');
      report.errors.push('createInferenceSession 不存在');
      this.finish(report);
      return;
    }

    // ── 测试 1：代码包路径加载 ──
    let pkgSession = null;
    try {
      this.log('▶ 测试1：代码包路径 models/u2netp.onnx');
      const r = await this.createSession('models/u2netp.onnx', { precisionLevel: 4 });
      pkgSession = r.session;
      report.tests.codePackage = { ok: true, loadMs: r.loadMs };
      this.log(`  ✅ 加载成功 ${r.loadMs} ms`);
    } catch (e) {
      report.tests.codePackage = { ok: false, err: e.message };
      this.log(`  ❌ ${e.message}`);
    }

    // ── 测试 2：USER_DATA_PATH 加载（先从代码包拷贝）──
    try {
      this.log('▶ 测试2：拷贝到 USER_DATA_PATH 后加载');
      const fs = wx.getFileSystemManager();
      const dest = `${wx.env.USER_DATA_PATH}/u2netp.onnx`;
      const t0 = Date.now();
      fs.copyFileSync('models/u2netp.onnx', dest);
      const copyMs = Date.now() - t0;
      const stat = fs.statSync(dest);
      const r = await this.createSession(dest, { precisionLevel: 4 });
      report.tests.userDataPath = { ok: true, copyMs, size: stat.size, loadMs: r.loadMs };
      this.log(`  ✅ 拷贝 ${copyMs} ms（${(stat.size / 1024 / 1024).toFixed(2)} MB）→ 加载 ${r.loadMs} ms`);
      r.session.destroy();
    } catch (e) {
      report.tests.userDataPath = { ok: false, err: e.message };
      this.log(`  ❌ ${e.message}`);
    }

    // ── 测试 3：fp16 模型 ──
    try {
      this.log('▶ 测试3：fp16 模型 models/u2netp_fp16.onnx');
      const r = await this.createSession('models/u2netp_fp16.onnx', { precisionLevel: 4 });
      report.tests.fp16Model = { ok: true, loadMs: r.loadMs };
      this.log(`  ✅ 加载成功 ${r.loadMs} ms`);
      r.session.destroy();
    } catch (e) {
      report.tests.fp16Model = { ok: false, err: e.message };
      this.log(`  ❌ ${e.message}`);
    }

    // ── 测试 4：端到端推理 + 质量 ──
    if (pkgSession) {
      try {
        this.log('▶ 测试4：端到端推理（cat.jpg）');
        const img = await this.loadImage('testdata/cat.jpg');
        const t0 = Date.now();
        const { buffer } = await this.preprocess(img);
        this.log(`  预处理 ${Date.now() - t0} ms`);

        // 预热
        await this.runOnce(pkgSession, buffer);
        const times = [];
        let last;
        for (let i = 0; i < 5; i++) {
          const r = await this.runOnce(pkgSession, buffer);
          times.push(r.ms);
          last = r.res;
        }
        times.sort((a, b) => a - b);
        const median = times[Math.floor(times.length / 2)];
        this.log(`  推理 5 次：${times.join('/')} ms｜中位 ${median} ms`);

        const out = last[OUTPUT_NAME];
        if (!out) {
          throw new Error(`拿不到输出 ${OUTPUT_NAME}，实际: ${Object.keys(last).join(',')}`);
        }
        const post = await this.postprocess(out, img);
        this.log(`  后处理完成｜前景占比 ${(post.fgRatio * 100).toFixed(1)}%｜输出长度 ${post.len}`);

        report.tests.inference = {
          ok: true,
          times,
          medianMs: median,
          fgRatio: post.fgRatio,
          outKeys: Object.keys(last),
        };
      } catch (e) {
        report.tests.inference = { ok: false, err: e.message };
        this.log(`  ❌ ${e.message}`);
      }

      // ── 测试 5：precisionLevel 对比 ──
      for (const level of [0, 2]) {
        try {
          this.log(`▶ 测试5：precisionLevel=${level}`);
          const r = await this.createSession('models/u2netp.onnx', { precisionLevel: level });
          const img = await this.loadImage('testdata/cat.jpg');
          const { buffer } = await this.preprocess(img);
          await this.runOnce(r.session, buffer);
          const times = [];
          for (let i = 0; i < 3; i++) {
            times.push((await this.runOnce(r.session, buffer)).ms);
          }
          times.sort((a, b) => a - b);
          const median = times[1];
          report.tests[`precision${level}`] = { ok: true, loadMs: r.loadMs, medianMs: median, times };
          this.log(`  ✅ 加载 ${r.loadMs} ms｜推理中位 ${median} ms`);
          r.session.destroy();
        } catch (e) {
          report.tests[`precision${level}`] = { ok: false, err: e.message };
          this.log(`  ❌ ${e.message}`);
        }
      }

      pkgSession.destroy();
    }

    this.finish(report);
  },

  finish(report) {
    report.done = true;
    report.finishedAt = Date.now();
    this.setData({ report, running: false });
    const app = getApp();
    if (app && app.globalData) app.globalData.report = report;
    console.log('[SPIKE_REPORT]', JSON.stringify(report));
    this.log('—— 全部测试结束 ——');
  },
});
