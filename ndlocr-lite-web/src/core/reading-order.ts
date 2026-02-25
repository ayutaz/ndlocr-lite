/**
 * 読み順決定モジュール
 * Python版 reading_order/ パッケージに対応
 * - xy_cut/block_xy_cut.py: XY-Cutアルゴリズム
 * - xy_cut/eval.py: XML評価
 * - order/reorder.py: 行ソート、重複除去
 * - order/smooth_order.py: 平滑化（簡易版）
 * - order/warichu_block.py: 割注処理
 */

// ============================================
// XY-Cut アルゴリズム (block_xy_cut.py)
// ============================================

class BlockNode {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  parent: BlockNode | null;
  children: BlockNode[] = [];
  lineIdx: number[] = [];
  numLines: number = 0;
  numVerticalLines: number = 0;

  constructor(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    parent: BlockNode | null
  ) {
    this.x0 = Math.floor(x0);
    this.y0 = Math.floor(y0);
    this.x1 = Math.floor(x1);
    this.y1 = Math.floor(y1);
    this.parent = parent;
  }

  getCoords(): [number, number, number, number] {
    return [this.x0, this.y0, this.x1, this.y1];
  }

  isXSplit(): boolean {
    const [, y0, , y1] = this.getCoords();
    for (const child of this.children) {
      const [, c0, , c1] = child.getCoords();
      if (y0 !== c0 || y1 !== c1) return false;
    }
    return true;
  }

  isVertical(): boolean {
    return this.numLines < this.numVerticalLines * 2;
  }
}

/** ヒストグラムの最小スパンを計算 */
function calcMinSpan(hist: number[]): [number, number, number] {
  if (hist.length === 1) return [0, 1, hist[0]];
  const minVal = Math.min(...hist);
  const maxVal = Math.max(...hist);

  // diff of (hist === minVal) の開始/終了を見つける
  const isMin = [0, ...hist.map((v) => (v === minVal ? 1 : 0)), 0];
  const diff: number[] = [];
  for (let i = 1; i < isMin.length; i++) {
    diff.push(isMin[i] - isMin[i - 1]);
  }

  const startIdx: number[] = [];
  const endIdx: number[] = [];
  for (let i = 0; i < diff.length; i++) {
    if (diff[i] === 1) startIdx.push(i);
    if (diff[i] === -1) endIdx.push(i);
  }

  if (startIdx.length === 0) return [0, hist.length, 0];

  // 最長のスパンを選択
  let maxLen = 0;
  let bestI = 0;
  for (let i = 0; i < startIdx.length; i++) {
    const len = endIdx[i] - startIdx[i];
    if (len > maxLen) {
      maxLen = len;
      bestI = i;
    }
  }

  const val = maxVal > 0 ? -minVal / maxVal : 0;
  return [startIdx[bestI], endIdx[bestI], val];
}

/** ヒストグラムを計算 */
function calcHist(
  table: number[][],
  x0: number,
  y0: number,
  x1: number,
  y1: number
): [number[], number[]] {
  const width = x1 - x0;
  const height = y1 - y0;
  const xHist = new Array(width).fill(0);
  const yHist = new Array(height).fill(0);

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      xHist[x - x0] += table[y][x];
      yHist[y - y0] += table[y][x];
    }
  }

  return [xHist, yHist];
}

/** 再帰分割 */
function splitNode(
  parent: BlockNode,
  table: number[][],
  x0?: number,
  y0?: number,
  x1?: number,
  y1?: number
): void {
  x0 = x0 ?? parent.x0;
  y0 = y0 ?? parent.y0;
  x1 = x1 ?? parent.x1;
  y1 = y1 ?? parent.y1;

  if (!(x0 < x1 && y0 < y1)) return;
  const [px0, py0, px1, py1] = parent.getCoords();
  if (x0 === px0 && y0 === py0 && x1 === px1 && y1 === py1) return;

  const child = new BlockNode(x0, y0, x1, y1, parent);
  parent.children.push(child);
  blockXyCut(table, child);
}

function splitX(
  parent: BlockNode,
  table: number[][],
  _val: number,
  x0: number,
  x1: number
): void {
  splitNode(parent, table, undefined, undefined, x0, undefined);
  splitNode(parent, table, x0, undefined, x1, undefined);
  splitNode(parent, table, x1, undefined, undefined, undefined);
}

function splitY(
  parent: BlockNode,
  table: number[][],
  _val: number,
  y0: number,
  y1: number
): void {
  splitNode(parent, table, undefined, undefined, undefined, y0);
  splitNode(parent, table, undefined, y0, undefined, y1);
  splitNode(parent, table, undefined, y1, undefined, undefined);
}

/** XY-Cutアルゴリズムのメインルーチン */
function blockXyCut(table: number[][], meNode: BlockNode): void {
  const [x0, y0, x1, y1] = meNode.getCoords();
  const [xHist, yHist] = calcHist(table, x0, y0, x1, y1);
  let [xBeg, xEnd, xVal] = calcMinSpan(xHist);
  let [yBeg, yEnd, yVal] = calcMinSpan(yHist);
  xBeg += x0;
  xEnd += x0;
  yBeg += y0;
  yEnd += y0;

  if (x0 === xBeg && x1 === xEnd && y0 === yBeg && y1 === yEnd) return;

  if (yVal < xVal) {
    splitX(meNode, table, xVal, xBeg, xEnd);
  } else if (xVal < yVal) {
    splitY(meNode, table, yVal, yBeg, yEnd);
  } else if (xEnd - xBeg < yEnd - yBeg) {
    splitY(meNode, table, yVal, yBeg, yEnd);
  } else {
    splitX(meNode, table, xVal, xBeg, xEnd);
  }
}

/** バウンディングボックスの正規化 */
function normalizeBboxes(
  bboxes: number[][],
  grid: number,
  scale: number = 1.0
): number[][] {
  // 幅/高さが非負になるよう保証
  for (const bbox of bboxes) {
    if (bbox[0] > bbox[2]) bbox[2] = bbox[0];
    if (bbox[1] > bbox[3]) bbox[3] = bbox[1];
  }

  // 粗粒化
  let xMin = Infinity,
    yMin = Infinity;
  let xMax = -Infinity,
    yMax = -Infinity;
  for (const bbox of bboxes) {
    xMin = Math.min(xMin, bbox[0]);
    yMin = Math.min(yMin, bbox[1]);
    xMax = Math.max(xMax, bbox[2]);
    yMax = Math.max(yMax, bbox[3]);
  }
  const wPage = xMax - xMin;
  const hPage = yMax - yMin;
  if (wPage <= 0 || hPage <= 0) return bboxes;

  const xGrid = wPage < hPage ? grid : grid * (wPage / hPage);
  const yGrid = hPage < wPage ? grid : grid * (hPage / wPage);

  for (const bbox of bboxes) {
    bbox[0] = Math.max(0, Math.floor(((bbox[0] - xMin) * xGrid) / wPage));
    bbox[1] = Math.max(0, Math.floor(((bbox[1] - yMin) * yGrid) / hPage));
    bbox[2] = Math.max(0, Math.floor(((bbox[2] - xMin) * xGrid) / wPage));
    bbox[3] = Math.max(0, Math.floor(((bbox[3] - yMin) * yGrid) / hPage));
  }

  return bboxes;
}

/** メッシュテーブルを作成 */
function makeMeshTable(bboxes: number[][]): number[][] {
  let xGrid = 0,
    yGrid = 0;
  for (const bbox of bboxes) {
    xGrid = Math.max(xGrid, bbox[2] + 1);
    yGrid = Math.max(yGrid, bbox[3] + 1);
  }

  const table: number[][] = Array.from({ length: yGrid }, () =>
    new Array(xGrid).fill(0)
  );
  for (const bbox of bboxes) {
    for (let y = bbox[1]; y < bbox[3]; y++) {
      for (let x = bbox[0]; x < bbox[2]; x++) {
        table[y][x] = 1;
      }
    }
  }
  return table;
}

/** ランキング取得 */
function getRanking(
  node: BlockNode,
  ranks: number[],
  rank: number = 0
): number {
  for (const i of node.lineIdx) {
    ranks[i] = rank;
    rank++;
  }
  for (const child of node.children) {
    rank = getRanking(child, ranks, rank);
  }
  return rank;
}

/** IoU計算 (1 vs many) */
function calcIou(box: number[], boxes: number[][]): number[] {
  return boxes.map((b) => {
    const x0 = Math.max(box[0], b[0]);
    const y0 = Math.max(box[1], b[1]);
    const x1 = Math.min(box[2], b[2]);
    const y1 = Math.min(box[3], b[3]);
    const interArea = Math.max(0, x1 - x0 + 1) * Math.max(0, y1 - y0 + 1);
    const boxArea = (box[2] - b[0] + 1) * (box[3] - b[1] + 1);
    const bArea = (b[2] - box[0] + 1) * (b[3] - box[1] + 1);
    const unionArea = boxArea + bArea - interArea;
    return unionArea > 0 ? interArea / unionArea : 0;
  });
}

/** ブロックノードのリーフバウンディングボックスを収集 */
function getBlockNodeBboxes(
  root: BlockNode
): { routers: number[][]; bboxes: number[][] } {
  const bboxes: number[][] = [];
  const routers: number[][] = [];

  function collect(node: BlockNode, router: number[]): void {
    if (node.children.length === 0) {
      bboxes.push([...node.getCoords()]);
      routers.push([...router]);
    }
    for (let i = 0; i < node.children.length; i++) {
      collect(node.children[i], [...router, i]);
    }
  }
  collect(root, []);
  return { routers, bboxes };
}

/** ルーターでツリーを辿る */
function routeTree(root: BlockNode, router: number[]): BlockNode {
  let node = root;
  for (const i of router) {
    node = node.children[i];
  }
  return node;
}

/** バウンディングボックスをノードに割り当て */
function assignBboxToNode(root: BlockNode, bboxes: number[][]): void {
  const { routers, bboxes: leaves } = getBlockNodeBboxes(root);
  for (let i = 0; i < bboxes.length; i++) {
    const iou = calcIou(bboxes[i], leaves);
    let maxIou = -1;
    let maxJ = 0;
    for (let j = 0; j < iou.length; j++) {
      if (!isNaN(iou[j]) && iou[j] > maxIou) {
        maxIou = iou[j];
        maxJ = j;
      }
    }
    routeTree(root, routers[maxJ]).lineIdx.push(i);
  }
}

/** ノードのソート */
function sortNodes(
  node: BlockNode,
  bboxes: number[][]
): [number, number] {
  if (node.lineIdx.length > 0) {
    node.numLines = node.lineIdx.length;
    node.numVerticalLines = 0;
    for (const idx of node.lineIdx) {
      const w = bboxes[idx][2] - bboxes[idx][0];
      const h = bboxes[idx][3] - bboxes[idx][1];
      if (w < h) node.numVerticalLines++;
    }
    if (node.numLines > 1) {
      // lexsortに相当: 縦書きなら(-x0, y0)、横書きなら(y0, x0)
      const isVert = node.isVertical();
      const indices = [...node.lineIdx];
      indices.sort((a, b) => {
        const ax = bboxes[a][0],
          ay = bboxes[a][1];
        const bx = bboxes[b][0],
          by = bboxes[b][1];
        if (isVert) {
          // -x0でソート、同じならy0
          if (bx !== ax) return bx - ax;
          return ay - by;
        } else {
          // y0でソート、同じならx0
          if (ay !== by) return ay - by;
          return ax - bx;
        }
      });
      node.lineIdx = indices;
    }
  } else {
    for (const child of node.children) {
      const [num, vNum] = sortNodes(child, bboxes);
      node.numLines += num;
      node.numVerticalLines += vNum;
    }
    if (node.isXSplit() && node.isVertical()) {
      node.children.reverse();
    }
  }
  return [node.numLines, node.numVerticalLines];
}

/**
 * XY-Cutソルバー
 * Python版 block_xy_cut.solve() に対応
 */
function solve(bboxes: number[][], scale: number = 1.0): number[] {
  if (bboxes.length === 0) return [];

  const grid = 100 * Math.sqrt(bboxes.length);
  const normalized = normalizeBboxes(
    bboxes.map((b) => [...b]),
    grid,
    scale
  );
  const table = makeMeshTable(normalized);
  const [h, w] = [table.length, table[0].length];
  const root = new BlockNode(0, 0, w, h, null);
  blockXyCut(table, root);
  assignBboxToNode(root, normalized);
  sortNodes(root, normalized);

  const ranks = new Array(bboxes.length).fill(-1);
  getRanking(root, ranks);
  return ranks;
}

// ============================================
// XML操作ユーティリティ
// ============================================

interface XMLElement {
  tag: string;
  attribs: Record<string, string>;
  children: XMLElement[];
}

/**
 * 簡易XMLパーサー（DOMParser不要、Web Worker内でも動作）
 * NDLOCR-Liteの出力XML形式に特化した軽量実装
 */
function parseXml(xmlStr: string): XMLElement {
  let pos = 0;

  function skipWhitespace(): void {
    while (pos < xmlStr.length && /\s/.test(xmlStr[pos])) pos++;
  }

  function parseAttribs(): Record<string, string> {
    const attribs: Record<string, string> = {};
    while (pos < xmlStr.length) {
      skipWhitespace();
      if (pos >= xmlStr.length || xmlStr[pos] === '>' || xmlStr[pos] === '/' ) break;
      // 属性名
      let name = '';
      while (pos < xmlStr.length && xmlStr[pos] !== '=' && xmlStr[pos] !== '>' && xmlStr[pos] !== '/' && !/\s/.test(xmlStr[pos])) {
        name += xmlStr[pos++];
      }
      if (!name) break;
      skipWhitespace();
      if (xmlStr[pos] !== '=') { attribs[name] = ''; continue; }
      pos++; // skip '='
      skipWhitespace();
      const quote = xmlStr[pos];
      if (quote === '"' || quote === "'") {
        pos++; // skip opening quote
        let value = '';
        while (pos < xmlStr.length && xmlStr[pos] !== quote) {
          value += xmlStr[pos++];
        }
        pos++; // skip closing quote
        attribs[name.trim()] = value;
      }
    }
    return attribs;
  }

  function parseElement(): XMLElement | null {
    skipWhitespace();
    if (pos >= xmlStr.length || xmlStr[pos] !== '<') return null;
    pos++; // skip '<'

    // コメントやPI、宣言をスキップ
    if (xmlStr[pos] === '?' || xmlStr[pos] === '!') {
      const end = xmlStr.indexOf('>', pos);
      if (end >= 0) pos = end + 1;
      return null;
    }

    // 閉じタグの場合はnull
    if (xmlStr[pos] === '/') return null;

    // タグ名を読む
    let tag = '';
    while (pos < xmlStr.length && xmlStr[pos] !== '>' && xmlStr[pos] !== '/' && !/\s/.test(xmlStr[pos])) {
      tag += xmlStr[pos++];
    }

    const attribs = parseAttribs();
    skipWhitespace();

    // 自己閉じタグ
    if (xmlStr[pos] === '/') {
      pos++; // skip '/'
      if (xmlStr[pos] === '>') pos++; // skip '>'
      return { tag, attribs, children: [] };
    }

    pos++; // skip '>'

    // 子要素を解析
    const children: XMLElement[] = [];
    while (pos < xmlStr.length) {
      skipWhitespace();
      if (pos >= xmlStr.length) break;
      // 閉じタグチェック
      if (xmlStr[pos] === '<' && xmlStr[pos + 1] === '/') {
        // 閉じタグを読み飛ばす
        const end = xmlStr.indexOf('>', pos);
        if (end >= 0) pos = end + 1;
        break;
      }
      if (xmlStr[pos] === '<') {
        const child = parseElement();
        if (child) children.push(child);
      } else {
        // テキストノードをスキップ
        while (pos < xmlStr.length && xmlStr[pos] !== '<') pos++;
      }
    }

    return { tag, attribs, children };
  }

  // XML宣言やコメントをスキップしてルート要素を見つける
  let root: XMLElement | null = null;
  while (pos < xmlStr.length) {
    skipWhitespace();
    if (pos >= xmlStr.length) break;
    if (xmlStr[pos] === '<') {
      root = parseElement();
      if (root) break;
    } else {
      pos++;
    }
  }
  if (!root) {
    return { tag: 'root', attribs: {}, children: [] };
  }
  return root;
}

function elementToXml(elem: XMLElement): string {
  const attrs = Object.entries(elem.attribs)
    .map(([k, v]) => `${k}="${v}"`)
    .join(' ');
  const open = attrs ? `<${elem.tag} ${attrs}>` : `<${elem.tag}>`;
  if (elem.children.length === 0) {
    return `${open}</${elem.tag}>`;
  }
  const childrenStr = elem.children.map(elementToXml).join('\n');
  return `${open}\n${childrenStr}\n</${elem.tag}>`;
}

/** XMLElement内の全LINEを再帰的に取得 */
function findAllLines(elem: XMLElement): XMLElement[] {
  const lines: XMLElement[] = [];
  if (elem.tag === 'LINE') {
    lines.push(elem);
  }
  for (const child of elem.children) {
    lines.push(...findAllLines(child));
  }
  return lines;
}

/** PAGE要素を再帰的に探す */
function findAllPages(elem: XMLElement): XMLElement[] {
  const pages: XMLElement[] = [];
  if (elem.tag === 'PAGE') {
    pages.push(elem);
  }
  for (const child of elem.children) {
    pages.push(...findAllPages(child));
  }
  return pages;
}

// ============================================
// 重複除去 (reorder.py の remove_dup)
// ============================================

function checkIou(a: number[], b: number[]): boolean {
  const aArea = (a[2] - a[0]) * (a[3] - a[1]);
  const bArea = (b[2] - b[0]) * (b[3] - b[1]);
  const ixMin = Math.max(a[0], b[0]);
  const iyMin = Math.max(a[1], b[1]);
  const ixMax = Math.min(a[2], b[2]);
  const iyMax = Math.min(a[3], b[3]);
  const iw = Math.max(0, ixMax - ixMin);
  const ih = Math.max(0, iyMax - iyMin);
  const iArea = iw * ih;
  const minArea = Math.min(aArea, bArea);
  return minArea > 0 && iArea / minArea > 0.8;
}

function removeDup(elements: XMLElement[]): XMLElement[] {
  const lines: XMLElement[] = [];
  const compLines: number[][] = [];

  for (const elem of elements) {
    if (elem.tag === 'LINE' || elem.tag === 'WARICHUBLOCK') {
      const x = parseFloat(elem.attribs['X'] || '-1');
      const y = parseFloat(elem.attribs['Y'] || '-1');
      const w = parseFloat(elem.attribs['WIDTH'] || '-1');
      const h = parseFloat(elem.attribs['HEIGHT'] || '-1');
      const conf = parseFloat(elem.attribs['CONF'] || '-1');

      let checkDupVal = 0;
      if (
        lines.length > 0 &&
        (lines[lines.length - 1].tag === 'LINE' ||
          lines[lines.length - 1].tag === 'WARICHUBLOCK')
      ) {
        const prev = compLines[compLines.length - 1];
        const curr = [x, y, x + w, y + h, conf];
        if (checkIou(prev.slice(0, 4), curr.slice(0, 4))) {
          checkDupVal = prev[4] >= curr[4] ? 1 : 2;
        }
      }

      if (checkDupVal === 0) {
        lines.push(elem);
        compLines.push([x, y, x + w, y + h, conf]);
      } else if (checkDupVal === 1) {
        continue;
      } else if (checkDupVal === 2) {
        lines.pop();
        compLines.pop();
        lines.push(elem);
        compLines.push([x, y, x + w, y + h, conf]);
      }
    } else {
      lines.push(elem);
    }
  }
  return lines;
}

// ============================================
// 行ソート (reorder.py の sort_lines_local)
// ============================================

function sortLinesLocal(
  root: XMLElement
): { element: XMLElement; median: number } {
  let numVertical = 0;
  let numLines = 0;
  const lines: { cx: number; cy: number; order: number; elem: XMLElement }[] = [];
  const notLines: XMLElement[] = [];
  const widths: number[] = [];
  const heights: number[] = [];

  for (const elem of root.children) {
    if (elem.tag === 'LINE' || elem.tag === 'WARICHUBLOCK') {
      const w = parseFloat(elem.attribs['WIDTH'] || '-1');
      const h = parseFloat(elem.attribs['HEIGHT'] || '-1');
      if (w < h) numVertical++;
      numLines++;
      widths.push(w);
      heights.push(h);
      const x = parseFloat(elem.attribs['X'] || '-1');
      const y = parseFloat(elem.attribs['Y'] || '-1');
      const order = parseFloat(elem.attribs['ORDER'] || 'NaN');
      lines.push({ cx: x + w / 2, cy: y + h / 2, order, elem });
    } else {
      notLines.push(elem);
    }
  }

  if (widths.length === 0) {
    return { element: root, median: -1 };
  }

  const isVertical = numLines < numVertical * 2;
  const sorted = [...widths].sort((a, b) => a - b);
  const spanMedian = isVertical
    ? sorted[Math.floor(sorted.length / 2)]
    : [...heights].sort((a, b) => a - b)[Math.floor(heights.length / 2)];
  const margin = spanMedian * 0.3;

  lines.sort((a, b) => {
    if (isVertical) {
      if (margin < b.cx - a.cx) return 1;
      if (margin < a.cx - b.cx) return -1;
      return a.cy - b.cy;
    } else {
      if (margin < a.cy - b.cy) return 1;
      if (margin < b.cy - a.cy) return -1;
      return a.cx - b.cx;
    }
  });

  let sortedElems = lines.map((l) => l.elem);
  if (sortedElems.length > 0) {
    sortedElems = removeDup(sortedElems);
  }

  const validOrders = lines
    .map((l) => l.order)
    .filter((o) => !isNaN(o))
    .sort((a, b) => a - b);
  const median =
    validOrders.length > 0
      ? validOrders[Math.floor(validOrders.length / 2)]
      : NaN;

  root.children = [...sortedElems, ...notLines];
  return { element: root, median };
}

// ============================================
// メイン行ソート (reorder.py の sort_lines)
// ============================================

function sortLines(root: XMLElement, smoothing: boolean = true): void {
  function traverse(pageOrBlock: XMLElement): void {
    const toBeSorted: { order: number; elem: XMLElement }[] = [];
    const unsorted: XMLElement[] = [];

    for (const element of pageOrBlock.children) {
      if (element.tag === 'TEXTBLOCK') {
        // Python版と同様: TEXTBLOCK内のWARICHUBLOCKを先にソート
        for (const child of element.children) {
          if (child.tag === 'WARICHUBLOCK') {
            sortLinesLocal(child);
          }
        }
        const { median } = sortLinesLocal(element);
        toBeSorted.push({ order: median, elem: element });
      } else if (element.tag === 'LINE') {
        const order = parseFloat(element.attribs['ORDER'] || 'NaN');
        toBeSorted.push({ order, elem: element });
      } else if (element.tag === 'WARICHUBLOCK') {
        const { median } = sortLinesLocal(element);
        toBeSorted.push({ order: median, elem: element });
      } else if (element.tag === 'BLOCK') {
        traverse(element);
        unsorted.push(element);
      } else if (element.tag === 'PAGE') {
        traverse(element);
        unsorted.push(element);
      } else {
        unsorted.push(element);
      }
    }

    const sorted = toBeSorted.sort((a, b) => a.order - b.order);
    let sortedChildren = sorted.map((s) => s.elem);
    if (sortedChildren.length > 0) {
      sortedChildren = removeDup(sortedChildren);
    }
    pageOrBlock.children = [...sortedChildren, ...unsorted];
  }

  // 割注のグループ化は省略（ブラウザ版では単純化）
  traverse(root);

  // 平滑化はブラウザ版では省略（networkx依存を回避）
  // smooth_orderはnx.all_simple_pathsを使用するため重い
}

// ============================================
// 公開API: eval_xml相当
// ============================================

/**
 * XML文字列内の行要素にORDER属性を設定し、読み順でソートする
 * Python版 eval_xml() に対応
 */
export function evalXml(xmlStr: string): string {
  const root = parseXml(xmlStr);
  const pages = findAllPages(root);

  for (const page of pages) {
    const lines = findAllLines(page);
    if (lines.length === 0) continue;

    const bboxes = lines.map((line) => {
      const x = parseInt(line.attribs['X'] || '0');
      const y = parseInt(line.attribs['Y'] || '0');
      const w = parseInt(line.attribs['WIDTH'] || '0');
      const h = parseInt(line.attribs['HEIGHT'] || '0');
      return [x, y, x + w, y + h];
    });

    const ranks = solve(bboxes);
    for (let i = 0; i < lines.length; i++) {
      lines[i].attribs['ORDER'] = String(ranks[i]);
    }

    sortLines(page, true);
  }

  return elementToXml(root);
}

/**
 * 評価済みXMLからLINE要素の情報を順序付きで取得
 */
export function getOrderedLines(
  xmlStr: string
): { x: number; y: number; width: number; height: number; predCharCount: number }[] {
  const root = parseXml(xmlStr);
  const lines = findAllLines(root);
  return lines.map((line) => ({
    x: parseInt(line.attribs['X'] || '0'),
    y: parseInt(line.attribs['Y'] || '0'),
    width: parseInt(line.attribs['WIDTH'] || '0'),
    height: parseInt(line.attribs['HEIGHT'] || '0'),
    predCharCount: parseFloat(line.attribs['PRED_CHAR_CNT'] || '100'),
  }));
}
