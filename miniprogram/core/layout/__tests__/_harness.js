/**
 * 布局引擎单测脚手架（纯 Node，无 wx 依赖）
 *
 * 与 core/repo/__tests__/repo.test.js 保持同一套写法：
 * 原生 assert + 自建 test()，不引入 jest 等第三方依赖。
 *
 * 用法：
 *   const { test, finish } = require('./_harness.js');
 *   test('名称', () => { assert.ok(...) });
 *   finish('ISSUE-05 measure');
 */

const assert = require('assert');

let passed = 0;
let failed = 0;
const lines = [];

/** 注册并立即执行一个用例 */
function test(name, fn) {
  try {
    fn();
    passed++;
    lines.push(`  ✅ ${name}`);
  } catch (e) {
    failed++;
    lines.push(`  ❌ ${name}\n     ${e && e.message ? e.message : e}`);
  }
}

/** 输出一条附加信息（实测数字等），不计入通过/失败 */
function note(text) {
  lines.push(`     ↳ ${text}`);
}

/** 打印汇总并按结果设置退出码 */
function finish(title) {
  console.log(`\n=== ${title} ===\n`);
  console.log(lines.join('\n'));
  console.log(`\n通过 ${passed} / ${passed + failed}`);
  if (failed > 0) {
    console.log(`❌ 有 ${failed} 项失败`);
    process.exit(1);
  }
  console.log('✅ 全部通过');
}

module.exports = { assert, test, note, finish };
