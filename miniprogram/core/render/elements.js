/**
 * 元素层（图片 / 视频 / 语音 / 贴纸 / 文本框）
 *
 * 来源：
 *   - ISSUE-06：element-image / element-video / element-audio /
 *     element-sticker / element-textbox 五个组件的路由与视图数据
 *   - 第六章数据结构：elements[].type = image | video | audio | sticker |
 *     systemSticker | frame | textbox | divider | dateStamp
 *   - 布局引擎 place.js：box 已收敛到安全区内，渲染层不得二次改写几何
 *
 * 纯函数：不依赖 wx.*，Node 中可直接单测。
 */

/** type → 组件名。未列出的类型本轮走占位（component 为 null） */const ELEMENT_COMPONENTS = {
  image: 'element-image',
  video: 'element-video',
  audio: 'element-audio',
  sticker: 'element-sticker',
  systemSticker: 'element-sticker',
  textbox: 'element-textbox',
};

/** 本轮已支持的类型 */
const SUPPORTED_TYPES = Object.keys(ELEMENT_COMPONENTS);

/** 波形条数（语音卡片） */
const WAVEFORM_BAR_COUNT = 24;

/** 空波形时的最小可见条高 */
const WAVEFORM_MIN_BAR = 0.08;

/** payload 白名单：只有这些字段会进入视图，脏字段不外泄 */
const PAYLOAD_STRING_FIELDS = [
  'fileId',
  'thumbFileId',
  'coverFileId',
  'stickerId',
  'text',
  'bubbleStyle',
];
const PAYLOAD_NUMBER_FIELDS = ['naturalW', 'naturalH', 'duration', 'size', 'feather'];

/** 数值钳制；非数字回 fallback */
function num(v, fallback) {
  return typeof v === 'number' && isFinite(v) ? v : fallback;
}

function clamp(v, min, max) {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

/**
 * 类型 → 组件路由
 * @param {string} type
 * @returns {{component: string|null, supported: boolean, reason: string|null}}
 */
function resolveElementComponent(type) {
  const component = typeof type === 'string' ? ELEMENT_COMPONENTS[type] : undefined;
  if (component) return { component, supported: true, reason: null };
  return {
    component: null,
    supported: false,
    reason: `类型 "${String(type)}" 不在本轮渲染范围（已支持：${SUPPORTED_TYPES.join(' / ')}）`,
  };
}

/**
 * 语音/视频时长 → m:ss
 * @param {number} seconds
 * @returns {string}
 */
function formatDuration(seconds) {
  const s = num(seconds, 0);
  const total = s > 0 ? Math.floor(s) : 0;
  const m = Math.floor(total / 60);
  const rest = total % 60;
  return `${m}:${rest < 10 ? '0' : ''}${rest}`;
}

/**
 * 波形归一化：钳制到 [0,1]，非法项归 0
 * @param {Array} list
 * @returns {number[]}
 */
function normalizeWaveform(list) {
  if (!Array.isArray(list)) return [];
  return list.map((v) => clamp(num(v, 0), 0, 1));
}

/**
 * 波形重采样为固定条数
 * @param {Array} list 原始波形
 * @param {number} [count] 条数
 * @returns {number[]} 长度恒为 count，每项 ∈ [0,1]，空波形给最小可见高度
 */
function waveformBars(list, count) {
  const n = typeof count === 'number' && count > 0 ? Math.floor(count) : WAVEFORM_BAR_COUNT;
  const src = normalizeWaveform(list);
  if (src.length === 0) return new Array(n).fill(WAVEFORM_MIN_BAR);

  const out = [];
  for (let i = 0; i < n; i++) {
    const pos = (i + 0.5) / n * src.length;
    const idx = Math.min(src.length - 1, Math.floor(pos));
    const v = clamp(src[idx], 0, 1);
    out.push(v < WAVEFORM_MIN_BAR ? WAVEFORM_MIN_BAR : v);
  }
  return out;
}

/**
 * 元素几何 → 内联 CSS 串
 *
 * 位置与尺寸原样使用布局引擎收敛后的 box（单位 rpx，相对页左上角）。
 *
 * @param {object} geometry { x, y, w, h, rotate, opacity, flipX, zIndex }
 * @returns {string}
 */
function elementStyle(geometry) {
  const g = geometry && typeof geometry === 'object' ? geometry : {};
  const x = num(g.x, 0);
  const y = num(g.y, 0);
  const w = num(g.w, 0);
  const h = num(g.h, 0);
  const rotate = num(g.rotate, 0);
  const opacity = clamp(num(g.opacity, 1), 0, 1);
  const zIndex = num(g.zIndex, 0);

  let css =
    `left:${x}rpx;top:${y}rpx;width:${w}rpx;height:${h}rpx;` +
    `opacity:${opacity};z-index:${zIndex};`;

  const transforms = [];
  if (rotate !== 0) transforms.push(`rotate(${rotate}deg)`);
  if (g.flipX === true) transforms.push('scaleX(-1)');
  if (transforms.length > 0) css += `transform:${transforms.join(' ')};`;

  return css;
}

/** 清洗 payload：白名单 + 类型校正 */
function sanitizePayload(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const out = {};

  for (const k of PAYLOAD_STRING_FIELDS) {
    out[k] = typeof p[k] === 'string' && p[k].length > 0 ? p[k] : null;
  }
  for (const k of PAYLOAD_NUMBER_FIELDS) {
    out[k] = typeof p[k] === 'number' && isFinite(p[k]) ? p[k] : null;
  }

  out.durationText = formatDuration(p.duration);
  out.waveform = normalizeWaveform(p.waveform);
  out.waveformBars = waveformBars(p.waveform, WAVEFORM_BAR_COUNT);
  out.annotations = Array.isArray(p.annotations)
    ? p.annotations.filter((a) => a && typeof a === 'object').map((a) => ({
        id: a.id != null ? String(a.id) : null,
        text: typeof a.text === 'string' ? a.text : '',
        x: num(a.x, 0),
        y: num(a.y, 0),
        fontSize: num(a.fontSize, 24),
        color: typeof a.color === 'string' ? a.color : '#3A3734',
        opacity: clamp(num(a.opacity, 1), 0, 1),
        rotate: num(a.rotate, 0),
      }))
    : [];

  // 贴纸样式（描边 / 阴影）本轮仅透传，供后续 Issue 使用
  out.stroke = p.stroke && typeof p.stroke === 'object'
    ? {
        type: typeof p.stroke.type === 'string' ? p.stroke.type : null,
        width: num(p.stroke.width, 0),
        color: typeof p.stroke.color === 'string' ? p.stroke.color : null,
      }
    : null;
  out.shadow = p.shadow && typeof p.shadow === 'object'
    ? {
        on: p.shadow.on === true,
        blur: num(p.shadow.blur, 0),
        offsetX: num(p.shadow.offsetX, 0),
        offsetY: num(p.shadow.offsetY, 0),
        opacity: clamp(num(p.shadow.opacity, 0), 0, 1),
      }
    : null;

  return out;
}

/**
 * 单个元素视图
 *
 * @param {object} box 布局引擎产出的 box（几何已收敛）
 * @param {object} [payload] entry.elements 里的原始元素（提供 fileId / text 等内容）
 * @returns {object} 元素视图
 */
function buildElementView(box, payload) {
  const b = box && typeof box === 'object' ? box : {};
  const route = resolveElementComponent(b.type);

  const geometry = {
    x: num(b.x, 0),
    y: num(b.y, 0),
    w: num(b.w, 0),
    h: num(b.h, 0),
    rotate: num(b.rotate, 0),
    opacity: clamp(num(b.opacity, 1), 0, 1),
    flipX: b.flipX === true,
    zIndex: num(b.zIndex, 0),
  };

  const id =
    b.id != null && String(b.id).length > 0
      ? String(b.id)
      : payload && payload.id != null && String(payload.id).length > 0
      ? String(payload.id)
      : 'el_anon';

  return {
    id,
    type: typeof b.type === 'string' ? b.type : 'image',
    component: route.component,
    supported: route.supported,
    placeholder: !route.supported,
    unsupportedReason: route.reason,
    geometry,
    style: elementStyle(geometry),
    crop: b.crop && typeof b.crop === 'object'
      ? { x: num(b.crop.x, 0), y: num(b.crop.y, 0), w: num(b.crop.w, 1), h: num(b.crop.h, 1) }
      : null,
    adjusted: b.adjusted === true,
    strategy: typeof b.strategy === 'string' ? b.strategy : 'none',
    payload: sanitizePayload(payload),
  };
}

/**
 * 按 zIndex 稳定升序排序（不修改入参）
 * @param {Array} list
 * @returns {Array}
 */
function sortByZIndex(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item, i) => ({ item, i }))
    .sort((a, b) => {
      const za = num(a.item && a.item.zIndex, 0);
      const zb = num(b.item && b.item.zIndex, 0);
      if (za !== zb) return za - zb;
      return a.i - b.i; // 同层保持原顺序
    })
    .map((x) => x.item);
}

/**
 * 批量构建元素视图
 *
 * @param {Array} boxes 布局引擎某页的 boxes
 * @param {Array} [elements] entry.elements（按 id 提供内容）
 * @returns {Array} 按 zIndex 升序的元素视图
 */
function buildElementViews(boxes, elements) {
  if (!Array.isArray(boxes)) return [];
  const list = Array.isArray(elements) ? elements : [];

  const byId = new Map();
  for (const el of list) {
    if (el && typeof el === 'object' && el.id != null) byId.set(String(el.id), el);
  }

  return sortByZIndex(boxes).map((b) =>
    buildElementView(b, b && b.id != null ? byId.get(String(b.id)) : undefined)
  );
}

module.exports = {
  ELEMENT_COMPONENTS,
  SUPPORTED_TYPES,
  WAVEFORM_BAR_COUNT,
  resolveElementComponent,
  buildElementView,
  buildElementViews,
  sortByZIndex,
  elementStyle,
  formatDuration,
  normalizeWaveform,
  waveformBars,
  sanitizePayload,
};
