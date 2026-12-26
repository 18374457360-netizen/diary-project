/**
 * ISSUE-06 验收单测 · components（组件静态契约）
 *
 * 运行：node miniprogram/core/render/__tests__/components.test.js
 *
 * WXML 无法在 Node 里渲染，所以组件层用「静态契约测试」先红后绿：
 * 断言四件套齐全、依赖声明正确、层序与 nowrap 等硬约束真的写进了文件。
 * 真正的视觉验收（模拟器 / 真机）不在本文件范围内。
 *
 * 覆盖 ISSUE-06 验收：
 *   ① page-spread 左右页 + 书脊；文字层逐行渲染
 *   ③ 留白由布局引擎保证，组件不得二次改写几何
 *   ④ 背景 / 文字 / 元素三层顺序写进 WXML
 *   ⑤ 纸纹透明度来自视图（6%~10%），不在 WXML 里写死
 */

const fs = require('fs');
const path = require('path');
const { assert, test, note, finish } = require('./_harness.js');

const COMPONENTS_DIR = path.join(__dirname, '..', '..', '..', 'components');

const RENDER_COMPONENTS = [
  'page-spread',
  'page-renderer',
  'element-image',
  'element-video',
  'element-audio',
  'element-sticker',
  'element-textbox',
];

const ELEMENT_COMPONENTS = [
  'element-image',
  'element-video',
  'element-audio',
  'element-sticker',
  'element-textbox',
];

function read(name, ext) {
  return fs.readFileSync(path.join(COMPONENTS_DIR, name, `${name}.${ext}`), 'utf8');
}

function exists(name, ext) {
  return fs.existsSync(path.join(COMPONENTS_DIR, name, `${name}.${ext}`));
}

function readJson(name) {
  return JSON.parse(read(name, 'json'));
}

/* ───────── 四件套 ───────── */

test('7 个渲染组件四件套齐全（js / json / wxml / wxss）', () => {
  for (const c of RENDER_COMPONENTS) {
    for (const ext of ['js', 'json', 'wxml', 'wxss']) {
      assert.ok(exists(c, ext), `${c}.${ext} 缺失`);
    }
  }
});

test('7 个组件的 json 都声明 component: true', () => {
  for (const c of RENDER_COMPONENTS) {
    assert.strictEqual(readJson(c).component, true, `${c}.json 未声明 component: true`);
  }
});

test('组件 json 可解析且不含注释（严格 JSON）', () => {
  for (const c of RENDER_COMPONENTS) {
    const raw = read(c, 'json');
    assert.ok(!/\/\//.test(raw), `${c}.json 含 // 注释，小程序不支持`);
    assert.ok(!/\/\*/.test(raw), `${c}.json 含 /* */ 注释`);
  }
});

/* ───────── 依赖声明 ───────── */

test('page-spread 依赖 page-renderer', () => {
  const j = readJson('page-spread');
  const deps = j.usingComponents || {};
  const entry = Object.keys(deps).find((k) => k === 'page-renderer');
  assert.ok(entry, 'page-spread 未声明 page-renderer');
});

test('page-renderer 依赖 paper-bg 与 5 个 element-*', () => {
  const deps = readJson('page-renderer').usingComponents || {};
  const keys = Object.keys(deps);
  assert.ok(keys.includes('paper-bg'), '缺少 paper-bg（纸色 + 纸纹）');
  for (const e of ELEMENT_COMPONENTS) {
    assert.ok(keys.includes(e), `缺少 ${e}`);
  }
});

test('usingComponents 里的每个路径都真实存在（防拼错）', () => {
  for (const c of RENDER_COMPONENTS) {
    const deps = readJson(c).usingComponents || {};
    for (const [key, rel] of Object.entries(deps)) {
      const base = path.join(COMPONENTS_DIR, c, rel);
      assert.ok(
        fs.existsSync(`${base}.json`) && fs.existsSync(`${base}.wxml`),
        `${c} 依赖的 ${key} → ${rel} 不存在`
      );
    }
  }
});

/* ───────── 验收④ 层序 ───────── */

test('验收④：page-renderer 三层按 背景 → 文字 → 元素 出现', () => {
  const wxml = read('page-renderer', 'wxml');
  const bg = wxml.indexOf('page__layer--bg');
  const text = wxml.indexOf('page__layer--text');
  const el = wxml.indexOf('page__layer--element');
  assert.ok(bg >= 0 && text >= 0 && el >= 0, '三层标记必须都存在');
  assert.ok(bg < text, '背景层必须写在文字层之前');
  assert.ok(text < el, '文字层必须写在元素层之前');
});

test('验收④：三层 z-index 来自视图的 layers（单一事实来源）', () => {
  const wxml = read('page-renderer', 'wxml');
  assert.ok(/z-index:\s*\{\{page\.layers\[0\]\.z\}\}/.test(wxml), '背景层 z 应绑定 page.layers[0].z');
  assert.ok(/z-index:\s*\{\{page\.layers\[1\]\.z\}\}/.test(wxml), '文字层 z 应绑定 page.layers[1].z');
  assert.ok(/z-index:\s*\{\{page\.layers\[2\]\.z\}\}/.test(wxml), '元素层 z 应绑定 page.layers[2].z');
});

test('验收④：page-renderer 覆盖 5 类元素组件并留占位兜底', () => {
  const wxml = read('page-renderer', 'wxml');
  for (const e of ELEMENT_COMPONENTS) {
    assert.ok(wxml.includes(`<${e}`), `page-renderer 未渲染 ${e}`);
  }
  assert.ok(wxml.includes('page__placeholder'), '不支持的类型应有占位兜底');
});

/* ───────── 文字层（ISSUE-05 接口约定） ───────── */

test('文字层逐行渲染：遍历 page.lines 并绑定 item.style', () => {
  const wxml = read('page-renderer', 'wxml');
  assert.ok(wxml.includes('wx:for="{{page.lines}}"'), '应遍历 page.lines');
  assert.ok(wxml.includes('style="{{item.style}}"'), '行样式必须来自引擎');
  assert.ok(wxml.includes('{{item.text}}'), '行文本必须来自引擎');
});

test('文字行必须 nowrap：.page__line 写死 white-space: nowrap', () => {
  const wxss = read('page-renderer', 'wxss');
  const m = /\.page__line\s*\{[^}]*\}/.exec(wxss);
  assert.ok(m, '.page__line 规则缺失');
  assert.ok(/white-space:\s*nowrap/.test(m[0]), `.page__line 必须 nowrap：${m[0]}`);
});

test('文字行不得自行折行：不得出现 word-break / word-wrap / white-space: normal', () => {
  const wxss = read('page-renderer', 'wxss');
  const m = /\.page__line\s*\{[^}]*\}/.exec(wxss);
  assert.ok(!/word-break/.test(m[0]), '不得写 word-break');
  assert.ok(!/word-wrap/.test(m[0]), '不得写 word-wrap');
  assert.ok(!/white-space:\s*normal/.test(m[0]), '不得写 white-space: normal');
});

test('文字层不得二次改写几何：wxss 里 .page__line 不写 left / top / width', () => {
  const wxss = read('page-renderer', 'wxss');
  const m = /\.page__line\s*\{[^}]*\}/.exec(wxss);
  assert.ok(!/left:/.test(m[0]), 'left 由引擎给，wxss 不应再写');
  assert.ok(!/top:/.test(m[0]), 'top 由引擎给，wxss 不应再写');
  assert.ok(!/width:/.test(m[0]), 'width 不应写死（字宽表 ±5% 偏差会裁字）');
});

/* ───────── 验收⑤ 纸纹 ───────── */

test('验收⑤：纸纹用 paper-bg，透明度绑定 page.textureOpacity（不在 WXML 写死）', () => {
  const wxml = read('page-renderer', 'wxml');
  assert.ok(wxml.includes('<paper-bg'), '应使用 paper-bg 组件');
  assert.ok(/opacity="\{\{page\.textureOpacity\}\}"/.test(wxml), '纸纹透明度必须来自视图');
  assert.ok(!/opacity="[0-9]/.test(wxml), '不得在 WXML 里写死纸纹透明度数字');
});

test('验收②：背景图案层绑定 page.bgCss，top 跟随 page.bgInsetTop', () => {
  const wxml = read('page-renderer', 'wxml');
  assert.ok(wxml.includes('{{page.bgCss}}'), '背景 CSS 必须来自视图');
  assert.ok(wxml.includes('page.bgInsetTop'), '横线背景需按 insetTop 下移');
});

/* ───────── 双页容器（验收①） ───────── */

test('page-spread 渲染左页 / 书脊 / 右页', () => {
  const wxml = read('page-spread', 'wxml');
  assert.ok(wxml.includes('spread__slot--left'), '缺少左页槽位');
  assert.ok(wxml.includes('spread__slot--right'), '缺少右页槽位');
  assert.ok(wxml.includes('spread__spine'), '缺少书脊');
});

test('验收①：右页为空时不渲染 page-renderer（不伪造空白页）', () => {
  const wxml = read('page-spread', 'wxml');
  assert.ok(/<page-renderer[^>]*wx:if="\{\{spread\.right\}\}"/.test(wxml), '右页必须判空');
  assert.ok(/<page-renderer[^>]*wx:if="\{\{spread\.left\}\}"/.test(wxml), '左页必须判空');
});

test('验收①：书脊线样式绑定视图常量（虚线由 SPINE.style 提供，不写死）', () => {
  const wxml = read('page-spread', 'wxml');
  const wxss = read('page-spread', 'wxss');
  assert.ok(wxml.includes('spread__spine-line'), '缺少书脊线节点');
  assert.ok(
    /border-left:\s*\{\{spread\.spine\.style\}\}/.test(wxml),
    '书脊线型必须来自 spread.spine.style（SPINE.style = dashed）'
  );
  assert.ok(wxml.includes('spread.spine.color'), '书脊颜色必须来自视图（炭灰）');
  assert.ok(!/border-left:\s*solid/.test(wxml + wxss), '书脊不得用实线');
});

test('page-spread 页宽高与书脊宽来自视图（不写死 360 / 684）', () => {
  const wxml = read('page-spread', 'wxml');
  assert.ok(wxml.includes('spread.pageWidth'), '页宽应来自视图');
  assert.ok(wxml.includes('spread.pageHeight'), '页高应来自视图');
  assert.ok(wxml.includes('spread.spine.width'), '书脊宽应来自视图');
  assert.ok(!/360rpx/.test(wxml), '不得写死 360rpx');
  assert.ok(!/684rpx/.test(wxml), '不得写死 684rpx');
});

/* ───────── 元素组件 ───────── */

test('5 个元素组件都接收 view 属性', () => {
  for (const c of ELEMENT_COMPONENTS) {
    const js = read(c, 'js');
    assert.ok(/properties\s*:\s*\{/.test(js), `${c}.js 缺少 properties`);
    assert.ok(/\bview\s*:\s*\{/.test(js), `${c}.js 缺少 view 属性`);
  }
});

test('5 个元素组件都用 view.style 定位，不自己算 left / top', () => {
  for (const c of ELEMENT_COMPONENTS) {
    const wxml = read(c, 'wxml');
    assert.ok(wxml.includes('{{view.style}}'), `${c}.wxml 未使用 view.style`);
    assert.ok(!/left:\s*\{\{/.test(wxml), `${c}.wxml 不应自己算 left`);
    assert.ok(!/top:\s*\{\{/.test(wxml), `${c}.wxml 不应自己算 top`);
  }
});

test('5 个元素组件根节点是绝对定位（几何由引擎给）', () => {
  for (const c of ELEMENT_COMPONENTS) {
    const wxss = read(c, 'wxss');
    assert.ok(/position:\s*absolute/.test(wxss), `${c}.wxss 缺少 position: absolute`);
  }
});

test('元素组件对 view 判空（view 为 null 时不渲染）', () => {
  for (const c of ELEMENT_COMPONENTS) {
    const wxml = read(c, 'wxml');
    assert.ok(/wx:if="\{\{view\}\}"/.test(wxml), `${c}.wxml 未对 view 判空`);
  }
});

test('语音卡片渲染波形条与时长', () => {
  const wxml = read('element-audio', 'wxml');
  assert.ok(wxml.includes('waveformBars'), '应渲染波形条');
  assert.ok(wxml.includes('durationText'), '应渲染时长');
});

test('视频卡片渲染封面与时长', () => {
  const wxml = read('element-video', 'wxml');
  assert.ok(wxml.includes('coverFileId'), '应渲染封面');
  assert.ok(wxml.includes('durationText'), '应渲染时长');
});

test('图片卡片优先用缩略图', () => {
  const wxml = read('element-image', 'wxml');
  assert.ok(wxml.includes('thumbFileId'), '应支持缩略图');
  assert.ok(wxml.includes('fileId'), '应支持原图兜底');
});

test('文本框渲染 text 与 bubbleStyle', () => {
  const wxml = read('element-textbox', 'wxml');
  assert.ok(wxml.includes('view.payload.text'), '应渲染文本');
  assert.ok(wxml.includes('bubbleStyle'), '应支持气泡样式');
});

/* ───────── 通用红线 ───────── */

test('7 个组件的 js 不得调用 wx.*（纯展示，逻辑都在 core/render）', () => {
  for (const c of RENDER_COMPONENTS) {
    const js = read(c, 'js');
    assert.ok(!/\bwx\./.test(js), `${c}.js 不应调用 wx.*`);
  }
});

test('7 个组件的 wxss 不得出现纯黑 #000（禁用清单）', () => {
  for (const c of RENDER_COMPONENTS) {
    const wxss = read(c, 'wxss').toLowerCase();
    assert.ok(!/#000\b/.test(wxss), `${c}.wxss 出现纯黑`);
    assert.ok(!/#000000/.test(wxss), `${c}.wxss 出现纯黑`);
  }
});

test('7 个组件的 wxml / wxss 不得使用系统原生 switch / slider / picker', () => {
  for (const c of RENDER_COMPONENTS) {
    const wxml = read(c, 'wxml');
    const wxss = read(c, 'wxss');
    for (const tag of ['<switch', '<slider', '<picker']) {
      assert.ok(!wxml.includes(tag), `${c}.wxml 出现原生控件 ${tag}`);
    }
    assert.ok(!/switch|slider|picker/.test(wxss), `${c}.wxss 不应针对原生控件写样式`);
  }
});

test('尺寸一律用 rpx，不得出现 px（除 0 与 1rpx 细线）', () => {
  for (const c of RENDER_COMPONENTS) {
    const wxss = read(c, 'wxss');
    const hits = wxss.match(/[0-9.]+px/g) || [];
    assert.deepStrictEqual(hits, [], `${c}.wxss 出现 px：${hits.join(', ')}`);
  }
});

test('组件 js 必须有 Component({...}) 定义', () => {
  for (const c of RENDER_COMPONENTS) {
    const js = read(c, 'js');
    assert.ok(/Component\(\s*\{/.test(js), `${c}.js 缺少 Component({...})`);
  }
});

note(`组件目录：${COMPONENTS_DIR}`);
note(`本文件只做静态契约断言；视觉验收需模拟器 / 真机（ISSUE-33）`);

finish('ISSUE-06 components');
