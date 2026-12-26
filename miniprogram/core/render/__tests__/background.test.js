/**
 * ISSUE-06 验收单测 · background（5 类背景描述符与内联 CSS）
 *
 * 运行：node miniprogram/core/render/__tests__/background.test.js
 *
 * 覆盖 ISSUE-06 验收：
 *   ② 5 种背景（方格/横线/牛皮纸/纯色/渐变）可切换
 *   ⑤ 纸纹透明度 6%~10%，不抢内容（背景图案线条透明度同样必须很低）
 *
 * 设计约束：
 *   - 纯函数，不依赖 wx.*，Node 可直接单测
 *   - 非法输入一律兜底并打 fallback 标记，绝不抛错阻塞渲染
 *   - 背景 CSS 里不得出现纯黑 #000，线条 alpha 必须 ≤ 0.12
 */

const { assert, test, note, finish } = require('./_harness.js');
const {
  resolveBackground,
  backgroundCss,
  clampTextureOpacity,
  BG_TYPES,
  BG_LABELS,
  TEXTURE_OPACITY,
} = require('../background.js');
const { resolvePageSpec } = require('../../layout/constants.js');

const TN = resolvePageSpec('TN');
const A5 = resolvePageSpec('A5');

/** 提取 CSS 声明里的所有 rgba(...) alpha 值 */
function alphasOf(css) {
  const out = [];
  const re = /rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)/g;
  let m;
  while ((m = re.exec(css)) !== null) out.push(Number(m[1]));
  return out;
}

/* ───────── 类型集合 ───────── */

test('BG_TYPES 恰好是 5 类，顺序与验收一致（方格/横线/牛皮纸/纯色/渐变）', () => {
  assert.deepStrictEqual(BG_TYPES, ['grid', 'line', 'kraft', 'plain', 'gradient']);
  assert.strictEqual(BG_TYPES.length, 5);
});

test('BG_LABELS 覆盖 5 类且为中文标签', () => {
  for (const t of BG_TYPES) {
    assert.ok(BG_LABELS[t], `缺少 ${t} 的标签`);
    assert.ok(/[\u4e00-\u9fa5]/.test(BG_LABELS[t]), `${t} 标签应为中文`);
  }
});

/* ───────── 5 类解析 ───────── */

test('plain：纯色，color 原样透传', () => {
  const d = resolveBackground({ type: 'plain', color: '#FFF9E6' }, TN);
  assert.strictEqual(d.type, 'plain');
  assert.strictEqual(d.color, '#FFF9E6');
  assert.strictEqual(d.fallback, false);
  assert.strictEqual(d.gradient, null);
});

test('grid：方格，gridSize 默认 32', () => {
  const d = resolveBackground({ type: 'grid' }, TN);
  assert.strictEqual(d.type, 'grid');
  assert.strictEqual(d.gridSize, 32);
  assert.strictEqual(d.lineGap, null);
});

test('line：横线，lineGap 默认 44.8（28rpx × 1.6），insetTop 对齐正文首行', () => {
  const d = resolveBackground({ type: 'line' }, TN);
  assert.strictEqual(d.type, 'line');
  assert.strictEqual(d.lineGap, 44.8);
  assert.strictEqual(d.insetTop, TN.marginY, '横线必须从正文首行位置开始，不能顶到页边');
  assert.strictEqual(d.gridSize, null);
});

test('line：A5 规格下 insetTop 跟随 marginY', () => {
  const d = resolveBackground({ type: 'line' }, A5);
  assert.strictEqual(d.insetTop, A5.marginY);
});

test('kraft：牛皮纸，未给 color 时用牛皮色 #D9BFA0', () => {
  const d = resolveBackground({ type: 'kraft' }, TN);
  assert.strictEqual(d.type, 'kraft');
  assert.strictEqual(d.color, '#D9BFA0');
});

test('kraft：显式给了 color 就用给定的', () => {
  const d = resolveBackground({ type: 'kraft', color: '#E8C99B' }, TN);
  assert.strictEqual(d.color, '#E8C99B');
});

test('gradient：渐变，from 跟随 color，to / angle 有默认值', () => {
  const d = resolveBackground({ type: 'gradient', color: '#F8F5EE' }, TN);
  assert.strictEqual(d.type, 'gradient');
  assert.strictEqual(d.gradient.from, '#F8F5EE');
  assert.strictEqual(d.gradient.to, '#E6EEF2');
  assert.strictEqual(d.gradient.angle, 135);
});

test('gradient：可覆盖 to / angle', () => {
  const d = resolveBackground({ type: 'gradient', color: '#F8F5EE', gradientTo: '#F7E9E6', angle: 90 }, TN);
  assert.strictEqual(d.gradient.to, '#F7E9E6');
  assert.strictEqual(d.gradient.angle, 90);
});

test('非 kraft / 非 gradient 类型未给 color 时用纸色 #F8F5EE', () => {
  for (const t of ['plain', 'grid', 'line']) {
    const d = resolveBackground({ type: t }, TN);
    assert.strictEqual(d.color, '#F8F5EE', `${t} 默认色应为纸色`);
  }
});

/* ───────── 非法输入兜底 ───────── */

test('bg 为 null / undefined / 非对象 → plain + 纸色 + fallback', () => {
  for (const bad of [null, undefined, 'grid', 42, true]) {
    const d = resolveBackground(bad, TN);
    assert.strictEqual(d.type, 'plain', `输入 ${String(bad)} 应兜底为 plain`);
    assert.strictEqual(d.color, '#F8F5EE');
    assert.strictEqual(d.fallback, true);
    assert.ok(d.fallbackReason, '兜底必须给出原因');
  }
});

test('未知 type → plain + fallback，reason 里带上原值', () => {
  const d = resolveBackground({ type: 'watercolor' }, TN);
  assert.strictEqual(d.type, 'plain');
  assert.strictEqual(d.fallback, true);
  assert.ok(d.fallbackReason.includes('watercolor'), `reason 应含原值，实际：${d.fallbackReason}`);
});

test('非法 color（不是 #RGB / #RRGGBB）→ 默认色 + fallback', () => {
  for (const bad of ['red', '#12', '#12345', 'rgb(1,2,3)', '', 123]) {
    const d = resolveBackground({ type: 'plain', color: bad }, TN);
    assert.strictEqual(d.color, '#F8F5EE', `非法色 ${String(bad)} 应兜底`);
    assert.strictEqual(d.fallback, true);
  }
});

test('color 显式为 null / undefined 等同「未给」：用默认色，但不算 fallback', () => {
  for (const absent of [null, undefined]) {
    const d = resolveBackground({ type: 'plain', color: absent }, TN);
    assert.strictEqual(d.color, '#F8F5EE');
    assert.strictEqual(d.fallback, false, `${String(absent)} 是「未给」，不应打 fallback`);
  }
});

test('#RGB 短写色合法，透传原值不做展开', () => {
  const d = resolveBackground({ type: 'plain', color: '#abc' }, TN);
  assert.strictEqual(d.color, '#abc');
  assert.strictEqual(d.fallback, false);
});

test('gridSize 越界 → 钳制到 [16, 64]', () => {
  assert.strictEqual(resolveBackground({ type: 'grid', gridSize: 4 }, TN).gridSize, 16);
  assert.strictEqual(resolveBackground({ type: 'grid', gridSize: 500 }, TN).gridSize, 64);
  assert.strictEqual(resolveBackground({ type: 'grid', gridSize: 48 }, TN).gridSize, 48);
  assert.strictEqual(resolveBackground({ type: 'grid', gridSize: 'abc' }, TN).gridSize, 32);
});

test('lineGap 越界 → 钳制到 [24, 96]', () => {
  assert.strictEqual(resolveBackground({ type: 'line', lineGap: 2 }, TN).lineGap, 24);
  assert.strictEqual(resolveBackground({ type: 'line', lineGap: 999 }, TN).lineGap, 96);
  assert.strictEqual(resolveBackground({ type: 'line', lineGap: 60 }, TN).lineGap, 60);
  assert.strictEqual(resolveBackground({ type: 'line', lineGap: null }, TN).lineGap, 44.8);
});

test('gradient angle 越界 → 钳制到 [0, 360]', () => {
  assert.strictEqual(resolveBackground({ type: 'gradient', angle: -30 }, TN).gradient.angle, 0);
  assert.strictEqual(resolveBackground({ type: 'gradient', angle: 720 }, TN).gradient.angle, 360);
  assert.strictEqual(resolveBackground({ type: 'gradient', angle: 'x' }, TN).gradient.angle, 135);
});

/* ───────── 纯函数性 ───────── */

test('不修改入参', () => {
  const bg = { type: 'grid', color: '#FFF9E6', gridSize: 40 };
  const snapshot = JSON.stringify(bg);
  resolveBackground(bg, TN);
  assert.strictEqual(JSON.stringify(bg), snapshot);
});

test('同一输入两次调用结果深度相等（可复现）', () => {
  const bg = { type: 'gradient', color: '#F8F5EE', gradientTo: '#F7E9E6', angle: 45 };
  assert.deepStrictEqual(resolveBackground(bg, TN), resolveBackground(bg, TN));
});

/* ───────── CSS 产出 ───────── */

test('5 类都能产出非空 CSS，且都带 background-color', () => {
  for (const t of BG_TYPES) {
    const css = backgroundCss(resolveBackground({ type: t }, TN));
    assert.ok(css.length > 0, `${t} CSS 为空`);
    assert.ok(css.includes('background-color'), `${t} 缺少 background-color`);
  }
});

test('plain CSS 只有底色，不带图案', () => {
  const css = backgroundCss(resolveBackground({ type: 'plain', color: '#F8F5EE' }, TN));
  assert.ok(css.includes('background-color:#F8F5EE'));
  assert.ok(!css.includes('gradient'), `plain 不应带渐变：${css}`);
});

test('grid CSS 含横竖两组线与 background-size', () => {
  const css = backgroundCss(resolveBackground({ type: 'grid', gridSize: 40 }, TN));
  assert.ok(css.includes('linear-gradient(to right'), '缺少竖线');
  assert.ok(css.includes('linear-gradient(to bottom'), '缺少横线');
  assert.ok(css.includes('background-size:40rpx 40rpx'), `尺寸应为 40rpx：${css}`);
});

test('line CSS 用 repeating-linear-gradient，间距等于 lineGap', () => {
  const css = backgroundCss(resolveBackground({ type: 'line', lineGap: 60 }, TN));
  assert.ok(css.includes('repeating-linear-gradient'), `应为重复渐变：${css}`);
  assert.ok(css.includes('60rpx'), `应含间距 60rpx：${css}`);
});

test('kraft CSS 带底色与斜向纤维纹理', () => {
  const css = backgroundCss(resolveBackground({ type: 'kraft' }, TN));
  assert.ok(css.includes('background-color:#D9BFA0'));
  assert.ok(css.includes('repeating-linear-gradient'), '牛皮纸应有纤维纹理');
});

test('gradient CSS 角度与两端色值正确', () => {
  const css = backgroundCss(
    resolveBackground({ type: 'gradient', color: '#F8F5EE', gradientTo: '#F7E9E6', angle: 90 }, TN)
  );
  assert.ok(css.includes('linear-gradient(90deg'), `角度应为 90deg：${css}`);
  assert.ok(css.includes('#F8F5EE') && css.includes('#F7E9E6'), `两端色值缺失：${css}`);
});

test('任何背景 CSS 都不含纯黑 #000 / #000000 / black', () => {
  for (const t of BG_TYPES) {
    const css = backgroundCss(resolveBackground({ type: t }, TN)).toLowerCase();
    assert.ok(!css.includes('#000'), `${t} 出现纯黑：${css}`);
    assert.ok(!css.includes('black'), `${t} 出现 black：${css}`);
  }
});

test('背景线条 alpha 全部 ≤ 0.12（不抢内容）', () => {
  for (const t of BG_TYPES) {
    const css = backgroundCss(resolveBackground({ type: t }, TN));
    for (const a of alphasOf(css)) {
      assert.ok(a <= 0.12, `${t} 线条 alpha ${a} 超过 0.12，会抢内容`);
    }
  }
});

test('backgroundCss 传入非法描述符 → 兜底为纯色 CSS，不抛错', () => {
  for (const bad of [null, undefined, 'grid', 42, { type: 'unknown' }]) {
    const css = backgroundCss(bad);
    assert.ok(css.includes('background-color:#F8F5EE'), `输入 ${String(bad)} 应兜底纯色：${css}`);
  }
});

test('backgroundCss 不修改入参', () => {
  const d = resolveBackground({ type: 'grid' }, TN);
  const snapshot = JSON.stringify(d);
  backgroundCss(d);
  assert.strictEqual(JSON.stringify(d), snapshot);
});

/* ───────── 纸纹透明度（验收⑤） ───────── */

test('TEXTURE_OPACITY 区间为 6~10，默认 8', () => {
  assert.strictEqual(TEXTURE_OPACITY.min, 6);
  assert.strictEqual(TEXTURE_OPACITY.max, 10);
  assert.strictEqual(TEXTURE_OPACITY.default, 8);
});

test('clampTextureOpacity 钳制到 [6, 10]', () => {
  assert.strictEqual(clampTextureOpacity(0), 6);
  assert.strictEqual(clampTextureOpacity(3), 6);
  assert.strictEqual(clampTextureOpacity(6), 6);
  assert.strictEqual(clampTextureOpacity(8), 8);
  assert.strictEqual(clampTextureOpacity(10), 10);
  assert.strictEqual(clampTextureOpacity(25), 10);
});

test('clampTextureOpacity 非数字 → 默认 8', () => {
  for (const bad of [null, undefined, 'x', NaN, {}, []]) {
    assert.strictEqual(clampTextureOpacity(bad), 8, `输入 ${String(bad)} 应回默认 8`);
  }
});

note('5 类背景 CSS 样例：');
for (const t of BG_TYPES) {
  note(`${t} → ${backgroundCss(resolveBackground({ type: t }, TN))}`);
}

finish('ISSUE-06 background');
