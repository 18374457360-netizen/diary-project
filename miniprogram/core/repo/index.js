/**
 * 仓储层统一入口
 *
 * 用法（app.js）：
 *   const { initRepo } = require('./core/repo/index.js');
 *   this.globalData.repo = initRepo({ openid: 'local' });
 *
 * 用法（单测）：
 *   const { createRepo } = require('./core/repo/index.js');
 *   const { createMemoryAdapter } = require('./core/repo/storage.js');
 *   const repo = createRepo({ openid: 'test', adapter: createMemoryAdapter() });
 *
 * 依赖注入：仓储层不直接依赖 wx.*，全部通过 adapter。
 */

const { createWxAdapter, createMemoryAdapter } = require('./storage.js');
const { createEntriesRepo } = require('./entries.js');
const { createBooksRepo } = require('./books.js');
const { createStickersRepo } = require('./stickers.js');
const { createStylesRepo } = require('./styles.js');

/**
 * 创建仓储实例
 * @param {object} deps
 * @param {string} deps.openid
 * @param {object} deps.adapter 存储适配器
 */
function createRepo(deps) {
  if (!deps || !deps.openid) throw new Error('[repo] openid 必填');
  if (!deps.adapter) throw new Error('[repo] adapter 必填');

  const base = { openid: deps.openid, adapter: deps.adapter };

  return {
    openid: deps.openid,
    entries: createEntriesRepo(base),
    books: createBooksRepo(base),
    stickers: createStickersRepo(base),
    styles: createStylesRepo(base),
    adapter: deps.adapter,
  };
}

/**
 * 小程序环境初始化（自动使用 wx 适配器）
 * @param {object} deps
 * @param {string} deps.openid
 * @param {object} [deps.wx] 可选注入，便于测试
 */
function initRepo(deps) {
  const adapter = createWxAdapter({ wx: deps && deps.wx });
  return createRepo({ openid: deps.openid, adapter });
}

module.exports = {
  createRepo,
  initRepo,
  createWxAdapter,
  createMemoryAdapter,
};
