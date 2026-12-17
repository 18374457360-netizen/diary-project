/**
 * ISSUE-23 抠图技术验证（Spike）
 *
 * 分两段：
 *  A. 模拟器可验证段（不依赖 createInferenceSession）
 *     A2 预处理链路自检（Canvas → getImageData → NCHW float32），与 Python 基准对比
 *     A3 USER_DATA_PATH 可写可读（为运行时下载模型做准备）
 *     A4 代码包路径只读性（copyFileSync 能否从代码包拷出模型）
 *  B. 真机段（createInferenceSession）
 *     B1 代码包路径加载 .onnx
 *     B2 USER_DATA_PATH 路径加载 .onnx
 *     B3 fp16 模型加载
 *     B4 端到端推理 + 透明底贴纸
 *     B5 precisionLevel 0/2/4 对比
 *
 * 已知限制：微信开发者工具模拟器不支持 createInferenceSession
 * （errMsg: 开发者工具暂时不支持此 API 调试，请使用真机进行开发），B 段只能在真机跑。
 *
 * 不做任何业务封装，只验证能力边界。
 */

const SIZE = 320;
const INPUT_NAME = 'input.1';
const OUTPUT_NAME = '1959'; // u2netp 的 d0 主输出
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

// Python 侧 cutout_core.preprocess() 对 testdata/cat.jpg 的输出统计，作为 JS 移植正确性基准
const PY_BASELINE = {
  file: 'testdata/cat.jpg',
  pixelMax: 222,
  channels: [
    { name: 'R', mean: -0.1301, std: 0.7655, min: -1.8228, max: 1.9932 },
    { name: 'G', mean: 0.628, std: 0.7926, min: -1.6335, max: 2.3682 },
    { name: 'B', mean: 0.4047, std: 0.7253, min: -1.1238, max: 2.64 },
  ],
};

Page({
  data: {
    env: {},
    logs: [],
    report: null,
    running: false,
  },

  onLoad() {
    const sdk = wx.getAppBaseInfo ? wx.getAppBaseInfo().SDKVersion : wx.getSystemInfoSync().SDKVersion;
    const dev = wx.getDeviceInfo ? wx.getDeviceInfo() : {};
    this.setData({
      env: {
        sdk,
        hasApi: typeof wx.createInferenceSession,
        hasWasm: typeof WXWebAssembly,
        userDataPath: wx.env ? wx.env.USER_DATA_PATH : '(无)',
        platform: dev.platform || '(未知)',
        model: dev.model || '(未知)',
      },
    });
    this.log(`基础库 ${sdk}｜createInferenceSession=${this.data.env.hasApi}`);
    this.runAll();
  },

  onUnload() {
    // E-09：页面销毁时释放会话，避免内存持续增长
    if (this._sessions) {
      this._sessions.forEach((s) => {
        try {
          s.destroy();
        } catch (e) {
          /* 已销毁 */
        }
      });
      this._sessions = null;
    }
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
      if (this._sessions) this._sessions.push(session);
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

  /**
   * 预处理：RGB 图 → [1,3,320,320] float32 NCHW，与 cutout_core.py 保持一致
   * 按全局最大像素值归一化 → ImageNet 标准化
   * @param {Object} img  createImage 对象
   * @param {number} [fixedMax]  传入则用固定值代替实测最大像素（仅用于对照验证）
   * 返回 buffer 与逐通道统计（用于和 Python 基准比对）
   */
  preprocess(img, fixedMax) {
    const cv = wx.createSelectorQuery().in(this).select('#src').fields({ node: true, size: true });
    return new Promise((resolve, reject) => {
      cv.exec((res) => {
        const node = res && res[0] && res[0].node;
        if (!node) return reject(new Error('拿不到 #src canvas 节点'));
        const ctx = node.getContext('2d');
        // 关键：type="2d" canvas 的绘制缓冲区默认 300×150，必须显式设置，
        // 否则 getImageData(0,0,320,320) 会取到大片空白像素，导致归一化基准失真。
        if (node.width !== SIZE) node.width = SIZE;
        if (node.height !== SIZE) node.height = SIZE;
        ctx.clearRect(0, 0, SIZE, SIZE);
        ctx.drawImage(img, 0, 0, SIZE, SIZE);
        const imgData = ctx.getImageData(0, 0, SIZE, SIZE).data;

        let rawMax = 1;
        for (let i = 0; i < imgData.length; i += 4) {
          if (imgData[i] > rawMax) rawMax = imgData[i];
          if (imgData[i + 1] > rawMax) rawMax = imgData[i + 1];
          if (imgData[i + 2] > rawMax) rawMax = imgData[i + 2];
        }
        const maxv = fixedMax || rawMax;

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

        // 逐通道统计，用于与 Python 基准比对
        const stats = [];
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          let sq = 0;
          let mn = Infinity;
          let mx = -Infinity;
          const base = c * plane;
          for (let p = 0; p < plane; p++) {
            const v = out[base + p];
            sum += v;
            sq += v * v;
            if (v < mn) mn = v;
            if (v > mx) mx = v;
          }
          const mean = sum / plane;
          const variance = Math.max(sq / plane - mean * mean, 0);
          stats.push({
            name: 'RGB'[c],
            mean: Number(mean.toFixed(4)),
            std: Number(Math.sqrt(variance).toFixed(4)),
            min: Number(mn.toFixed(4)),
            max: Number(mx.toFixed(4)),
          });
        }

        resolve({ buffer: out.buffer, maxv, rawMax, stats });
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
        if (node.width !== SIZE) node.width = SIZE;
        if (node.height !== SIZE) node.height = SIZE;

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

  /**
   * 读取图片（页面 2d canvas 节点的 createImage，回退 OffscreenCanvas）
   * 相对路径 src 失败时回退到 base64 data URL（代码包内文件用 fs.readFileSync 读取）
   */
  loadImage(src) {
    return new Promise((resolve, reject) => {
      const cv = wx.createSelectorQuery().in(this).select('#src').fields({ node: true, size: true });
      cv.exec((res) => {
        const node = res && res[0] && res[0].node;
        let image = null;
        try {
          if (node && node.createImage) image = node.createImage();
        } catch (e) {
          /* 回退 */
        }
        if (!image) {
          try {
            const off = wx.createOffscreenCanvas({ type: '2d', width: SIZE, height: SIZE });
            if (off.createImage) image = off.createImage();
          } catch (e) {
            /* 回退失败 */
          }
        }
        if (!image) return reject(new Error('拿不到 createImage（canvas 节点与 OffscreenCanvas 均不可用）'));

        let stage = 0;
        image.onload = () => resolve(image);
        image.onerror = () => {
          if (stage === 0) {
            stage = 1;
            try {
              const fs = wx.getFileSystemManager();
              const b64 = fs.readFileSync(src, 'base64');
              const mime = src.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
              image.src = `data:${mime};base64,${b64}`;
              return;
            } catch (e) {
              return reject(new Error(`图片加载失败: ${src}（base64 回退失败: ${e.message}）`));
            }
          }
          reject(new Error(`图片加载失败: ${src}（相对路径与 base64 均失败）`));
        };
        image.src = src;
      });
    });
  },

  async runAll() {
    if (this.data.running) return;
    this.setData({ running: true });
    this._sessions = [];

    const report = {
      sdk: this.data.env.sdk,
      platform: this.data.env.platform,
      model: this.data.env.model,
      hasApi: this.data.env.hasApi,
      sim: {}, // 模拟器可验证
      device: {}, // 需真机
      errors: [],
    };

    // ───────── A 段：模拟器可验证 ─────────

    // A2 预处理链路自检
    let catImg = null;
    let catBuffer = null;
    try {
      this.log('▶ A2 预处理链路自检（cat.jpg）');
      // 先确认测试图确实在代码包内
      try {
        const fs0 = wx.getFileSystemManager();
        const st = fs0.statSync('testdata/cat.jpg');
        this.log(`  代码包内 testdata/cat.jpg 存在，${st.size} B`);
        report.sim.testImageInPackage = { ok: true, size: st.size };
      } catch (e) {
        report.sim.testImageInPackage = { ok: false, err: e.message };
        this.log(`  ⚠️ 代码包内取不到 testdata/cat.jpg：${e.message}`);
      }
      catImg = await this.loadImage('testdata/cat.jpg');
      const t0 = Date.now();
      const pre = await this.preprocess(catImg);
      const ms = Date.now() - t0;
      catBuffer = pre.buffer;

      // 对照：固定 max = Python 侧的 222，验证差异是否完全由归一化基准解释
      const preFixed = await this.preprocess(catImg, PY_BASELINE.pixelMax);

      const cmp = pre.stats.map((s, i) => {
        const b = PY_BASELINE.channels[i];
        const f = preFixed.stats[i];
        return {
          ch: s.name,
          js: s,
          jsFixedMax: f,
          py: b,
          dMean: Number(Math.abs(s.mean - b.mean).toFixed(4)),
          dStd: Number(Math.abs(s.std - b.std).toFixed(4)),
          dMeanFixed: Number(Math.abs(f.mean - b.mean).toFixed(4)),
          dStdFixed: Number(Math.abs(f.std - b.std).toFixed(4)),
        };
      });
      const maxDiff = Math.max(...cmp.map((c) => Math.max(c.dMean, c.dStd)));
      const maxDiffFixed = Math.max(...cmp.map((c) => Math.max(c.dMeanFixed, c.dStdFixed)));
      report.sim.preprocess = {
        ok: true,
        ms,
        pixelMax: pre.rawMax,
        pyPixelMax: PY_BASELINE.pixelMax,
        stats: cmp,
        maxAbsDiff: maxDiff,
        maxAbsDiffFixedMax: maxDiffFixed,
        // 判定：固定 max 后与 Python 基准一致 → JS 移植正确，差异仅来自重采样后的 max
        pass: maxDiffFixed < 0.05,
      };
      this.log(`  预处理 ${ms} ms｜像素最大值 JS=${pre.rawMax} / PY=${PY_BASELINE.pixelMax}`);
      cmp.forEach((c) => {
        this.log(
          `  ${c.ch} 通道 mean JS=${c.js.mean} PY=${c.py.mean}（Δ${c.dMean}）｜固定max后 Δ${c.dMeanFixed}｜std Δ${c.dStd}→Δ${c.dStdFixed}`
        );
      });
      this.log(
        `  最大偏差 ${maxDiff} → 固定 max 后 ${maxDiffFixed} → ${
          maxDiffFixed < 0.05 ? '✅ JS 移植正确，差异仅来自重采样后的 max' : '⚠️ 固定 max 后仍有偏差，需排查'
        }`
      );
    } catch (e) {
      report.sim.preprocess = { ok: false, err: e.message };
      this.log(`  ❌ ${e.message}`);
    }

    // A3 USER_DATA_PATH 可写可读
    try {
      this.log('▶ A3 USER_DATA_PATH 可写可读');
      const fs = wx.getFileSystemManager();
      const dest = `${wx.env.USER_DATA_PATH}/spike-probe.bin`;
      const payload = new Uint8Array(1024);
      for (let i = 0; i < payload.length; i++) payload[i] = i % 256;
      const t0 = Date.now();
      fs.writeFileSync(dest, payload.buffer);
      const writeMs = Date.now() - t0;
      const stat = fs.statSync(dest);
      const readBuf = fs.readFileSync(dest);
      const readOk = readBuf.byteLength === 1024;
      fs.unlinkSync(dest);
      report.sim.userDataPathWritable = {
        ok: true,
        path: wx.env.USER_DATA_PATH,
        writeMs,
        size: stat.size,
        readOk,
      };
      this.log(`  ✅ 写入 ${writeMs} ms（${stat.size} B）→ 读回 ${readOk ? '一致' : '不一致'} → 已清理`);
    } catch (e) {
      report.sim.userDataPathWritable = { ok: false, err: e.message };
      this.log(`  ❌ ${e.message}`);
    }

    // A4 代码包路径只读性
    try {
      this.log('▶ A4 代码包路径 copyFileSync 到 USER_DATA_PATH');
      const fs = wx.getFileSystemManager();
      const dest = `${wx.env.USER_DATA_PATH}/u2netp.onnx`;
      const t0 = Date.now();
      fs.copyFileSync('models/u2netp.onnx', dest);
      const copyMs = Date.now() - t0;
      const stat = fs.statSync(dest);
      report.sim.copyFromCodePackage = { ok: true, copyMs, size: stat.size };
      this.log(`  ✅ 拷贝 ${copyMs} ms（${(stat.size / 1024 / 1024).toFixed(2)} MB）`);
      fs.unlinkSync(dest);
    } catch (e) {
      report.sim.copyFromCodePackage = { ok: false, err: e.message };
      this.log(`  ❌ ${e.message}`);
      this.log('  → 代码包路径只读，模型只能走 wx.downloadFile 下载到 USER_DATA_PATH');
    }

    // ───────── B 段：需真机 ─────────

    if (typeof wx.createInferenceSession !== 'function') {
      this.log('❌ wx.createInferenceSession 不存在，B 段跳过');
      report.errors.push('createInferenceSession 不存在');
      this.finish(report);
      return;
    }

    // B1 代码包路径加载
    let pkgSession = null;
    try {
      this.log('▶ B1 代码包路径 models/u2netp.onnx');
      const r = await this.createSession('models/u2netp.onnx', { precisionLevel: 4 });
      pkgSession = r.session;
      report.device.codePackage = { ok: true, loadMs: r.loadMs };
      this.log(`  ✅ 加载成功 ${r.loadMs} ms`);
    } catch (e) {
      report.device.codePackage = { ok: false, err: e.message };
      this.log(`  ❌ ${e.message}`);
      if (e.message.includes('开发者工具暂时不支持')) {
        report.errors.push('模拟器不支持 createInferenceSession，B 段需真机');
        this.log('  → 模拟器不支持此 API，B 段需真机验证');
      }
    }

    // B2 USER_DATA_PATH 加载
    try {
      this.log('▶ B2 USER_DATA_PATH 路径加载');
      const fs = wx.getFileSystemManager();
      const dest = `${wx.env.USER_DATA_PATH}/u2netp.onnx`;
      fs.copyFileSync('models/u2netp.onnx', dest);
      const r = await this.createSession(dest, { precisionLevel: 4 });
      report.device.userDataPath = { ok: true, loadMs: r.loadMs };
      this.log(`  ✅ 加载成功 ${r.loadMs} ms`);
    } catch (e) {
      report.device.userDataPath = { ok: false, err: e.message };
      this.log(`  ❌ ${e.message}`);
    }

    // B3 fp16 模型
    try {
      this.log('▶ B3 fp16 模型 models/u2netp_fp16.onnx');
      const r = await this.createSession('models/u2netp_fp16.onnx', { precisionLevel: 4 });
      report.device.fp16Model = { ok: true, loadMs: r.loadMs };
      this.log(`  ✅ 加载成功 ${r.loadMs} ms`);
    } catch (e) {
      report.device.fp16Model = { ok: false, err: e.message };
      this.log(`  ❌ ${e.message}`);
    }

    // B4 端到端推理 + 质量
    if (pkgSession && catBuffer) {
      try {
        this.log('▶ B4 端到端推理（cat.jpg）');
        await this.runOnce(pkgSession, catBuffer); // 预热
        const times = [];
        let last;
        for (let i = 0; i < 5; i++) {
          const r = await this.runOnce(pkgSession, catBuffer);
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
        const post = await this.postprocess(out, catImg);
        this.log(`  后处理完成｜前景占比 ${(post.fgRatio * 100).toFixed(1)}%｜输出长度 ${post.len}`);

        report.device.inference = {
          ok: true,
          times,
          medianMs: median,
          fgRatio: post.fgRatio,
          outKeys: Object.keys(last),
        };
      } catch (e) {
        report.device.inference = { ok: false, err: e.message };
        this.log(`  ❌ ${e.message}`);
      }

      // B5 precisionLevel 对比
      for (const level of [0, 2]) {
        try {
          this.log(`▶ B5 precisionLevel=${level}`);
          const r = await this.createSession('models/u2netp.onnx', { precisionLevel: level });
          await this.runOnce(r.session, catBuffer);
          const times = [];
          for (let i = 0; i < 3; i++) {
            times.push((await this.runOnce(r.session, catBuffer)).ms);
          }
          times.sort((a, b) => a - b);
          const median = times[1];
          report.device[`precision${level}`] = { ok: true, loadMs: r.loadMs, medianMs: median, times };
          this.log(`  ✅ 加载 ${r.loadMs} ms｜推理中位 ${median} ms`);
        } catch (e) {
          report.device[`precision${level}`] = { ok: false, err: e.message };
          this.log(`  ❌ ${e.message}`);
        }
      }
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
