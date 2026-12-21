/**
 * 存储适配器
 *
 * 平台约束（已查官方文档，2026-12-21）：
 *  - wx.setStorage：单个 key 最大 1MB，所有数据总量上限 10MB
 *    → 只存「索引 + 轻量元数据」，绝不存 entry 正文与媒体文件
 *  - 本地用户文件（USER_DATA_PATH）：与本地缓存文件合计 200MB，可申请提升至 1GB
 *    → entry 正文、媒体文件全部走这里
 *
 * 因此采用混合存储：
 *   Storage  = 索引（按年分片，避免单 key 超 1MB）
 *   文件系统 = entry 正文 JSON
 *
 * ⚠️ 存储选型与 ISSUE-04 原文的差异：
 *    原文写「用 wx.setStorage 分片或小程序本地数据库（选型需核实）」。
 *    核实结论：Storage 总量仅 10MB，无法承载正文，必须走混合方案。
 *
 * 依赖注入：仓储层不直接调用 wx.*，而是通过这里产出的适配器，
 * 这样单测可以在 Node 里注入内存实现。
 */

/** Storage 单 key 上限（字节），用于写入前校验 */
const STORAGE_KEY_MAX = 1024 * 1024;

/** 索引 key 前缀 */
const KEY_PREFIX = 'diary';

/**
 * 创建一个基于 wx 的存储适配器
 * @param {object} [deps]
 * @param {object} [deps.wx] wx 对象，默认取全局 wx
 */
function createWxAdapter(deps) {
  const wxObj = (deps && deps.wx) || (typeof wx !== 'undefined' ? wx : null);
  if (!wxObj) {
    throw new Error('[storage] 未找到 wx 对象，请在小程序环境运行或注入适配器');
  }

  const fs = wxObj.getFileSystemManager();
  const userDataPath = wxObj.env.USER_DATA_PATH;

  return {
    /** 读 Storage；不存在返回 undefined */
    getStorage(key) {
      try {
        const res = wxObj.getStorageSync(key);
        return res === '' ? undefined : res;
      } catch (e) {
        return undefined;
      }
    },

    /** 写 Storage；超单 key 上限时抛错（调用方需分片） */
    setStorage(key, value) {
      const json = JSON.stringify(value);
      if (json.length > STORAGE_KEY_MAX) {
        throw new Error(
          `[storage] key ${key} 体积 ${json.length} B 超过单 key 上限 ${STORAGE_KEY_MAX} B，需分片`
        );
      }
      wxObj.setStorageSync(key, value);
    },

    removeStorage(key) {
      try {
        wxObj.removeStorageSync(key);
      } catch (e) {
        /* 不存在时忽略 */
      }
    },

    /** 读文本文件；不存在返回 null */
    readFile(path) {
      try {
        return fs.readFileSync(path, 'utf8');
      } catch (e) {
        return null;
      }
    },

    /** 写文本文件（自动创建父目录） */
    writeFile(path, text) {
      const dir = path.slice(0, path.lastIndexOf('/'));
      if (dir) this.mkdir(dir);
      fs.writeFileSync(path, text, 'utf8');
    },

    /** 删除文件；不存在时静默 */
    unlink(path) {
      try {
        fs.unlinkSync(path);
      } catch (e) {
        /* 不存在时忽略 */
      }
    },

    /** 判断文件是否存在 */
    exists(path) {
      try {
        fs.accessSync(path);
        return true;
      } catch (e) {
        return false;
      }
    },

    /** 递归创建目录 */
    mkdir(dir) {
      try {
        fs.mkdirSync(dir, true);
      } catch (e) {
        // 目录已存在时部分基础库会抛错，忽略
      }
    },

    /** 列出目录下的文件名；不存在返回空数组 */
    readdir(dir) {
      try {
        return fs.readdirSync(dir) || [];
      } catch (e) {
        return [];
      }
    },

    /** 用户文件根目录 */
    userDataPath,
  };
}

/**
 * 创建一个内存适配器（单测用）
 * 语义与 createWxAdapter 保持一致，并模拟单 key 1MB 上限。
 */
function createMemoryAdapter() {
  const store = new Map();
  const files = new Map();

  return {
    getStorage(key) {
      return store.has(key) ? JSON.parse(JSON.stringify(store.get(key))) : undefined;
    },

    setStorage(key, value) {
      const json = JSON.stringify(value);
      if (json.length > STORAGE_KEY_MAX) {
        throw new Error(
          `[storage] key ${key} 体积 ${json.length} B 超过单 key 上限 ${STORAGE_KEY_MAX} B，需分片`
        );
      }
      store.set(key, JSON.parse(json));
    },

    removeStorage(key) {
      store.delete(key);
    },

    readFile(path) {
      return files.has(path) ? files.get(path) : null;
    },

    writeFile(path, text) {
      files.set(path, text);
    },

    unlink(path) {
      files.delete(path);
    },

    exists(path) {
      return files.has(path);
    },

    mkdir() {
      /* 内存实现无需目录 */
    },

    readdir(dir) {
      const prefix = dir.endsWith('/') ? dir : dir + '/';
      const names = new Set();
      for (const p of files.keys()) {
        if (p.startsWith(prefix)) {
          const rest = p.slice(prefix.length);
          const slash = rest.indexOf('/');
          names.add(slash === -1 ? rest : rest.slice(0, slash));
        }
      }
      return Array.from(names);
    },

    userDataPath: '/mem/usr',

    /** 测试辅助：统计当前 Storage 已用字节 */
    _storageBytes() {
      let total = 0;
      for (const [k, v] of store) total += k.length + JSON.stringify(v).length;
      return total;
    },
  };
}

/** 索引 key 构造 */
const keys = {
  /** 某年的 entry 索引：{ [date]: meta } */
  entriesOfYear: (openid, year) => `${KEY_PREFIX}:idx:entries:${openid}:${year}`,
  /** 有数据的年份列表 */
  years: (openid) => `${KEY_PREFIX}:idx:years:${openid}`,
  /** books 索引：{ [month]: book } */
  books: (openid) => `${KEY_PREFIX}:books:${openid}`,
  /** stickers 索引：{ [id]: meta } */
  stickers: (openid) => `${KEY_PREFIX}:idx:stickers:${openid}`,
  /** styles 索引（自定义风格） */
  styles: (openid) => `${KEY_PREFIX}:styles:${openid}`,
};

/** entry 正文文件路径 */
function entryPath(userDataPath, openid, date) {
  const safe = String(openid).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${userDataPath}/entries/${safe}_${date}.json`;
}

/** sticker 正文文件路径 */
function stickerPath(userDataPath, openid, id) {
  const safeOpenid = String(openid).replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeId = String(id).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${userDataPath}/stickers/${safeOpenid}_${safeId}.json`;
}

module.exports = {
  STORAGE_KEY_MAX,
  KEY_PREFIX,
  createWxAdapter,
  createMemoryAdapter,
  keys,
  entryPath,
  stickerPath,
};
