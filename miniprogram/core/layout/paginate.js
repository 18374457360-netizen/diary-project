/**
 * 文字流断行与填页
 *
 * 职责：
 *   breakParagraph(text, style, textWidth) → 行数组（段内断行）
 *   paginate(blocks, defaultStyle, pageSpec) → 文字页数组
 *
 * 硬规则（PRD 1.2 / 6.6）：
 *   - 行是原子单位：一行不会被拆到两页；段落可以跨页
 *   - 文字不足一页保留留白，不强行填充
 *   - 标点避头尾（推字下行，不做悬挂标点，避免压进 32rpx 留白）
 *   - 段落末行不落单字（硬换行造成的末行单字除外——那是用户显式意图）
 *   - 不生成全空白页
 *
 * 纯函数：不修改入参，不依赖 wx.*，同一输入输出完全一致。
 *
 * 区间约定：
 *   offsetStart / offsetEnd  —— 段内 UTF-16 偏移，可直接 text.slice()
 *   globalStart / globalEnd  —— 全文流偏移（各 block 文本长度累加）
 *   硬换行符 '\n' 计入所在行的区间（保证区间首尾相接），但不计入渲染文本
 */

const {
  NO_LINE_START,
  NO_LINE_END,
  EPS,
  WARN,
  DEFAULT_PARAGRAPH_SPACING,
  resolvePageSpec,
} = require('./constants.js');
const { charWidthEm, tokenize, resolveStyle, lineHeightOf } = require('./measure.js');

/**
 * 按硬换行符切分 token 序列
 * @param {Array} tokens
 * @returns {Array<{tokens:Array, breakToken:object|null}>}
 */
function splitHardSegments(tokens) {
  const segs = [];
  let cur = [];
  for (const t of tokens) {
    if (t.ch === '\n') {
      segs.push({ tokens: cur, breakToken: t });
      cur = [];
    } else {
      cur.push(t);
    }
  }
  segs.push({ tokens: cur, breakToken: null });
  return segs;
}

/**
 * 段内贪心断行 + 避头尾（推字下行）
 *
 * @param {Array} toks 段内 token（不含 '\n'）
 * @param {object} style 已 resolve 的样式
 * @param {number} textWidth 文本区宽度
 * @returns {Array<{a:number, b:number, unresolved:boolean}>} token 索引区间 [a, b)
 */
function wrapTokens(toks, style, textWidth) {
  const fontSize = style.fontSize;
  const ls = style.letterSpacing || 0;
  const n = toks.length;
  const out = [];

  let a = 0;
  while (a < n) {
    // 贪心：尽量多放，至少放 1 个（单字符超宽时也放，避免死循环）
    let b = a;
    let w = 0;
    while (b < n) {
      const cw = charWidthEm(toks[b].ch) * fontSize;
      const nextW = b === a ? cw : w + ls + cw;
      if (b > a && nextW > textWidth + EPS) break;
      w = nextW;
      b++;
    }

    // 避头尾：下一行首不能是禁首标点，本行尾不能是禁尾标点
    // 违规时把本行末尾的 token 推到下一行，直到满足或只剩 1 个 token
    let unresolved = false;
    let guard = 0;
    while (guard++ <= n) {
      const nextIsNoStart = b < n && NO_LINE_START.has(toks[b].ch);
      const lastIsNoEnd = NO_LINE_END.has(toks[b - 1].ch);
      if (!nextIsNoStart && !lastIsNoEnd) break;
      if (b - a <= 1) {
        // 只剩 1 个 token，无法再推：接受违规并标记
        unresolved = true;
        break;
      }
      b--;
    }

    out.push({ a, b, unresolved });
    a = b;
  }

  return out;
}

/**
 * 计算一段 token 区间的渲染宽度
 */
function widthOf(toks, a, b, style) {
  if (b <= a) return 0;
  const fontSize = style.fontSize;
  const ls = style.letterSpacing || 0;
  let sum = 0;
  for (let i = a; i < b; i++) sum += charWidthEm(toks[i].ch) * fontSize;
  return sum + ls * (b - a - 1);
}

/**
 * 段落断行
 *
 * @param {string} text 段落文本（可含 '\n' 硬换行）
 * @param {object} style 已 resolve 的样式
 * @param {number} textWidth 文本区宽度
 * @returns {Array<{offsetStart:number, offsetEnd:number, text:string, width:number,
 *                  hardBreak:boolean, kinsokuUnresolved:boolean, orphanUnresolved:boolean}>}
 */
function breakParagraph(text, style, textWidth) {
  const src = typeof text === 'string' ? text : '';
  const tokens = tokenize(src);
  const segments = splitHardSegments(tokens);

  // 内部结构：保留 token 索引，便于后续借字调整
  const rows = [];

  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si];
    const toks = seg.tokens;

    if (toks.length === 0) {
      // 空段：由硬换行产生，或全文为空
      const br = seg.breakToken;
      rows.push({
        segIndex: si,
        a: 0,
        b: 0,
        toks,
        offsetStart: br ? br.start : src.length,
        offsetEnd: br ? br.end : src.length,
        hardBreak: !!br,
        unresolved: false,
      });
      continue;
    }

    const wrapped = wrapTokens(toks, style, textWidth);
    for (let k = 0; k < wrapped.length; k++) {
      const { a, b, unresolved } = wrapped[k];
      const isLast = k === wrapped.length - 1;
      const br = seg.breakToken;
      rows.push({
        segIndex: si,
        a,
        b,
        toks,
        offsetStart: toks[a].start,
        // 段末行把硬换行符并入区间，保证与下一段首尾相接
        offsetEnd: isLast && br ? br.end : toks[b - 1].end,
        hardBreak: isLast && !!br,
        unresolved,
      });
    }
  }

  /* ── 段落末行不落单字：从上一行借 1 个 token ── */
  let orphanUnresolved = false;
  if (rows.length >= 2) {
    const last = rows[rows.length - 1];
    const prev = rows[rows.length - 2];
    const lastCount = last.b - last.a;

    // 仅处理软断行产生的末行；硬换行后的行是用户显式意图，不动
    if (lastCount === 1 && !prev.hardBreak && prev.b - prev.a >= 2) {
      const borrowed = prev.toks[prev.b - 1];
      // 借来的 token 若会变成禁首标点，则放弃（避头尾优先于不落单字）
      if (NO_LINE_START.has(borrowed.ch)) {
        orphanUnresolved = true;
      } else {
        prev.b -= 1;
        prev.offsetEnd = prev.toks[prev.b - 1].end;
        last.a -= 1;
        last.offsetStart = borrowed.start;
      }
    }
  }

  /* ── 输出 ── */
  return rows.map((r) => {
    const textOut = r.b > r.a ? src.slice(r.toks[r.a].start, r.toks[r.b - 1].end) : '';
    return {
      offsetStart: r.offsetStart,
      offsetEnd: r.offsetEnd,
      text: textOut,
      width: widthOf(r.toks, r.a, r.b, style),
      hardBreak: r.hardBreak,
      kinsokuUnresolved: r.unresolved,
      orphanUnresolved: r === rows[rows.length - 1] ? orphanUnresolved : false,
    };
  });
}

/**
 * 按对齐方式计算行内 x 坐标（相对页左上角）
 */
function alignX(align, lineWidth, spec) {
  if (align === 'center') return spec.marginX + (spec.textWidth - lineWidth) / 2;
  if (align === 'right') return spec.marginX + spec.textWidth - lineWidth;
  return spec.marginX;
}

/** 页内是否全空白（无任何可见字符） */
function isBlankPage(page) {
  return page.lines.every((l) => l.text.trim() === '');
}

/**
 * 文字流分页
 *
 * @param {Array} blocks 段落数组 [{id, type, text, ...样式覆盖}]
 * @param {object} defaultStyle 文字流默认样式
 * @param {object|string} pageSpec 书页规格（'TN' / 'A5' / 覆盖对象）
 * @returns {{pages:Array, totalLength:number, coveredLength:number,
 *            lineCount:number, warnings:Array}}
 */
function paginate(blocks, defaultStyle, pageSpec) {
  const spec = resolvePageSpec(pageSpec);
  const list = Array.isArray(blocks) ? blocks : [];

  const pages = [];
  const warnings = [];
  let current = null;
  let globalOffset = 0;
  let totalLength = 0;
  let lineCount = 0;
  let prevBlockHadLines = false;

  const openPage = () => {
    const page = {
      index: pages.length,
      lines: [],
      usedHeight: 0,
      textRange: null,
      globalStart: null,
      globalEnd: null,
    };
    pages.push(page);
    current = page;
    return page;
  };

  for (let bi = 0; bi < list.length; bi++) {
    const block = list[bi];
    if (!block || typeof block !== 'object') continue;

    const text = typeof block.text === 'string' ? block.text : '';
    const style = resolveStyle(defaultStyle, block);
    const lines = breakParagraph(text, style, spec.textWidth);
    const lh = lineHeightOf(style);

    for (const ln of lines) {
      const needSpacing =
        DEFAULT_PARAGRAPH_SPACING > 0 && prevBlockHadLines && current && current.lines.length > 0;
      const extra = needSpacing ? DEFAULT_PARAGRAPH_SPACING : 0;

      // 高度预算：放不下就开新页；空页无条件放（避免超高行死循环）
      const fits = current && (current.lines.length === 0 || current.usedHeight + extra + lh <= spec.textHeight + EPS);
      if (!fits) openPage();
      else if (extra > 0) current.usedHeight += extra;

      const line = {
        blockIndex: bi,
        blockId: block.id != null ? block.id : `b${bi}`,
        offsetStart: ln.offsetStart,
        offsetEnd: ln.offsetEnd,
        globalStart: globalOffset + ln.offsetStart,
        globalEnd: globalOffset + ln.offsetEnd,
        text: ln.text,
        width: ln.width,
        x: alignX(style.align, ln.width, spec),
        y: current.usedHeight + spec.marginY,
        height: lh,
        hardBreak: ln.hardBreak,
        style,
      };

      current.lines.push(line);
      current.usedHeight += lh;
      lineCount++;

      if (ln.kinsokuUnresolved) {
        warnings.push({ code: WARN.KINSOKU_UNRESOLVED, blockIndex: bi, offset: ln.offsetStart });
      }
      if (ln.orphanUnresolved) {
        warnings.push({ code: WARN.ORPHAN_UNRESOLVED, blockIndex: bi, offset: ln.offsetStart });
      }
    }

    if (lines.length > 0) prevBlockHadLines = true;
    globalOffset += text.length;
    totalLength += text.length;
  }

  /* ── 丢弃尾部全空白页（不生成空白页） ── */
  while (pages.length > 0 && isBlankPage(pages[pages.length - 1])) {
    pages.pop();
  }

  /* ── 收尾：重排页序号、汇总 textRange 与全局区间 ── */
  let coveredLength = 0;
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    p.index = i;
    const first = p.lines[0];
    const last = p.lines[p.lines.length - 1];
    p.textRange = {
      blockStart: first.blockIndex,
      offsetStart: first.offsetStart,
      blockEnd: last.blockIndex,
      offsetEnd: last.offsetEnd,
    };
    p.globalStart = first.globalStart;
    p.globalEnd = last.globalEnd;
    coveredLength = p.globalEnd;
  }

  return { pages, totalLength, coveredLength, lineCount, warnings, pageSpec: spec };
}

module.exports = {
  breakParagraph,
  paginate,
  splitHardSegments,
  wrapTokens,
  isBlankPage,
};
