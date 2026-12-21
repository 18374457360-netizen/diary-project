/**
 * styles 仓储 —— 风格包
 *
 * 存储策略（docs/第六章-数据结构推导版.md §5）：
 *   系统预设（openid = null）走代码包，**不进 Storage**，避免占用 10MB 配额；
 *   用户自定义（参考图提取生成）才入 Storage。
 *
 * ⚠️ MVP 阶段：风格包引擎与 3 套预设在 ISSUE-20 实现。
 *   本仓储提供数据结构与 CRUD，预设内容由 core/style/presets.js 提供。
 */

const { keys } = require('./storage.js');

const ERR = {
  BAD_INPUT: 'BAD_INPUT',
  NOT_FOUND: 'NOT_FOUND',
};

/** 系统预设风格（代码包内，不占 Storage） */
const PRESETS = [
  {
    _id: 'style_default',
    openid: null,
    name: '默认',
    source: 'preset',
    sourceFileId: null,
    palette: {
      bg: '#F8F5EE',
      paper: '#FFFDF8',
      text: '#3A3734',
      accent: '#C78A68',
      secondary: '#C8C2B8',
      muted: '#B8B0A8',
    },
    background: { type: 'grid', color: '#FFFDF8', gridSize: 32, lineColor: '#EFE8E0' },
    typography: { titleFont: 'sys', bodyFont: 'sys', fontSizeScale: 1, lineHeight: 1.8, letterSpacing: 0 },
    frame: { type: 'polaroid', radius: 20, borderWidth: 10, borderColor: '#FFFFFF', shadow: true },
    stickerStyle: { strokeColor: '#FFFFFF', strokeWidth: 5, shadow: true, defaultOpacity: 1 },
    layout: { margin: 40, gutter: 24, imageShape: 'rounded', imageRadius: 20, density: 'airy', align: 'left' },
    decorDensity: 0.3,
  },
];

function createStylesRepo(deps) {
  const { openid, adapter } = deps;

  function readCustom() {
    return adapter.getStorage(keys.styles(openid)) || {};
  }

  function writeCustom(all) {
    adapter.setStorage(keys.styles(openid), all);
  }

  /** 取风格（预设 + 自定义） */
  function get(styleId) {
    const preset = PRESETS.find((p) => p._id === styleId);
    if (preset) return preset;
    return readCustom()[styleId] || null;
  }

  /** 全部可用风格：预设在前，自定义在后 */
  function list() {
    const custom = Object.values(readCustom()).sort(
      (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
    );
    return PRESETS.concat(custom);
  }

  /** 新增自定义风格（参考图提取生成，ISSUE-21） */
  function create(style) {
    if (!style || typeof style !== 'object' || !style._id) {
      const e = new Error('style 必须包含 _id');
      e.code = ERR.BAD_INPUT;
      throw e;
    }
    const all = readCustom();
    const now = Date.now();
    const record = Object.assign({}, style, {
      openid,
      source: style.source || 'reference',
      createdAt: now,
      updatedAt: now,
    });
    all[record._id] = record;
    writeCustom(all);
    return record;
  }

  /** 更新自定义风格 */
  function update(styleId, patch) {
    const all = readCustom();
    if (!all[styleId]) {
      const e = new Error(`风格不存在或为系统预设：${styleId}`);
      e.code = ERR.NOT_FOUND;
      throw e;
    }
    const next = Object.assign({}, all[styleId], patch, { updatedAt: Date.now() });
    all[styleId] = next;
    writeCustom(all);
    return next;
  }

  /** 删除自定义风格 */
  function remove(styleId) {
    const all = readCustom();
    if (!all[styleId]) return false;
    delete all[styleId];
    writeCustom(all);
    return true;
  }

  return { get, list, create, update, remove, PRESETS };
}

module.exports = { ERR, PRESETS, createStylesRepo };
