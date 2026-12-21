/**
 * stickers 仓储 —— 我的贴纸库
 *
 * 设计点（docs/第六章-数据结构推导版.md §4）：
 *   贴纸存「烘焙版 + 原始版 + 参数」三份。
 *   烘焙版保证渲染/导出零计算开销；原始版 + 参数保证可再次编辑。
 *
 * 存储：Storage 存索引元数据 + 文件系统存参数 JSON。
 * 图片文件（baked/raw/source）本身由 media 层管理，这里只存路径引用。
 *
 * ⚠️ MVP 阶段：贴纸库 UI 在 ISSUE-26，抠图链路在 ISSUE-24/25。
 *   本仓储只提供数据结构与 CRUD，不涉及图片处理。
 */

const { keys, stickerPath } = require('./storage.js');
const { LIMIT } = require('../theme/tokens.js');

const ERR = {
  BAD_INPUT: 'BAD_INPUT',
  NOT_FOUND: 'NOT_FOUND',
  LIMIT_EXCEEDED: 'LIMIT_EXCEEDED',
};

let seq = 0;
/** 生成贴纸 ID */
function newStickerId() {
  seq += 1;
  return `st_${Date.now().toString(36)}_${seq.toString(36)}`;
}

function createStickersRepo(deps) {
  const { openid, adapter } = deps;

  function readIndex() {
    return adapter.getStorage(keys.stickers(openid)) || {};
  }

  function writeIndex(index) {
    adapter.setStorage(keys.stickers(openid), index);
  }

  function readBody(id) {
    const text = adapter.readFile(stickerPath(adapter.userDataPath, openid, id));
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch (e) {
      console.error('[stickers] 正文解析失败', id, e);
      return null;
    }
  }

  /** 未删除的贴纸数量 */
  function count() {
    return Object.values(readIndex()).filter((m) => !m.deleted).length;
  }

  /** 取贴纸（不含已删除） */
  function get(id) {
    const meta = readIndex()[id];
    if (!meta || meta.deleted) return null;
    return readBody(id);
  }

  /** 列表（不含已删除），按创建时间降序 */
  function list() {
    return Object.values(readIndex())
      .filter((m) => !m.deleted)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  /**
   * 新增贴纸
   * @param {object} sticker
   * @returns {object} 完整贴纸记录
   */
  function create(sticker) {
    if (!sticker || typeof sticker !== 'object') {
      const e = new Error('sticker 必须是对象');
      e.code = ERR.BAD_INPUT;
      throw e;
    }

    if (count() >= LIMIT.stickerLib) {
      const e = new Error(`贴纸库已达上限 ${LIMIT.stickerLib} 张`);
      e.code = ERR.LIMIT_EXCEEDED;
      throw e;
    }

    const id = sticker.id || newStickerId();
    const now = Date.now();
    const record = {
      _id: id,
      id,
      openid,
      name: sticker.name || '未命名贴纸',
      bakedFileId: sticker.bakedFileId || null,
      rawFileId: sticker.rawFileId || null,
      sourceFileId: sticker.sourceFileId || null,
      sourceDate: sticker.sourceDate || null,
      width: sticker.width || 0,
      height: sticker.height || 0,
      size: sticker.size || 0,
      editParams: Object.assign(
        {
          feather: 0,
          stroke: null,
          shadow: null,
          opacity: 1,
          flipX: false,
          maskFileId: null,
        },
        sticker.editParams || {}
      ),
      usageCount: 0,
      deleted: false,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    adapter.writeFile(stickerPath(adapter.userDataPath, openid, id), JSON.stringify(record));
    const index = readIndex();
    index[id] = {
      id,
      name: record.name,
      width: record.width,
      height: record.height,
      size: record.size,
      usageCount: 0,
      deleted: false,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    writeIndex(index);
    return record;
  }

  /** 更新贴纸（名称或编辑参数） */
  function update(id, patch) {
    const record = get(id);
    if (!record) {
      const e = new Error(`贴纸不存在：${id}`);
      e.code = ERR.NOT_FOUND;
      throw e;
    }

    const next = Object.assign({}, record, {
      name: patch && patch.name !== undefined ? patch.name : record.name,
      editParams: Object.assign({}, record.editParams, (patch && patch.editParams) || {}),
      updatedAt: Date.now(),
    });

    adapter.writeFile(stickerPath(adapter.userDataPath, openid, id), JSON.stringify(next));

    const index = readIndex();
    if (index[id]) {
      index[id].name = next.name;
      index[id].updatedAt = next.updatedAt;
      writeIndex(index);
    }
    return next;
  }

  /** 引用计数 +1（贴纸被放到某页时调用） */
  function touch(id) {
    const index = readIndex();
    if (!index[id] || index[id].deleted) return false;
    index[id].usageCount = (index[id].usageCount || 0) + 1;
    writeIndex(index);
    return true;
  }

  /** 软删除 */
  function softDelete(id) {
    const index = readIndex();
    if (!index[id] || index[id].deleted) return false;
    index[id].deleted = true;
    index[id].deletedAt = Date.now();
    writeIndex(index);

    const body = readBody(id);
    if (body) {
      body.deleted = true;
      body.deletedAt = index[id].deletedAt;
      adapter.writeFile(stickerPath(adapter.userDataPath, openid, id), JSON.stringify(body));
    }
    return true;
  }

  /** 物理删除 */
  function purge(id) {
    const index = readIndex();
    if (!index[id]) return false;
    adapter.unlink(stickerPath(adapter.userDataPath, openid, id));
    delete index[id];
    writeIndex(index);
    return true;
  }

  /** 回收站列表 */
  function listDeleted() {
    return Object.values(readIndex())
      .filter((m) => m.deleted)
      .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  }

  return { get, list, count, create, update, touch, softDelete, purge, listDeleted };
}

module.exports = { ERR, createStickersRepo, newStickerId };
