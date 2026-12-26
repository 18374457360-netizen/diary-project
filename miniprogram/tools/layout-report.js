/**
 * 布局引擎验收报告（Node CLI，不依赖小程序环境）
 *
 * 替代 pages/debug-layout 可视化调试页 —— ISSUE-05 要求不碰 WXML，
 * 验收②的 500 / 3000 / 20000 字改用本脚本输出可核对的报告。
 *
 * 运行：
 *   node miniprogram/tools/layout-report.js
 *   node miniprogram/tools/layout-report.js 800        # 自定义字数
 */

const { layout, ENGINE_VERSION } = require('../core/layout/index.js');
const { resolvePageSpec } = require('../core/layout/constants.js');

const DEFAULT_STYLE = {
  fontFamily: 'system',
  fontSize: 28,
  lineHeight: 1.6,
  letterSpacing: 0,
  color: '#3A3734',
  align: 'left',
};

function makeEntry(text, elements) {
  return {
    _id: 'report_entry',
    date: '2026-12-24',
    styleId: 'style_default',
    textFlow: {
      defaultStyle: DEFAULT_STYLE,
      blocks: [{ id: 'b1', type: 'p', text }],
    },
    elements: elements || [],
  };
}

/** 校验连续性，返回问题列表 */
function checkContiguity(result) {
  const problems = [];
  const textPages = result.pages.filter((p) => p.textRange !== null);

  let cursor = 0;
  for (let i = 0; i < textPages.length; i++) {
    const p = textPages[i];
    if (p.globalStart !== cursor) {
      problems.push(`第 ${i} 页起点 ${p.globalStart} ≠ 期望 ${cursor}（缺口或重叠）`);
    }
    cursor = p.globalEnd;
  }
  if (cursor !== result.stats.textLength) {
    problems.push(`末页终点 ${cursor} ≠ 总长 ${result.stats.textLength}`);
  }

  // 逐行再校验一次
  let lineCursor = 0;
  let rendered = 0;
  for (const p of textPages) {
    for (const l of p.lines) {
      if (l.globalStart !== lineCursor) {
        problems.push(`行起点 ${l.globalStart} ≠ 期望 ${lineCursor}`);
      }
      lineCursor = l.globalEnd;
      rendered += l.text.length;
    }
  }
  if (rendered !== result.stats.textLength) {
    problems.push(`渲染字数 ${rendered} ≠ 总长 ${result.stats.textLength}`);
  }

  return problems;
}

function report(label, text, specKey) {
  const spec = resolvePageSpec(specKey || 'TN');
  const r = layout(makeEntry(text), null, specKey || 'TN');
  const problems = checkContiguity(r);
  const textPages = r.pages.filter((p) => p.textRange !== null);

  console.log(`\n── ${label}（${specKey || 'TN'}，文本区 ${spec.textWidth}×${spec.textHeight}rpx）──`);
  console.log(`  文字长度      ${r.stats.textLength}`);
  console.log(`  行数          ${r.stats.lineCount}`);
  console.log(`  文字页        ${textPages.length}`);
  console.log(`  媒体页        ${r.stats.mediaPageCount}`);
  console.log(`  总页数        ${r.stats.pageCount}`);
  console.log(`  双页组        ${r.spreads.length}`);
  console.log(`  每页行数分布  ${textPages.map((p) => p.lines.length).join(' / ')}`);
  console.log(`  首页 textRange ${JSON.stringify(textPages[0] ? textPages[0].textRange : null)}`);
  console.log(`  末页 textRange ${JSON.stringify(textPages[textPages.length - 1] ? textPages[textPages.length - 1].textRange : null)}`);
  console.log(`  末页 usedHeight ${textPages.length ? textPages[textPages.length - 1].usedHeight.toFixed(1) : '-'} / ${spec.textHeight}`);
  console.log(`  告警          ${r.warnings.length ? r.warnings.map((w) => w.code).join(', ') : '无'}`);
  console.log(`  连续性校验    ${problems.length ? '❌ ' + problems.join('；') : '✅ 无缺口、无重叠'}`);

  return problems.length === 0;
}

console.log(`\n=== ISSUE-05 布局引擎验收报告 ===`);
console.log(`引擎版本 ${ENGINE_VERSION}`);

const custom = process.argv[2] ? Number(process.argv[2]) : null;

let allOk = true;

if (custom && Number.isFinite(custom) && custom > 0) {
  allOk = report(`自定义 ${custom} 字`, '字'.repeat(custom), 'TN') && allOk;
} else {
  allOk = report('500 字', '字'.repeat(500), 'TN') && allOk;
  allOk = report('3000 字', '字'.repeat(3000), 'TN') && allOk;
  allOk = report('20000 字', '字'.repeat(20000), 'TN') && allOk;
  allOk = report('20000 字', '字'.repeat(20000), 'A5') && allOk;

  // 标点与混排
  const mixed = '今天天气很好，我们去公园散步吧！'.repeat(120);
  allOk = report('标点混排', mixed, 'TN') && allOk;

  // 留白
  allOk = report('一句话（留白）', '今天天气很好', 'TN') && allOk;

  // 文字 + 媒体
  const withMedia = makeEntry('字'.repeat(500), [
    { id: 'e1', type: 'image', x: 40, y: 60, w: 100, h: 100, rotate: 0, zIndex: 0 },
    { id: 'e2', type: 'image', x: 300, y: 60, w: 100, h: 100, rotate: 0, zIndex: 1 },
    { id: 's1', type: 'sticker', x: 320, y: 200, w: 80, h: 80, rotate: 0, zIndex: 2, crop: { x: 0, y: 0, w: 1, h: 1 } },
  ]);
  const rm = layout(withMedia, null, 'TN');
  console.log(`\n── 文字 + 媒体（规则 4：媒体另起新页）──`);
  console.log(`  总页数    ${rm.pages.length}（文字 ${rm.stats.textPageCount} + 媒体 ${rm.stats.mediaPageCount}）`);
  console.log(`  页类型    ${rm.pages.map((p) => p.kind).join(' / ')}`);
  console.log(`  媒体页元素 ${rm.pages.filter((p) => p.kind === 'media').map((p) => p.elements.join(',')).join(' | ')}`);
  console.log(`  告警      ${rm.warnings.map((w) => w.code).join(', ') || '无'}`);
  const mediaAfterText = rm.pages.every((p, i) => p.kind === 'text' || i >= rm.stats.textPageCount);
  console.log(`  媒体在文字页之后 ${mediaAfterText ? '✅' : '❌'}`);
  allOk = mediaAfterText && allOk;
}

console.log(`\n${allOk ? '✅ 全部验收项通过' : '❌ 存在未通过项'}`);
process.exit(allOk ? 0 : 1);
