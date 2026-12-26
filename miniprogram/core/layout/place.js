/**
 * 元素落页与页内边界收敛
 *
 * 职责：
 *   safeAreaOf(pageSpec)                → 页内安全区（四周留白以内）
 *   clampElement(element, pageSpec)     → 单个元素的边界收敛
 *   placeElements(elements, pageSpec)   → 媒体页序列
 *
 * 硬规则（PRD 1.2 规则 3 / 规则 8、6.6）：
 *   - 图片/视频/语音/贴纸/装饰 一律禁止跨页，仅完整展示于单页内
 *   - 元素必须完整落在一面内，不跨两面、不压中缝、不骑缝
 *   - 单页元素上限 30，超出溢出到下一页并告警
 *   - 越界元素自动缩放（图片类）或裁切（贴纸类）吸附到页内
 *
 * 策略选择（ISSUE-16 备注：图片建议缩放，贴纸允许裁切）：
 *   - image / video / audio / textbox / frame / divider / dateStamp → scale（等比缩放）
 *   - sticker / systemSticker（未旋转）                              → crop（裁切 + 同步 crop 归一化框）
 *   - sticker / systemSticker（已旋转）                              → scale（旋转盒无法干净裁切）
 *
 * 纯函数：不修改入参，不依赖 wx.*。
 */

const {
  ELEMENT_PER_PAGE_MAX,
  ELEMENT_MIN_SIZE,
  WARN,
  EPS,
  resolvePageSpec,
} = require('./constants.js');

/** 使用裁切策略的元素类型 */
const CROP_TYPES = new Set(['sticker', 'systemSticker']);

/**
 * 页内安全区（元素可落位的范围，四周留白以内）
 * @param {object|string} pageSpec
 * @returns {{left:number, top:number, right:number, bottom:number, width:number, height:number}}
 */
function safeAreaOf(pageSpec) {
  const spec = resolvePageSpec(pageSpec);
  const left = spec.marginX;
  const top = spec.marginY;
  const right = spec.width - spec.marginX;
  const bottom = spec.height - spec.marginY;
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/** 数值规范化：非有限数回落 fallback */
function num(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/**
 * 旋转矩形的轴对齐包围盒（AABB）尺寸
 * 旋转中心为矩形中心
 */
function aabbSize(w, h, rotateDeg) {
  const rad = (num(rotateDeg, 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return { w: w * c + h * s, h: w * s + h * c };
}

/** 规范化 crop 框 */
function normCrop(crop) {
  const c = crop && typeof crop === 'object' ? crop : {};
  return {
    x: Math.min(1, Math.max(0, num(c.x, 0))),
    y: Math.min(1, Math.max(0, num(c.y, 0))),
    w: Math.min(1, Math.max(0, num(c.w, 1))),
    h: Math.min(1, Math.max(0, num(c.h, 1))),
  };
}

/**
 * 缩放 + 平移收敛
 *
 * 1. 尺寸非法（≤0 / NaN）→ 回落最小边长
 * 2. 页内小元素抬到最小边长
 * 3. AABB 超过安全区 → 等比缩放（比例优先）
 * 4. AABB 越界 → 平移回安全区
 *
 * 优先级：完整落在页内 > 等比 > 最小边长。
 * 步骤 3 之后不再把小于 40rpx 的边抬回 40 —— 抬回必然越界，
 * 而「元素必须完整落在一面内」是 PRD 规则 8 的硬要求。
 * 最小边长主要用于约束页内的小元素与非法尺寸兜底。
 */
function clampByScale(el, spec, safe) {
  const rawW = num(el.w, ELEMENT_MIN_SIZE);
  const rawH = num(el.h, ELEMENT_MIN_SIZE);
  let w = Math.max(ELEMENT_MIN_SIZE, rawW);
  let h = Math.max(ELEMENT_MIN_SIZE, rawH);
  const rotate = num(el.rotate, 0);

  let adjusted = w !== rawW || h !== rawH;

  // AABB 超过安全区 → 等比缩放
  let box = aabbSize(w, h, rotate);
  const k = Math.min(1, safe.width / box.w, safe.height / box.h);
  if (k < 1 - EPS) {
    w *= k;
    h *= k;
    box = aabbSize(w, h, rotate);
    adjusted = true;
  }

  // 平移：把 AABB 移回安全区
  const halfW = box.w / 2;
  const halfH = box.h / 2;
  let cx = num(el.x, safe.left) + num(el.w, ELEMENT_MIN_SIZE) / 2;
  let cy = num(el.y, safe.top) + num(el.h, ELEMENT_MIN_SIZE) / 2;

  const minCx = safe.left + halfW;
  const maxCx = safe.right - halfW;
  const minCy = safe.top + halfH;
  const maxCy = safe.bottom - halfH;

  const clampTo = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));

  const ncx = clampTo(cx, minCx, maxCx);
  const ncy = clampTo(cy, minCy, maxCy);
  if (Math.abs(ncx - cx) > EPS || Math.abs(ncy - cy) > EPS) adjusted = true;

  return {
    x: ncx - w / 2,
    y: ncy - h / 2,
    w,
    h,
    rotate,
    adjusted,
    strategy: adjusted ? 'scale' : 'none',
  };
}

/**
 * 裁切收敛（仅未旋转的贴纸）
 *
 * 元素盒与安全区求交，交集作为新盒；
 * crop 归一化框按比例同步收缩，保证「裁切后仍是完整矩形边界、不露残缺」。
 */
function clampByCrop(el, spec, safe) {
  const w0 = Math.max(ELEMENT_MIN_SIZE, num(el.w, ELEMENT_MIN_SIZE));
  const h0 = Math.max(ELEMENT_MIN_SIZE, num(el.h, ELEMENT_MIN_SIZE));
  const x0 = num(el.x, safe.left);
  const y0 = num(el.y, safe.top);
  const crop0 = normCrop(el.crop);

  const ix0 = Math.max(x0, safe.left);
  const iy0 = Math.max(y0, safe.top);
  const ix1 = Math.min(x0 + w0, safe.right);
  const iy1 = Math.min(y0 + h0, safe.bottom);

  const iw = ix1 - ix0;
  const ih = iy1 - iy0;

  // 完全落在安全区外：裁切无意义，退化为缩放
  if (iw <= 0 || ih <= 0) {
    const r = clampByScale(el, spec, safe);
    return Object.assign(r, { strategy: 'scale' });
  }

  const inside = iw >= w0 - EPS && ih >= h0 - EPS && x0 === ix0 && y0 === iy0;

  // 可见比例
  const fx0 = (ix0 - x0) / w0;
  const fy0 = (iy0 - y0) / h0;
  const fx1 = (ix1 - x0) / w0;
  const fy1 = (iy1 - y0) / h0;

  const crop = {
    x: crop0.x + crop0.w * fx0,
    y: crop0.y + crop0.h * fy0,
    w: crop0.w * (fx1 - fx0),
    h: crop0.h * (fy1 - fy0),
  };

  // 数值收尾，避免浮点毛刺越出 [0,1]
  crop.x = Math.min(1, Math.max(0, crop.x));
  crop.y = Math.min(1, Math.max(0, crop.y));
  crop.w = Math.min(1 - crop.x, Math.max(0, crop.w));
  crop.h = Math.min(1 - crop.y, Math.max(0, crop.h));

  return {
    x: ix0,
    y: iy0,
    w: iw,
    h: ih,
    rotate: 0,
    crop,
    adjusted: !inside,
    strategy: inside ? 'none' : 'crop',
  };
}

/**
 * 单个元素的边界收敛
 *
 * @param {object} element
 * @param {object|string} pageSpec
 * @returns {{box:object, strategy:'none'|'scale'|'crop'}}
 */
function clampElement(element, pageSpec) {
  const spec = resolvePageSpec(pageSpec);
  const safe = safeAreaOf(spec);
  const el = element && typeof element === 'object' ? element : {};

  const rotate = num(el.rotate, 0);
  const useCrop = CROP_TYPES.has(el.type) && Math.abs(rotate) < EPS;

  const r = useCrop ? clampByCrop(el, spec, safe) : clampByScale(el, spec, safe);

  const box = {
    id: el.id != null ? el.id : null,
    type: el.type || 'image',
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    rotate: r.rotate,
    zIndex: num(el.zIndex, 0),
    opacity: num(el.opacity, 1),
    flipX: el.flipX === true,
    adjusted: r.adjusted,
    strategy: r.strategy,
  };

  if (r.crop) box.crop = r.crop;
  else if (el.crop && typeof el.crop === 'object') box.crop = normCrop(el.crop);

  return { box, strategy: r.strategy };
}

/**
 * 元素落页
 *
 * 规则：
 *   - pageHint 为非负整数 → 落到指定媒体页序号
 *   - pageHint 为 null / 非法 → 自动装箱：按顺序填入已有页的剩余容量，不够再开新页
 *   - 单页超过 ELEMENT_PER_PAGE_MAX → 溢出到下一页并告警
 *   - 不生成空页（没有元素的页不出现在结果里，但 pageHint 指定的中间页会保留序号）
 *
 * @param {Array} elements
 * @param {object|string} pageSpec
 * @returns {{pages:Array<{index:number, elementIds:Array<string>, boxes:Array<object>}>, warnings:Array}}
 */
function placeElements(elements, pageSpec) {
  const spec = resolvePageSpec(pageSpec);
  const list = Array.isArray(elements) ? elements : [];
  const warnings = [];

  /** 页表：index → { elementIds, boxes } */
  const pageMap = new Map();
  const getPage = (i) => {
    if (!pageMap.has(i)) pageMap.set(i, { index: i, elementIds: [], boxes: [] });
    return pageMap.get(i);
  };

  // 第一轮：处理带 pageHint 的元素
  const autoQueue = [];
  let maxHint = -1;

  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    if (!el || typeof el !== 'object') continue;

    const hint = el.pageHint;
    const hinted = typeof hint === 'number' && Number.isInteger(hint) && hint >= 0;
    if (!hinted) {
      autoQueue.push(i);
      continue;
    }

    // 指定页已满 → 向后找第一个未满页
    let target = hint;
    while (getPage(target).elementIds.length >= ELEMENT_PER_PAGE_MAX) {
      warnings.push({
        code: WARN.ELEMENT_PAGE_OVERFLOW,
        elementId: el.id != null ? el.id : `e${i}`,
        from: hint,
        to: target + 1,
      });
      target++;
    }

    const page = getPage(target);
    const id = el.id != null ? String(el.id) : `e${i}`;
    page.elementIds.push(id);
    page.boxes.push(clampElement(el, spec).box);
    if (target > maxHint) maxHint = target;
  }

  // 第二轮：自动元素按顺序填入已有页的剩余容量，不够再开新页
  let cursor = 0;
  for (const i of autoQueue) {
    const el = list[i];
    let overflowed = false;
    while (getPage(cursor).elementIds.length >= ELEMENT_PER_PAGE_MAX) {
      cursor++;
      overflowed = true;
    }
    if (overflowed) {
      warnings.push({
        code: WARN.ELEMENT_PAGE_OVERFLOW,
        elementId: el.id != null ? String(el.id) : `e${i}`,
        from: cursor - 1,
        to: cursor,
      });
    }
    const page = getPage(cursor);
    const id = el.id != null ? String(el.id) : `e${i}`;
    page.elementIds.push(id);
    page.boxes.push(clampElement(el, spec).box);
  }

  // pageHint 指定的页序号必须连续存在：用户显式要求第 N 页时，
  // 中间页即使没有元素也要占位，否则 pageHint 语义会在重排后漂移。
  if (maxHint >= 0) {
    for (let i = 0; i <= maxHint; i++) getPage(i);
  }

  // 输出：按页序号升序
  const indices = Array.from(pageMap.keys()).sort((a, b) => a - b);
  const pages = indices.map((i) => pageMap.get(i));

  // 调整告警
  for (const p of pages) {
    for (const b of p.boxes) {
      if (b.adjusted) {
        warnings.push({
          code: WARN.ELEMENT_ADJUSTED,
          elementId: b.id,
          pageIndex: p.index,
          strategy: b.strategy,
        });
      }
    }
  }

  return { pages, warnings };
}

module.exports = {
  safeAreaOf,
  clampElement,
  placeElements,
  aabbSize,
  CROP_TYPES,
};
