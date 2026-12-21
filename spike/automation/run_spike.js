/**
 * ISSUE-23 Spike 自动化驱动脚本
 *
 * 流程：
 *  1. 调 `cli auto --auto-port <port>` 开启自动化，解析返回的 autoPort
 *  2. 用 automator.connect 连上 ws://127.0.0.1:<autoPort>
 *  3. reLaunch 到 pages/cutout，页面 onLoad 自动跑 5 项测试
 *  4. 轮询 report.done，收集日志与 report，落盘 spike/results/simulator.json
 *
 * 用法：node run_spike.js [autoPort]
 */
const automator = require('miniprogram-automator');
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const CLI = '/Applications/wechatwebdevtools.app/Contents/MacOS/cli';
const IDE_PORT = 44209;
const AUTO_PORT = Number(process.argv[2] || 44215);
const PROJECT = path.resolve(__dirname, '../miniprogram');
const OUT = path.resolve(__dirname, '../results/simulator.json');

/** 从工程配置读取 AppID（优先 project.private.config.json，本地私有、不入库） */
function readAppId() {
  const base = path.resolve(__dirname, '..', 'miniprogram');
  for (const f of ['project.private.config.json', 'project.config.json']) {
    try {
      const cfg = JSON.parse(fs.readFileSync(path.join(base, f), 'utf8'));
      if (cfg.appid) return cfg.appid;
    } catch (e) { /* 文件不存在则跳过 */ }
  }
  return '(未配置)';
}

const lines = [];
function log(s) {
  const line = `[${new Date().toISOString().slice(11, 23)}] ${s}`;
  lines.push(line);
  console.log(line);
}

function enableAuto() {
  const r = spawnSync(
    CLI,
    ['auto', '--project', PROJECT, '--auto-port', String(AUTO_PORT), '--port', String(IDE_PORT), '--lang', 'zh'],
    { encoding: 'utf8' }
  );
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  const m = out.match(/"autoPort"\s*:\s*(\d+)/);
  if (!m) throw new Error(`cli auto 未返回 autoPort:\n${out.trim()}`);
  return Number(m[1]);
}

(async () => {
  let miniProgram;
  try {
    const autoPort = enableAuto();
    log(`自动化端口 ${autoPort}`);

    miniProgram = await automator.connect({ wsEndpoint: `ws://127.0.0.1:${autoPort}` });
    log('已连接自动化');

    miniProgram.on('console', (payload) => {
      try {
        const type = payload && payload.type;
        const args = (payload && payload.args) || [];
        const text = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
        if (text.includes('[SPIKE')) log(`console.${type}: ${text}`);
      } catch (e) {
        /* 忽略单条日志解析失败 */
      }
    });

    log('reLaunch /pages/cutout/cutout');
    const page = await miniProgram.reLaunch('/pages/cutout/cutout');
    if (!page) throw new Error('拿不到页面实例');

    const DEADLINE = Date.now() + 300000;
    let report = null;
    while (Date.now() < DEADLINE) {
      await page.waitFor(3000);
      const data = await page.data();
      if (data && data.report && data.report.done) {
        report = data.report;
        break;
      }
      const n = (data && data.logs && data.logs.length) || 0;
      log(`等待中… 页面日志 ${n} 条`);
    }

    const finalData = await page.data();
    const result = {
      collectedAt: new Date().toISOString(),
      appid: readAppId(),
      env: finalData && finalData.env,
      report,
      pageLogs: (finalData && finalData.logs) || [],
      driverLogs: lines,
    };

    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
    log(`结果已写入 ${OUT}`);
    if (!report) log('⚠️ 超时未拿到 report.done');
  } catch (e) {
    log(`❌ 失败: ${e && e.message}`);
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify({ error: String(e && e.message), driverLogs: lines }, null, 2));
  } finally {
    try {
      if (miniProgram) await miniProgram.close();
      log('已关闭自动化连接');
    } catch (e) {
      log(`关闭时出错: ${e && e.message}`);
    }
    process.exit(0);
  }
})();
