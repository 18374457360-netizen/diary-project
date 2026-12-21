/**
 * ISSUE-04 验收单测（纯 Node，无 wx 依赖）
 *
 * 运行：node miniprogram/core/repo/__tests__/repo.test.js
 *
 * 覆盖验收标准：
 *   ① 同一天重复写入只产生一条记录；并发写入触发乐观锁冲突并正确拒绝
 *   ② stats 与实际 elements 一致
 *   ③ 软删除后不进正常查询但可从回收站查出
 *   ④ 100 条记录 + 50 张图片元数据读写耗时（实测数字）
 */

const assert = require('assert');
const path = require('path');
const { createRepo, createMemoryAdapter } = require('../index.js');
const { createEntriesRepo, ERR, recomputeStats } = require('../entries.js');

let passed = 0;
let failed = 0;
const results = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    results.push(`  ✅ ${name}`);
  } catch (e) {
    failed++;
    results.push(`  ❌ ${name}\n     ${e.message}`);
  }
}

function newRepo() {
  return createRepo({ openid: 'test_user', adapter: createMemoryAdapter() });
}

/** 构造一个带内容的 entry */
function makeEntry(date, opts) {
  const o = opts || {};
  const blocks = o.blocks || [{ id: 'b1', type: 'p', text: '今天天气很好' }];
  const elements = o.elements || [];
  return {
    date,
    mood: { key: 'happy', label: '开心' },
    styleId: 'style_default',
    textFlow: { blocks },
    elements,
  };
}

console.log('\n=== ISSUE-04 数据层单测 ===\n');

/* ───────── 验收①：唯一键与乐观锁 ───────── */

test('同一天重复写入只产生一条记录（第二次是更新）', () => {
  const repo = newRepo();
  const r1 = repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  assert.strictEqual(r1.created, true, '第一次应是新建');

  const r2 = repo.entries.save('2026-12-21', makeEntry('2026-12-21', {
    blocks: [{ id: 'b1', type: 'p', text: '改过的内容' }],
  }));
  assert.strictEqual(r2.created, false, '第二次应是更新而非新建');

  const list = repo.entries.listByMonth('2026-12');
  assert.strictEqual(list.length, 1, '该月应只有 1 条记录');
  assert.strictEqual(repo.entries.get('2026-12-21').textFlow.blocks[0].text, '改过的内容');
});

test('同一天写入不会产生两个正文文件', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  const files = repo.adapter.readdir('/mem/usr/entries');
  assert.strictEqual(files.length, 1, `应只有 1 个正文文件，实际 ${files.length}`);
});

test('乐观锁：版本一致时写入成功并递增', () => {
  const repo = newRepo();
  const r1 = repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  const v0 = r1.entry.version;

  const r2 = repo.entries.save('2026-12-21', makeEntry('2026-12-21'), { expectedVersion: v0 });
  assert.strictEqual(r2.entry.version, v0 + 1, '版本应 +1');
});

test('乐观锁：并发写入（版本过期）被拒绝', () => {
  const repo = newRepo();
  const r1 = repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  const staleVersion = r1.entry.version;

  // 模拟另一端先写入成功
  repo.entries.save('2026-12-21', makeEntry('2026-12-21', {
    blocks: [{ id: 'b1', type: 'p', text: '另一端写的' }],
  }));

  // 本端仍拿旧版本号来写 → 必须被拒绝
  let threw = null;
  try {
    repo.entries.save('2026-12-21', makeEntry('2026-12-21', {
      blocks: [{ id: 'b1', type: 'p', text: '本端要覆盖的' }],
    }), { expectedVersion: staleVersion });
  } catch (e) {
    threw = e;
  }

  assert.ok(threw, '应抛出冲突错误');
  assert.strictEqual(threw.code, ERR.VERSION_CONFLICT, '错误码应为 VERSION_CONFLICT');
  assert.strictEqual(
    repo.entries.get('2026-12-21').textFlow.blocks[0].text,
    '另一端写的',
    '被拒绝的写入不应覆盖已有内容'
  );
});

test('乐观锁：不传 expectedVersion 时跳过校验（单端场景）', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  const r = repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  assert.ok(r.entry.version >= 1);
});

test('乐观锁：对不存在的日期传 expectedVersion=0 应冲突', () => {
  const repo = newRepo();
  let threw = null;
  try {
    repo.entries.save('2026-12-21', makeEntry('2026-12-21'), { expectedVersion: 0 });
  } catch (e) {
    threw = e;
  }
  assert.ok(threw && threw.code === ERR.VERSION_CONFLICT, '未创建的记录应视为版本 -1');
});

test('非法日期格式被拒绝', () => {
  const repo = newRepo();
  for (const bad of ['2026-13-01', '20261221', 'abc', '2026-1-1']) {
    let threw = null;
    try {
      repo.entries.save(bad, makeEntry(bad));
    } catch (e) {
      threw = e;
    }
    assert.ok(threw && threw.code === ERR.BAD_DATE, `${bad} 应被拒绝`);
  }
});

/* ───────── 验收②：stats 与 elements 一致 ───────── */

test('stats 与实际 elements 一致（混合元素类型）', () => {
  const repo = newRepo();
  const elements = [
    { id: 'e1', type: 'image' },
    { id: 'e2', type: 'image' },
    { id: 'e3', type: 'image' },
    { id: 'e4', type: 'video' },
    { id: 'e5', type: 'audio' },
    { id: 'e6', type: 'audio' },
    { id: 'e7', type: 'sticker' },
  ];
  const { entry } = repo.entries.save('2026-12-21', makeEntry('2026-12-21', {
    blocks: [
      { id: 'b1', type: 'p', text: '一二三四五' }, // 5
      { id: 'b2', type: 'p', text: '六七八' }, // 3
    ],
    elements,
  }));

  assert.strictEqual(entry.stats.imageCount, 3);
  assert.strictEqual(entry.stats.videoCount, 1);
  assert.strictEqual(entry.stats.audioCount, 2);
  assert.strictEqual(entry.stats.elementCount, 7);
  assert.strictEqual(entry.stats.textLength, 8, '文字长度应为 5+3=8');
  assert.strictEqual(entry.textFlow.totalLength, 8, 'textFlow.totalLength 应同步');
});

test('stats 忽略调用方传入的错误值（以实际内容为准）', () => {
  const repo = newRepo();
  const { entry } = repo.entries.save('2026-12-21', {
    date: '2026-12-21',
    textFlow: { blocks: [{ id: 'b1', type: 'p', text: 'abc' }] },
    elements: [{ id: 'e1', type: 'image' }],
    // 故意传错的 stats
    stats: { imageCount: 99, videoCount: 99, audioCount: 99, textLength: 9999, elementCount: 9999 },
  });

  assert.strictEqual(entry.stats.imageCount, 1, '应以实际 elements 为准');
  assert.strictEqual(entry.stats.textLength, 3);
});

test('stats 排除无效元素（无 type 的项）', () => {
  const repo = newRepo();
  const { entry } = repo.entries.save('2026-12-21', makeEntry('2026-12-21', {
    elements: [{ id: 'e1', type: 'image' }, null, { id: 'e2' }, 'garbage'],
  }));
  assert.strictEqual(entry.stats.elementCount, 1, '只有合法元素计入');
});

test('更新元素后 stats 同步重算', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-21', makeEntry('2026-12-21', {
    elements: [{ id: 'e1', type: 'image' }],
  }));
  const { entry } = repo.entries.save('2026-12-21', makeEntry('2026-12-21', {
    elements: [
      { id: 'e1', type: 'image' },
      { id: 'e2', type: 'image' },
      { id: 'e3', type: 'video' },
    ],
  }));
  assert.strictEqual(entry.stats.imageCount, 2);
  assert.strictEqual(entry.stats.videoCount, 1);
});

test('recomputeStats 纯函数不依赖仓储', () => {
  const e = {
    textFlow: { blocks: [{ text: 'ab' }, { text: 'cde' }] },
    elements: [{ type: 'image' }, { type: 'audio' }],
  };
  recomputeStats(e);
  assert.strictEqual(e.stats.textLength, 5);
  assert.strictEqual(e.stats.imageCount, 1);
  assert.strictEqual(e.stats.audioCount, 1);
});

/* ───────── 验收③：软删除与回收站 ───────── */

test('软删除后不进正常查询', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-21', makeEntry('2026-12-21'));

  assert.strictEqual(repo.entries.get('2026-12-21') !== null, true);
  assert.strictEqual(repo.entries.softDelete('2026-12-21'), true);

  assert.strictEqual(repo.entries.get('2026-12-21'), null, '正常查询应查不到');
  assert.strictEqual(repo.entries.exists('2026-12-21'), false);
  assert.strictEqual(repo.entries.listByMonth('2026-12').length, 0, '月度列表应不含已删除');
});

test('软删除后可从回收站查出', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  repo.entries.softDelete('2026-12-21');

  const deleted = repo.entries.listDeleted();
  assert.strictEqual(deleted.length, 1, '回收站应有 1 条');
  assert.strictEqual(deleted[0].date, '2026-12-21');
  assert.ok(deleted[0].deletedAt > 0, '应记录删除时间');

  const withDeleted = repo.entries.get('2026-12-21', { includeDeleted: true });
  assert.ok(withDeleted, 'includeDeleted 应能取到');
  assert.strictEqual(withDeleted.deleted, true);
  assert.strictEqual(withDeleted.textFlow.blocks[0].text, '今天天气很好', '正文应保留');
});

test('软删除后正文文件仍存在（可恢复）', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  repo.entries.softDelete('2026-12-21');
  assert.strictEqual(repo.adapter.readdir('/mem/usr/entries').length, 1, '正文文件不应被物理删除');
});

test('恢复后重新进入正常查询', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  repo.entries.softDelete('2026-12-21');

  assert.strictEqual(repo.entries.restore('2026-12-21'), true);
  assert.ok(repo.entries.get('2026-12-21'), '恢复后应能查到');
  assert.strictEqual(repo.entries.listDeleted().length, 0, '回收站应清空');
});

test('重复软删除返回 false', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  assert.strictEqual(repo.entries.softDelete('2026-12-21'), true);
  assert.strictEqual(repo.entries.softDelete('2026-12-21'), false);
});

test('软删除不存在的日期返回 false', () => {
  const repo = newRepo();
  assert.strictEqual(repo.entries.softDelete('2026-12-21'), false);
});

test('purge 物理删除后正文文件与索引都清除', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-21', makeEntry('2026-12-21'));
  repo.entries.softDelete('2026-12-21');
  assert.strictEqual(repo.entries.purge('2026-12-21'), true);

  assert.strictEqual(repo.entries.get('2026-12-21', { includeDeleted: true }), null);
  assert.strictEqual(repo.adapter.readdir('/mem/usr/entries').length, 0, '正文文件应被删除');
});

/* ───────── 唯一键：openid 隔离 ───────── */

test('不同 openid 的同一天记录互不干扰', () => {
  const a = createRepo({ openid: 'user_a', adapter: createMemoryAdapter() });
  const b = createRepo({ openid: 'user_b', adapter: createMemoryAdapter() });

  a.entries.save('2026-12-21', makeEntry('2026-12-21', {
    blocks: [{ id: 'b1', type: 'p', text: 'A 的日记' }],
  }));
  b.entries.save('2026-12-21', makeEntry('2026-12-21', {
    blocks: [{ id: 'b1', type: 'p', text: 'B 的日记' }],
  }));

  assert.strictEqual(a.entries.get('2026-12-21').textFlow.blocks[0].text, 'A 的日记');
  assert.strictEqual(b.entries.get('2026-12-21').textFlow.blocks[0].text, 'B 的日记');
});

test('openid 被强制写入，调用方无法篡改', () => {
  const repo = newRepo();
  const { entry } = repo.entries.save('2026-12-21', Object.assign(makeEntry('2026-12-21'), {
    openid: 'hacker',
    date: '1999-01-01',
  }));
  assert.strictEqual(entry.openid, 'test_user');
  assert.strictEqual(entry.date, '2026-12-21');
  assert.strictEqual(entry.month, '2026-12');
});

/* ───────── 按月聚合与书架 ───────── */

test('listMonths 降序且不含已删除月份', () => {
  const repo = newRepo();
  repo.entries.save('2026-10-05', makeEntry('2026-10-05'));
  repo.entries.save('2026-11-05', makeEntry('2026-11-05'));
  repo.entries.save('2026-12-05', makeEntry('2026-12-05'));
  repo.entries.softDelete('2026-11-05');

  const months = repo.entries.listMonths();
  assert.deepStrictEqual(months, ['2026-12', '2026-10'], '应降序且跳过全删除的月份');
});

test('aggregateMonth 聚合正确且空月份返回 null', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-01', makeEntry('2026-12-01', {
    blocks: [{ id: 'b1', type: 'p', text: '一二三' }],
    elements: [{ id: 'e1', type: 'image' }, { id: 'e2', type: 'image' }],
  }));
  repo.entries.save('2026-12-02', makeEntry('2026-12-02', {
    blocks: [{ id: 'b1', type: 'p', text: '四五' }],
    elements: [{ id: 'e3', type: 'video' }],
  }));

  const agg = repo.entries.aggregateMonth('2026-12');
  assert.strictEqual(agg.entryDays, 2);
  assert.strictEqual(agg.imageCount, 2);
  assert.strictEqual(agg.videoCount, 1);
  assert.strictEqual(agg.textLength, 5);

  assert.strictEqual(repo.entries.aggregateMonth('2026-09'), null, '空月份应返回 null');
});

test('跨年索引分片正确', () => {
  const repo = newRepo();
  repo.entries.save('2025-12-31', makeEntry('2025-12-31'));
  repo.entries.save('2026-01-01', makeEntry('2026-01-01'));

  assert.deepStrictEqual(repo.entries.listYears(), ['2025', '2026']);
  assert.strictEqual(repo.entries.listByMonth('2025-12').length, 1);
  assert.strictEqual(repo.entries.listByMonth('2026-01').length, 1);
});

test('listByMonth 按日期升序', () => {
  const repo = newRepo();
  repo.entries.save('2026-12-20', makeEntry('2026-12-20'));
  repo.entries.save('2026-12-05', makeEntry('2026-12-05'));
  repo.entries.save('2026-12-12', makeEntry('2026-12-12'));

  const dates = repo.entries.listByMonth('2026-12').map((m) => m.date);
  assert.deepStrictEqual(dates, ['2026-12-05', '2026-12-12', '2026-12-20']);
});

/* ───────── books ───────── */

test('books 无记录时返回默认封面且不落库', () => {
  const repo = newRepo();
  const book = repo.books.get('2026-12');
  assert.strictEqual(book.isDefault, true);
  assert.strictEqual(repo.books.exists('2026-12'), false);
});

test('books 保存自定义封面后可读回', () => {
  const repo = newRepo();
  repo.books.save('2026-12', { coverTitle: '十二月的碎片', coverOverrides: { bgColor: '#8B6F4E' } });

  const book = repo.books.get('2026-12');
  assert.strictEqual(book.isDefault, false);
  assert.strictEqual(book.coverTitle, '十二月的碎片');
  assert.strictEqual(book.coverOverrides.bgColor, '#8B6F4E');
});

test('books 非法月份被拒绝', () => {
  const repo = newRepo();
  assert.throws(() => repo.books.save('2026-13', {}), /月份非法/);
  assert.throws(() => repo.books.save('202612', {}), /月份非法/);
});

test('books reset 回落默认封面', () => {
  const repo = newRepo();
  repo.books.save('2026-12', { coverTitle: 'x' });
  assert.strictEqual(repo.books.reset('2026-12'), true);
  assert.strictEqual(repo.books.get('2026-12').isDefault, true);
});

/* ───────── styles ───────── */

test('styles 预设可取且不进 Storage', () => {
  const repo = newRepo();
  const s = repo.styles.get('style_default');
  assert.ok(s, '默认预设应存在');
  assert.strictEqual(s.openid, null);
});

test('styles 自定义风格可增删改查', () => {
  const repo = newRepo();
  repo.styles.create({ _id: 'style_my', name: '我的风格' });

  assert.strictEqual(repo.styles.get('style_my').name, '我的风格');
  repo.styles.update('style_my', { name: '改过' });
  assert.strictEqual(repo.styles.get('style_my').name, '改过');

  const all = repo.styles.list();
  assert.ok(all.some((x) => x._id === 'style_default'), '列表应含预设');
  assert.ok(all.some((x) => x._id === 'style_my'), '列表应含自定义');

  assert.strictEqual(repo.styles.remove('style_my'), true);
  assert.strictEqual(repo.styles.get('style_my'), null);
});

test('styles 不能修改系统预设', () => {
  const repo = newRepo();
  assert.throws(() => repo.styles.update('style_default', { name: 'x' }), /风格不存在或为系统预设/);
});

/* ───────── stickers ───────── */

test('stickers 创建后可取回且三份存储字段齐全', () => {
  const repo = newRepo();
  const s = repo.stickers.create({
    name: '小橘猫',
    bakedFileId: 'baked.png',
    rawFileId: 'raw.png',
    sourceFileId: 'orig.jpg',
    width: 512,
    height: 512,
    editParams: { feather: 2 },
  });

  const got = repo.stickers.get(s.id);
  assert.strictEqual(got.name, '小橘猫');
  assert.ok(got.bakedFileId && got.rawFileId && got.sourceFileId, '三份存储应齐全');
  assert.strictEqual(got.editParams.feather, 2);
  assert.strictEqual(repo.stickers.count(), 1);
});

test('stickers 软删除后不进列表但可从回收站查', () => {
  const repo = newRepo();
  const s = repo.stickers.create({ name: 'x' });
  repo.stickers.softDelete(s.id);

  assert.strictEqual(repo.stickers.list().length, 0);
  assert.strictEqual(repo.stickers.get(s.id), null);
  assert.strictEqual(repo.stickers.listDeleted().length, 1);
  assert.strictEqual(repo.stickers.count(), 0);
});

test('stickers touch 引用计数递增', () => {
  const repo = newRepo();
  const s = repo.stickers.create({ name: 'x' });
  repo.stickers.touch(s.id);
  repo.stickers.touch(s.id);
  const meta = repo.stickers.list().find((m) => m.id === s.id);
  assert.strictEqual(meta.usageCount, 2);
});

/* ───────── 存储容量约束 ───────── */

test('单 key 超 1MB 时 setStorage 抛错（防止静默截断）', () => {
  const adapter = createMemoryAdapter();
  const big = { data: 'x'.repeat(1024 * 1024 + 100) };
  assert.throws(() => adapter.setStorage('k', big), /超过单 key 上限/);
});

test('100 条记录 + 50 张图片元数据：Storage 占用远低于 10MB', () => {
  const repo = newRepo();
  const elements = [];
  for (let i = 0; i < 50; i++) {
    elements.push({
      id: `e${i}`,
      type: 'image',
      fileId: `orig_${i}.jpg`,
      thumbFileId: `thumb_${i}.webp`,
      naturalW: 3024,
      naturalH: 4032,
      x: 40, y: 120, w: 300, h: 300,
      rotate: 0, zIndex: i, opacity: 1, flipX: false,
      annotations: [{ id: `a${i}`, text: '好吃', x: 20, y: 30, fontSize: 24, color: '#FFFFFF' }],
    });
  }

  for (let d = 1; d <= 100; d++) {
    const date = `2026-${String(Math.ceil(d / 31)).padStart(2, '0')}-${String((d % 28) + 1).padStart(2, '0')}`;
    repo.entries.save(date, makeEntry(date, {
      blocks: [{ id: 'b1', type: 'p', text: '今天去了一个很美的地方，写了很多字。'.repeat(5) }],
      elements: d <= 50 ? elements : [],
    }));
  }

  const used = repo.adapter._storageBytes();
  const mb = used / 1024 / 1024;
  assert.ok(mb < 10, `Storage 占用 ${mb.toFixed(3)} MB 应低于 10MB 上限`);
  results.push(`     ↳ Storage 索引占用 ${(used / 1024).toFixed(1)} KB（上限 10 MB）`);
});

/* ───────── 验收④：性能实测 ───────── */

console.log('\n--- 性能实测（内存适配器，非真机数据）---');
{
  const repo = newRepo();
  const elements = [];
  for (let i = 0; i < 50; i++) {
    elements.push({
      id: `e${i}`, type: 'image',
      fileId: `orig_${i}.jpg`, thumbFileId: `thumb_${i}.webp`,
      naturalW: 3024, naturalH: 4032,
      x: 40, y: 120, w: 300, h: 300, rotate: 0, zIndex: i, opacity: 1, flipX: false,
    });
  }
  const dates = [];
  for (let d = 1; d <= 100; d++) {
    const date = `2026-${String(Math.ceil(d / 31)).padStart(2, '0')}-${String((d % 28) + 1).padStart(2, '0')}`;
    dates.push(date);
    repo.entries.save(date, makeEntry(date, {
      blocks: [{ id: 'b1', type: 'p', text: '今天去了一个很美的地方。'.repeat(20) }],
      elements: d <= 50 ? elements : [],
    }));
  }

  // 写 100 条
  const repo2 = newRepo();
  const t0 = process.hrtime.bigint();
  for (const date of dates) {
    repo2.entries.save(date, makeEntry(date, {
      blocks: [{ id: 'b1', type: 'p', text: '今天去了一个很美的地方。'.repeat(20) }],
      elements: date <= dates[49] ? elements : [],
    }));
  }
  const writeMs = Number(process.hrtime.bigint() - t0) / 1e6;

  // 读 100 条
  const t1 = process.hrtime.bigint();
  for (const date of dates) repo.entries.get(date);
  const readMs = Number(process.hrtime.bigint() - t1) / 1e6;

  // 按月聚合（不读正文）
  const t2 = process.hrtime.bigint();
  repo.entries.listMonths();
  repo.entries.aggregateMonth('2026-01');
  const aggMs = Number(process.hrtime.bigint() - t2) / 1e6;

  results.push(`     ↳ 写 100 条：${writeMs.toFixed(1)} ms（均 ${(writeMs / 100).toFixed(2)} ms/条）`);
  results.push(`     ↳ 读 100 条：${readMs.toFixed(1)} ms（均 ${(readMs / 100).toFixed(2)} ms/条）`);
  results.push(`     ↳ 月度聚合：${aggMs.toFixed(2)} ms`);

  test('100 条记录读写均在可接受范围（单条均值 < 20ms）', () => {
    assert.ok(writeMs / 100 < 20, `写均 ${(writeMs / 100).toFixed(2)} ms 应 < 20ms`);
    assert.ok(readMs / 100 < 20, `读均 ${(readMs / 100).toFixed(2)} ms 应 < 20ms`);
  });
}

/* ───────── 汇总 ───────── */

console.log(results.join('\n'));
console.log(`\n通过 ${passed} / ${passed + failed}`);
if (failed > 0) {
  console.log(`❌ 有 ${failed} 项失败`);
  process.exit(1);
}
console.log('✅ 全部通过');
