/**
 * entries 仓储 —— 每日手账（核心集合）
 *
 * 唯一键：(openid, date)
 * 存储：Storage 存索引元数据（按年分片） + 文件系统存正文 JSON
 *
 * 数据结构来源：docs/第六章-数据结构推导版.md §2
 *
 * 设计总纲落地：
 *  1. 一天一条记录 → (openid, date) 唯一键，重复写入即更新
 *  2. 页是派生数据 → 只存文字流 + 元素 + 风格引用，不存页
 *  3. 主题与内容分离 → 只存 styleId + styleOverrides
 */

const { keys, entryPath } = require('./storage.js');

/** 日期格式校验：YYYY-MM-DD */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 校验日期语义合法性（格式 + 月份 1~12 + 日期不超当月天数）
 *
 * 只靠正则会放过 2026-13-01、2026-02-30 这类非法日期，
 * 而它们会污染按月聚合与页序列。
 */
function isValidDate(date) {
  if (typeof date !== 'string' || !DATE_RE.test(date)) return false;
  const [y, m, d] = date.split('-').map(Number);
  if (m < 1 || m > 12) return false;
  if (d < 1) return false;
  // 用 UTC 构造，避开本地时区偏移
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** 月份格式校验：YYYY-MM */
const MONTH_RE = /^\d{4}-\d{2}$/;

/** 校验月份语义合法性（格式 + 月份 1~12） */
function isValidMonth(month) {
  if (typeof month !== 'string' || !MONTH_RE.test(month)) return false;
  const m = Number(month.slice(5, 7));
  return m >= 1 && m <= 12;
}

/** 错误码 */
const ERR = {
  BAD_DATE: 'BAD_DATE',
  NOT_FOUND: 'NOT_FOUND',
  VERSION_CONFLICT: 'VERSION_CONFLICT',
  BAD_INPUT: 'BAD_INPUT',
};

/** 创建一个 entry 的默认值 */
function createDefaultEntry(date, openid) {
  const now = Date.now();
  return {
    _id: `${openid}_${date}`,
    openid,
    date,
    month: date.slice(0, 7),
    mood: null,
    styleId: 'style_default',
    styleOverrides: {},
    textFlow: {
      defaultStyle: {
        fontFamily: 'system',
        fontSize: 28,
        lineHeight: 1.8,
        letterSpacing: 0,
        color: '#3A3734',
        align: 'left',
      },
      blocks: [],
      totalLength: 0,
    },
    elements: [],
    pageOverrides: {},
    stats: { imageCount: 0, videoCount: 0, audioCount: 0, textLength: 0, elementCount: 0 },
    deleted: false,
    deletedAt: null,
    version: 0,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 依据实际内容重算冗余统计字段
 *
 * 验收②要求 stats 与实际 elements 一致，所以每次写入都重算，
 * 不信任调用方传入的 stats。
 */
function recomputeStats(entry) {
  const elements = Array.isArray(entry.elements) ? entry.elements : [];
  const blocks = (entry.textFlow && entry.textFlow.blocks) || [];

  let imageCount = 0;
  let videoCount = 0;
  let audioCount = 0;
  for (const el of elements) {
    if (!el || !el.type) continue;
    if (el.type === 'image') imageCount++;
    else if (el.type === 'video') videoCount++;
    else if (el.type === 'audio') audioCount++;
  }

  let textLength = 0;
  for (const b of blocks) {
    if (b && typeof b.text === 'string') textLength += b.text.length;
  }

  entry.stats = {
    imageCount,
    videoCount,
    audioCount,
    textLength,
    elementCount: elements.length,
  };

  if (entry.textFlow) entry.textFlow.totalLength = textLength;

  return entry;
}

/** 校验并规范化 entry，失败抛错 */
function normalize(entry, openid, date) {
  if (!isValidDate(date)) {
    const e = new Error(`日期非法：${date}（应为真实存在的 YYYY-MM-DD）`);
    e.code = ERR.BAD_DATE;
    throw e;
  }
  if (!entry || typeof entry !== 'object') {
    const e = new Error('entry 必须是对象');
    e.code = ERR.BAD_INPUT;
    throw e;
  }

  const base = createDefaultEntry(date, openid);

  // 强制唯一键组成部分不可被调用方篡改
  base.openid = openid;
  base.date = date;
  base.month = date.slice(0, 7);

  if (entry.mood !== undefined) base.mood = entry.mood;
  if (typeof entry.styleId === 'string') base.styleId = entry.styleId;
  if (entry.styleOverrides && typeof entry.styleOverrides === 'object') {
    base.styleOverrides = entry.styleOverrides;
  }

  if (entry.textFlow && typeof entry.textFlow === 'object') {
    const tf = entry.textFlow;
    if (tf.defaultStyle && typeof tf.defaultStyle === 'object') {
      base.textFlow.defaultStyle = Object.assign({}, base.textFlow.defaultStyle, tf.defaultStyle);
    }
    if (Array.isArray(tf.blocks)) {
      base.textFlow.blocks = tf.blocks.filter((b) => b && typeof b.text === 'string');
    }
  }

  if (Array.isArray(entry.elements)) {
    base.elements = entry.elements.filter((el) => el && typeof el.type === 'string');
  }
  if (entry.pageOverrides && typeof entry.pageOverrides === 'object') {
    base.pageOverrides = entry.pageOverrides;
  }

  base.deleted = entry.deleted === true;
  base.deletedAt = entry.deletedAt || null;
  base.version = Number.isInteger(entry.version) && entry.version >= 0 ? entry.version : 0;
  base.createdAt = entry.createdAt || base.createdAt;

  return recomputeStats(base);
}

/** 由 entry 生成索引元数据（轻量，用于按月聚合与书架统计） */
function toMeta(entry) {
  return {
    date: entry.date,
    month: entry.month,
    version: entry.version,
    deleted: entry.deleted,
    deletedAt: entry.deletedAt,
    updatedAt: entry.updatedAt,
    mood: entry.mood ? entry.mood.key : null,
    stats: entry.stats,
  };
}

/**
 * 创建 entries 仓储
 * @param {object} deps
 * @param {string} deps.openid
 * @param {object} deps.adapter 存储适配器
 */
function createEntriesRepo(deps) {
  const { openid, adapter } = deps;

  /** 读某年索引 */
  function readYearIndex(year) {
    return adapter.getStorage(keys.entriesOfYear(openid, year)) || {};
  }

  /** 写某年索引，并维护年份列表 */
  function writeYearIndex(year, index) {
    adapter.setStorage(keys.entriesOfYear(openid, year), index);

    const years = adapter.getStorage(keys.years(openid)) || [];
    if (!years.includes(year)) {
      years.push(year);
      years.sort();
      adapter.setStorage(keys.years(openid), years);
    }
  }

  /** 所有有数据的年份，升序 */
  function listYears() {
    return (adapter.getStorage(keys.years(openid)) || []).slice().sort();
  }

  /** 读正文；不存在返回 null */
  function readBody(date) {
    const text = adapter.readFile(entryPath(adapter.userDataPath, openid, date));
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch (e) {
      console.error('[entries] 正文解析失败', date, e);
      return null;
    }
  }

  /**
   * 取某天记录
   * @param {string} date YYYY-MM-DD
   * @param {object} [opts]
   * @param {boolean} [opts.includeDeleted] 是否包含已软删除的
   */
  function get(date, opts) {
    if (!isValidDate(date)) return null;
    const includeDeleted = opts && opts.includeDeleted;
    const year = date.slice(0, 4);
    const meta = readYearIndex(year)[date];
    if (!meta) return null;
    if (meta.deleted && !includeDeleted) return null;

    const body = readBody(date);
    if (!body) return null;
    return body;
  }

  /** 判断某天是否有记录（不含已删除） */
  function exists(date) {
    if (!isValidDate(date)) return false;
    const meta = readYearIndex(date.slice(0, 4))[date];
    return !!meta && !meta.deleted;
  }

  /**
   * 保存（新增或更新）
   *
   * 乐观锁：调用方传 expectedVersion 时，若与当前版本不一致则拒绝，
   * 防止多端/多标签并发覆盖。
   *
   * @param {string} date
   * @param {object} entry
   * @param {object} [opts]
   * @param {number} [opts.expectedVersion] 期望的当前版本；不传则跳过乐观锁校验
   * @returns {{entry: object, created: boolean}}
   */
  function save(date, entry, opts) {
    const year = date.slice(0, 4);
    const index = readYearIndex(year);
    const currentMeta = index[date];

    // 乐观锁校验
    if (opts && Number.isInteger(opts.expectedVersion)) {
      const currentVersion = currentMeta ? currentMeta.version : -1;
      if (currentVersion !== opts.expectedVersion) {
        const e = new Error(
          `乐观锁冲突：${date} 期望版本 ${opts.expectedVersion}，实际版本 ${currentVersion}`
        );
        e.code = ERR.VERSION_CONFLICT;
        e.currentVersion = currentVersion;
        throw e;
      }
    }

    const created = !currentMeta;
    const next = normalize(
      Object.assign({}, entry, {
        version: currentMeta ? currentMeta.version + 1 : 0,
        createdAt: currentMeta ? readBody(date)?.createdAt : undefined,
      }),
      openid,
      date
    );
    next.updatedAt = Date.now();

    // 先写正文，成功后再更新索引，避免索引指向不存在的正文
    adapter.writeFile(entryPath(adapter.userDataPath, openid, date), JSON.stringify(next));
    index[date] = toMeta(next);
    writeYearIndex(year, index);

    return { entry: next, created };
  }

  /**
   * 软删除
   * @returns {boolean} 是否真的删了一条
   */
  function softDelete(date) {
    const entry = get(date, { includeDeleted: true });
    if (!entry || entry.deleted) return false;
    entry.deleted = true;
    entry.deletedAt = Date.now();
    save(date, entry);
    return true;
  }

  /**
   * 从回收站恢复
   * @returns {boolean} 是否真的恢复了一条
   */
  function restore(date) {
    const entry = get(date, { includeDeleted: true });
    if (!entry || !entry.deleted) return false;
    entry.deleted = false;
    entry.deletedAt = null;
    save(date, entry);
    return true;
  }

  /**
   * 物理删除（回收站 30 天清理用）
   * @returns {boolean}
   */
  function purge(date) {
    if (!isValidDate(date)) return false;
    const year = date.slice(0, 4);
    const index = readYearIndex(year);
    if (!index[date]) return false;

    adapter.unlink(entryPath(adapter.userDataPath, openid, date));
    delete index[date];
    adapter.setStorage(keys.entriesOfYear(openid, year), index);
    return true;
  }

  /**
   * 按月列出（不含已删除），按日期升序
   * @param {string} month YYYY-MM
   */
  function listByMonth(month) {
    if (!isValidMonth(month)) return [];
    const index = readYearIndex(month.slice(0, 4));
    return Object.values(index)
      .filter((m) => m.month === month && !m.deleted)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  /**
   * 按月聚合统计（书架封面用，不读正文）
   * @param {string} month YYYY-MM
   * @returns {{entryDays:number,imageCount:number,videoCount:number,audioCount:number,textLength:number}|null}
   */
  function aggregateMonth(month) {
    const list = listByMonth(month);
    if (!list.length) return null;
    const agg = { entryDays: list.length, imageCount: 0, videoCount: 0, audioCount: 0, textLength: 0 };
    for (const m of list) {
      agg.imageCount += m.stats.imageCount;
      agg.videoCount += m.stats.videoCount;
      agg.audioCount += m.stats.audioCount;
      agg.textLength += m.stats.textLength;
    }
    return agg;
  }

  /** 所有有内容的月份，降序（书架用） */
  function listMonths() {
    const months = new Set();
    for (const year of listYears()) {
      const index = readYearIndex(year);
      for (const m of Object.values(index)) {
        if (!m.deleted) months.add(m.month);
      }
    }
    return Array.from(months).sort().reverse();
  }

  /** 回收站列表（已软删除），按删除时间降序 */
  function listDeleted() {
    const out = [];
    for (const year of listYears()) {
      const index = readYearIndex(year);
      for (const m of Object.values(index)) {
        if (m.deleted) out.push(m);
      }
    }
    return out.sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  }

  return {
    get,
    exists,
    save,
    softDelete,
    restore,
    purge,
    listByMonth,
    aggregateMonth,
    listMonths,
    listDeleted,
    listYears,
  };
}

module.exports = {
  ERR,
  DATE_RE,
  MONTH_RE,
  isValidDate,
  isValidMonth,
  createEntriesRepo,
  createDefaultEntry,
  recomputeStats,
  normalize,
  toMeta,
};
