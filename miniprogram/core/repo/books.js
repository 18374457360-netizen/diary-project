/**
 * books 仓储 —— 月度手账本（封面与标题）
 *
 * 唯一键：(openid, month)
 *
 * 设计要点（docs/第六章-数据结构推导版.md §3）：
 *  「无内容空月份不展示」由查询实现——有 entries 的月份才展示；
 *  books 只在用户自定义过封面时创建。
 *  因此书架列表 = entries.listMonths() ∩ books 覆盖项，
 *  没有 books 记录的月份用默认封面。
 */

const { keys } = require('./storage.js');
const { isValidMonth, MONTH_RE } = require('./entries.js');

const ERR = {
  BAD_MONTH: 'BAD_MONTH',
  NOT_FOUND: 'NOT_FOUND',
};

/** 默认封面配置（books 记录不存在时使用） */
const DEFAULT_COVER = {
  coverId: 'cover_kraft_01',
  coverTitle: '',
  coverOverrides: { bgColor: '#D9BFA0', gridType: 'plain', titleColor: '#3A3734' },
};

function createBooksRepo(deps) {
  const { openid, adapter } = deps;

  function readAll() {
    return adapter.getStorage(keys.books(openid)) || {};
  }

  function writeAll(all) {
    adapter.setStorage(keys.books(openid), all);
  }

  /** 取某月封面配置；无记录时返回默认配置（不落库） */
  function get(month) {
    if (!isValidMonth(month)) return null;
    const book = readAll()[month];
    if (!book) {
      return Object.assign({ openid, month, isDefault: true }, DEFAULT_COVER, {
        stats: null,
        createdAt: null,
        updatedAt: null,
      });
    }
    return Object.assign({}, book, { isDefault: false });
  }

  /** 判断是否已有自定义记录 */
  function exists(month) {
    if (!isValidMonth(month)) return false;
    return !!readAll()[month];
  }

  /**
   * 保存封面自定义
   * @param {string} month YYYY-MM
   * @param {object} patch { coverId?, coverTitle?, coverOverrides? }
   */
  function save(month, patch) {
    if (!isValidMonth(month)) {
      const e = new Error(`月份非法：${month}（应为真实存在的 YYYY-MM）`);
      e.code = ERR.BAD_MONTH;
      throw e;
    }

    const all = readAll();
    const now = Date.now();
    const prev = all[month];

    const next = {
      _id: `${openid}_${month}`,
      openid,
      month,
      coverId: (patch && patch.coverId) || (prev && prev.coverId) || DEFAULT_COVER.coverId,
      coverTitle:
        patch && patch.coverTitle !== undefined
          ? patch.coverTitle
          : (prev && prev.coverTitle) || '',
      coverOverrides: Object.assign(
        {},
        DEFAULT_COVER.coverOverrides,
        (prev && prev.coverOverrides) || {},
        (patch && patch.coverOverrides) || {}
      ),
      createdAt: prev ? prev.createdAt : now,
      updatedAt: now,
    };

    all[month] = next;
    writeAll(all);
    return Object.assign({}, next, { isDefault: false });
  }

  /** 删除自定义记录，回落到默认封面 */
  function reset(month) {
    const all = readAll();
    if (!all[month]) return false;
    delete all[month];
    writeAll(all);
    return true;
  }

  /** 所有有自定义封面的月份 */
  function listCustomized() {
    return Object.keys(readAll()).sort();
  }

  return { get, exists, save, reset, listCustomized, DEFAULT_COVER };
}

module.exports = {
  ERR,
  MONTH_RE,
  DEFAULT_COVER,
  createBooksRepo,
};
