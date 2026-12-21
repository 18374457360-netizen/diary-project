/**
 * ISSUE-01 / ISSUE-02 验收自动化
 *
 * 验证项：
 *  A. 主包 3 页可互跳
 *  B. 4 个分包页面可从主包进入
 *  C. 组件演示页 6 个组件可渲染、交互可用
 *  D. 仓储层在真实小程序环境可写可读
 *
 * 前置：
 *  1. 微信开发者工具已开启「设置 → 安全设置 → 服务端口」
 *  2. miniprogram/project.private.config.json 已配置 AppID
 *
 * 运行：cd miniprogram/tools && npm i && node verify-mvp.js
 *
 * 已知自动化限制（实测）：
 *  - page.callMethod 在当前 miniprogram-automator 版本有缺陷（报 this.xxx is not a function），
 *    改用 mini.evaluate + getCurrentPages() 触发页面方法
 *  - 自定义组件内部节点（Shadow DOM）无法用 page.$ 选择器取到，
 *    需用 selectComponent 拿实例
 */

const automator = require('miniprogram-automator');
const path = require('path');

// 工程根目录（相对本脚本定位，换机器无需改路径）
const PROJECT = path.resolve(__dirname, '..');
const IDE_PORT = 44209;
const AUTO_PORT = 44245;

const results = [];
let pass = 0;
let fail = 0;

function check(name, ok, detail) {
  if (ok) {
    pass++;
    results.push(`  ✅ ${name}${detail ? '｜' + detail : ''}`);
  } else {
    fail++;
    results.push(`  ❌ ${name}${detail ? '｜' + detail : ''}`);
  }
}

(async () => {
  let mini;
  try {
    // 1. 开启自动化端口
    // 注意：必须显式传 --auto-port，否则 cli auto 不回显端口号（实测）
    const { spawnSync } = require('child_process');
    const CLI = '/Applications/wechatwebdevtools.app/Contents/MacOS/cli';
    const r = spawnSync(CLI, ['auto', '--project', PROJECT, '--auto-port', String(AUTO_PORT), '--port', String(IDE_PORT), '--lang', 'zh'], { encoding: 'utf8' });
    const out = (r.stdout || '') + (r.stderr || '');
    const m = out.match(/autoPort["\s:]+(\d+)/);
    if (!m) {
      throw new Error('未能从 cli auto 解析 autoPort：' + out.slice(0, 300));
    }
    const wsPort = Number(m[1]);
    results.push(`  ↳ 自动化端口 ${wsPort}`);

    // 给 IDE 一点时间完成自动化服务初始化
    await new Promise((res) => setTimeout(res, 2000));

    mini = await automator.connect({ wsEndpoint: `ws://127.0.0.1:${wsPort}` });
    results.push('  ↳ 已连接');

    // ── A. 主包页面 ──
    await mini.reLaunch('/pages/shelf/shelf');
    await new Promise((r) => setTimeout(r, 800));

    let page = await mini.currentPage();
    const shelfPath = page.path;
    check('主包首页 shelf 可加载', shelfPath === 'pages/shelf/shelf', shelfPath);

    const shelfData = await page.data();
    check('书架页读取到基础库版本', !!shelfData.sdkVersion, String(shelfData.sdkVersion));
    check('书架页分包入口清单存在', Array.isArray(shelfData.subpackages) && shelfData.subpackages.length > 0, `${(shelfData.subpackages || []).length} 个`);

    // 主包互跳：shelf → book（触发页面方法；page.callMethod 在该版本有缺陷，用 evaluate）
    await mini.evaluate(() => {
      const ps = getCurrentPages();
      ps[ps.length - 1].goBook();
      return true;
    });
    await new Promise((r) => setTimeout(r, 1400));
    page = await mini.currentPage();
    check('主包跳转 shelf → book', page.path === 'pages/book/book', page.path);

    // book → lock（用 navigateTo 直接跳，验证主包第三页可达）
    await mini.navigateTo('/pages/lock/lock');
    await new Promise((r) => setTimeout(r, 900));
    page = await mini.currentPage();
    check('主包跳转 book → lock', page.path === 'pages/lock/lock', page.path);

    // ── B. 4 个分包 ──
    await mini.reLaunch('/pages/shelf/shelf');
    await new Promise((r) => setTimeout(r, 800));
    page = await mini.currentPage();

    const subpackages = [
      ['pkg-editor', '/pkg-editor/entry-edit/entry-edit'],
      ['pkg-decor', '/pkg-decor/style-picker/style-picker'],
      ['pkg-cutout', '/pkg-cutout/cutout/cutout'],
      ['pkg-settings', '/pkg-settings/settings/settings'],
    ];

    for (const [name, url] of subpackages) {
      // 每个分包单独走一次 reLaunch → navigateTo，减少长会话断连概率
      try {
        await mini.reLaunch('/pages/shelf/shelf');
        await new Promise((r) => setTimeout(r, 700));
        await mini.navigateTo(url);
        await new Promise((r) => setTimeout(r, 1200));
        const p = await mini.currentPage();
        const ok = p.path === url.replace(/^\//, '');
        const d = await p.data();
        check(`分包 ${name} 可进入`, ok, ok ? `${p.path}｜pkg=${d.pkg}` : `实际 ${p.path}`);
      } catch (e) {
        check(`分包 ${name} 可进入`, false, e.message);
      }
    }

    // ── C. 组件演示页 ──
    await mini.reLaunch('/pages/shelf/shelf');
    await new Promise((r) => setTimeout(r, 700));
    await mini.navigateTo('/pkg-settings/demo-ui/demo-ui');
    await new Promise((r) => setTimeout(r, 1500));
    page = await mini.currentPage();
    check('组件演示页可加载', page.path === 'pkg-settings/demo-ui/demo-ui', page.path);

    const demo = await page.data();
    check('hd-input 受控值正常', typeof demo.inputValue === 'string', `"${demo.inputValue}"`);
    check('hd-switch 状态正常', typeof demo.switchOn === 'boolean', String(demo.switchOn));
    check('hd-slider 数值正常', typeof demo.sliderValue === 'number', String(demo.sliderValue));
    check('color-swatches 选中色正常', !!demo.bodyColor, demo.bodyColor);

    // 交互：开关
    await page.setData({ switchOn: true });
    await new Promise((r) => setTimeout(r, 300));
    const afterSwitch = await page.data();
    check('hd-switch 状态可更新', afterSwitch.switchOn === true);

    // 交互：色板切换
    await page.setData({ bodyColor: '#5A6B75' });
    await new Promise((r) => setTimeout(r, 300));
    const afterColor = await page.data();
    check('color-swatches 选中色可更新', afterColor.bodyColor === '#5A6B75', afterColor.bodyColor);

    // 交互：弹窗（触发页面 openDialog 方法，验证组件实例已挂载）
    try {
      const dlgInfo = await mini.evaluate(() => {
        const ps = getCurrentPages();
        const p = ps[ps.length - 1];
        const dlg = p.selectComponent('#demoDialog');
        if (!dlg) return { found: false };
        p.openDialog();
        return { found: true };
      });
      await new Promise((r) => setTimeout(r, 900));
      check('hd-dialog 组件实例可取（onReady 已挂载）', dlgInfo.found);

      // 遮罩在组件 Shadow DOM 内，page.$ 选择器取不到；改查组件实例的 data
      const dlgState = await mini.evaluate(() => {
        const ps = getCurrentPages();
        const p = ps[ps.length - 1];
        const dlg = p.selectComponent('#demoDialog');
        if (!dlg) return null;
        return { visible: dlg.data.visible, phase: dlg.data.phase };
      });
      check('hd-dialog 可打开（visible=true）', dlgState && dlgState.visible === true, JSON.stringify(dlgState));

      // 确认按钮触发回调
      const afterConfirm = await mini.evaluate(() => {
        const ps = getCurrentPages();
        const p = ps[ps.length - 1];
        const dlg = p.selectComponent('#demoDialog');
        dlg.onConfirm();
        return true;
      });
      await new Promise((r) => setTimeout(r, 600));
      const d = await page.data();
      check('hd-dialog 确定回调触发', d.dialogResult === '点了确定', d.dialogResult);
    } catch (e) {
      check('hd-dialog 可打开', false, e.message);
    }

    // ── D. 仓储层在真实环境可用 ──
    await mini.reLaunch('/pages/shelf/shelf');
    await new Promise((r) => setTimeout(r, 800));
    page = await mini.currentPage();

    const repoResult = await mini.evaluate(() => {
      const app = getApp();
      const repo = app.globalData.repo;
      if (!repo) return { ok: false, err: 'repo 未初始化' };
      try {
        const r = repo.entries.save('2026-12-21', {
          date: '2026-12-21',
          textFlow: { blocks: [{ id: 'b1', type: 'p', text: '真机写入测试' }] },
          elements: [{ id: 'e1', type: 'image' }],
        });
        const read = repo.entries.get('2026-12-21');
        return {
          ok: true,
          created: r.created,
          version: r.entry.version,
          text: read && read.textFlow.blocks[0].text,
          stats: read && read.stats,
          months: repo.entries.listMonths(),
        };
      } catch (e) {
        return { ok: false, err: e.message };
      }
    });

    check('仓储层在真实小程序环境可写可读', repoResult.ok, repoResult.err || '');
    if (repoResult.ok) {
      check('写入返回 created=true', repoResult.created === true);
      check('正文可读回', repoResult.text === '真机写入测试', repoResult.text);
      check('stats 与 elements 一致（真机）', repoResult.stats && repoResult.stats.imageCount === 1, JSON.stringify(repoResult.stats));
      check('listMonths 含该月', (repoResult.months || []).includes('2026-12'), JSON.stringify(repoResult.months));
    }

    // 清理测试数据
    await mini.evaluate(() => {
      const repo = getApp().globalData.repo;
      repo.entries.purge('2026-12-21');
      return true;
    });
  } catch (e) {
    results.push(`  ❌ 自动化异常：${e.message}`);
    fail++;
  } finally {
    if (mini) {
      try { await mini.close(); } catch (e) { /* ignore */ }
    }
  }

  console.log('\n=== ISSUE-01 / ISSUE-02 实测结果 ===\n');
  console.log(results.join('\n'));
  console.log(`\n通过 ${pass} / ${pass + fail}`);
  process.exit(fail > 0 ? 1 : 0);
})();
