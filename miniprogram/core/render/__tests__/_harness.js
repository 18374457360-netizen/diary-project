/**
 * ISSUE-06 渲染层单测脚手架
 *
 * 直接复用 core/layout/__tests__/_harness.js，保持全项目同一套写法：
 * 原生 assert + 自建 test()，不引入 jest 等第三方依赖。
 * 这样两处不会各自演进出一套不同的断言风格。
 */

module.exports = require('../../layout/__tests__/_harness.js');
