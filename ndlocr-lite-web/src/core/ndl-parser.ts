/**
 * NDL Parser - 検出結果→XML構造化
 * Python版 ndl_parser.py に対応
 */

import { CATEGORY_ORG_NAMES } from './types';
import type { Detection, BBox } from './types';

/** ポリゴン型: [[x,y], [x,y], ...] */
type Polygon = number[][];

/**
 * Ray Castingアルゴリズムによる点のポリゴン内判定
 * Python版 point_in_polygon() に対応
 * @returns 1: 内部, 0: 境界上, -1: 外部
 */
export function pointInPolygon(
  point: [number, number],
  polygon: Polygon,
  measureDist: boolean = false
): number {
  const [x, y] = point;
  const n = polygon.length;
  let inside = false;
  let minDist = Infinity;

  let [px, py] = polygon[0];
  for (let i = 1; i <= n; i++) {
    const [sx, sy] = polygon[i % n];
    if (Math.min(py, sy) < y && y <= Math.max(py, sy) && x <= Math.max(px, sx)) {
      if (py !== sy) {
        const xinters = ((y - py) * (sx - px)) / (sy - py) + px;
        if (px === sx || x <= xinters) {
          inside = !inside;
        }
      }
    }
    if (measureDist) {
      const dist = pointLineDistance(x, y, px, py, sx, sy);
      if (dist < minDist) minDist = dist;
    }
    [px, py] = [sx, sy];
  }

  // 境界チェック
  for (let i = 0; i < n; i++) {
    const [sx, sy] = polygon[i];
    const [ex, ey] = polygon[(i + 1) % n];
    if (
      (sy === ey && sy === y && Math.min(sx, ex) <= x && x <= Math.max(sx, ex)) ||
      (sx === ex && sx === x && Math.min(sy, ey) <= y && y <= Math.max(sy, ey))
    ) {
      return 0;
    }
  }

  if (measureDist) {
    return inside ? minDist : -minDist;
  }
  return inside ? 1 : -1;
}

function pointLineDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const lineLenSq = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  if (lineLenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / lineLenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * (x2 - x1);
  const projY = y1 + t * (y2 - y1);
  return Math.hypot(px - projX, py - projY);
}

/** name_to_org_name */
function nameToOrgName(name: string): string {
  return CATEGORY_ORG_NAMES[name] || name;
}

/** 矩形のテキストブロックポリゴンを作成 */
function textblockToRect(
  resTextboxes: number[][],
  minBboxSize: number = 5
): Polygon[] {
  const polygons: Polygon[] = [];
  for (const box of resTextboxes) {
    const [xmin, ymin, xmax, ymax] = box;
    if (xmax - xmin < minBboxSize && ymax - ymin < minBboxSize) continue;
    polygons.push([
      [xmin, ymin],
      [xmin, ymax],
      [xmax, ymax],
      [xmax, ymin],
    ]);
  }
  return polygons;
}

/** ポリゴンからバウンディングボックスを取得 */
function makeBboxFromPoly(poly: Polygon): [number, number, number, number] {
  let x1 = poly[0][0],
    y1 = poly[0][1];
  let x2 = poly[0][0],
    y2 = poly[0][1];
  for (let i = 1; i < poly.length; i++) {
    x1 = Math.min(x1, poly[i][0]);
    y1 = Math.min(y1, poly[i][1]);
    x2 = Math.max(x2, poly[i][0]);
    y2 = Math.max(y2, poly[i][1]);
  }
  return [x1, y1, x2 - x1, y2 - y1];
}

/** ブロックに内包されているか判定 */
function isInBlock(block: number[], target: number[]): boolean {
  const cx = (target[0] + target[2]) / 2;
  const cy = (target[1] + target[3]) / 2;
  return block[0] <= cx && cx <= block[2] && block[1] <= cy && cy <= block[3];
}

/** テキストブロックヘッダーXMLを追加 */
function addTextBlockHead(
  poly: Polygon,
  conf: number = 0,
  indent: string = ''
): string {
  let s = `${indent}<TEXTBLOCK CONF = "${conf.toFixed(3)}">\n`;
  s += `${indent}  <SHAPE><POLYGON POINTS = "`;
  s += poly.map((pt) => `${pt[0]},${pt[1]}`).join(',');
  s += '"/></SHAPE>\n';
  return s;
}

type RelInfo = [number, number][];

/**
 * 行とテキストブロック/広告ブロック/テーブルの所属関係を計算
 * Python版 get_relationship_rect() に対応
 */
function getRelationshipRect(
  resBbox: number[][][],
  tbPolygons: Polygon[],
  classes: string[],
  scoreThr: number = 0.1
): {
  tbInfo: (RelInfo | null)[];
  adInfo: (RelInfo | null)[];
  tableInfo: (RelInfo | null)[];
  independLines: [number, number][];
} {
  const tbClsId = classes.indexOf('text_block');
  const baClsId = classes.indexOf('block_ad');
  const tableClsId = classes.indexOf('block_table');

  const tbInfo: (RelInfo | null)[] = tbPolygons.map(() => []);
  const adInfo: (RelInfo | null)[] = (resBbox[baClsId] || []).map(() => []);
  const tableInfo: (RelInfo | null)[] = (resBbox[tableClsId] || []).map(() => []);
  const independLines: [number, number][] = [];

  for (let c = 0; c < classes.length; c++) {
    if (!classes[c].startsWith('line_')) continue;
    for (let j = 0; j < (resBbox[c] || []).length; j++) {
      const line = resBbox[c][j];
      if (line[4] < scoreThr) continue;

      let inAnyBlock = false;

      // テキストブロック内判定
      for (let i = 0; i < tbPolygons.length; i++) {
        if (tbPolygons[i] === null || tbInfo[i] === null) {
          tbInfo[i] = null;
          continue;
        }
        const cx = (line[0] + line[2]) / 2;
        const cy = (line[1] + line[3]) / 2;
        const flatPoly = tbPolygons[i];
        if (pointInPolygon([cx, cy], flatPoly, false) >= 0) {
          tbInfo[i]!.push([c, j]);
          inAnyBlock = true;
          break;
        }
      }

      // 広告ブロック内判定
      if (!inAnyBlock) {
        for (let i = 0; i < (resBbox[baClsId] || []).length; i++) {
          if (adInfo[i] === null) continue;
          if (isInBlock(resBbox[baClsId][i], line)) {
            adInfo[i]!.push([c, j]);
            inAnyBlock = true;
            break;
          }
        }
      }

      // テーブル内判定
      if (!inAnyBlock) {
        for (let i = 0; i < (resBbox[tableClsId] || []).length; i++) {
          if (isInBlock(resBbox[tableClsId][i], line)) {
            tableInfo[i]!.push([c, j]);
            inAnyBlock = true;
            break;
          }
        }
      }

      if (!inAnyBlock) {
        independLines.push([c, j]);
      }
    }
  }

  return { tbInfo, adInfo, tableInfo, independLines };
}

/**
 * テキストブロック間の包含関係を精緻化
 * Python版 refine_tb_relationship() に対応
 */
function refineTbRelationship(
  tbPolygons: Polygon[],
  tbInfo: (RelInfo | null)[],
  classes: string[],
  margin: number = 50
): (RelInfo | null)[] {
  const tbClsId = classes.indexOf('text_block');

  for (let cIdx = 0; cIdx < tbPolygons.length; cIdx++) {
    if (tbPolygons[cIdx] === null || tbInfo[cIdx] === null) continue;

    for (let pIdx = 0; pIdx < tbPolygons.length; pIdx++) {
      if (cIdx === pIdx) continue;
      if (tbPolygons[pIdx] === null || tbInfo[pIdx] === null) continue;

      let allPointsIn = true;
      for (const pt of tbPolygons[cIdx]) {
        if (pointInPolygon([pt[0], pt[1]], tbPolygons[pIdx], true) < -margin) {
          allPointsIn = false;
          break;
        }
      }

      if (allPointsIn) {
        if (tbInfo[cIdx]!.length === 0) {
          tbInfo[pIdx]!.push([tbClsId, cIdx]);
          tbInfo[cIdx] = null;
        } else {
          for (const childElm of tbInfo[cIdx]!) {
            tbInfo[pIdx]!.push(childElm);
          }
          tbInfo[cIdx] = null;
        }
        break;
      }
    }
  }

  // テキストブロックのみを持つノードをクリア
  for (let i = 0; i < tbInfo.length; i++) {
    if (tbInfo[i] === null) continue;
    let haveOnlyTb = true;
    for (const [cId] of tbInfo[i]!) {
      if (cId !== tbClsId) {
        haveOnlyTb = false;
        break;
      }
    }
    if (haveOnlyTb) {
      tbInfo[i] = [];
    }
  }

  return tbInfo;
}

/**
 * 検出結果をXML文字列に変換
 * Python版 convert_to_xml_string3() に対応
 */
export function convertToXmlString(
  imgW: number,
  imgH: number,
  imgName: string,
  classes: string[],
  result: [Record<number, number[][]>, Record<number, number[][]>],
  scoreThr: number = 0.1,
  minBboxSize: number = 5
): string {
  let s = `<PAGE IMAGENAME = "${imgName}" WIDTH = "${imgW}" HEIGHT = "${imgH}">\n`;

  const resTextblocks = result[0];
  const resBbox = result[1];

  // テキストブロックマスクをポリゴンに変換
  const tbPolygons = textblockToRect(resTextblocks[0] || [], minBboxSize);

  // 行とブロックの関係を計算
  const resBboxArr: number[][][] = [];
  for (let i = 0; i < classes.length; i++) {
    resBboxArr[i] = resBbox[i] || [];
  }

  let { tbInfo, adInfo, tableInfo, independLines } = getRelationshipRect(
    resBboxArr,
    tbPolygons,
    classes,
    scoreThr
  );

  // テキストブロック関係の精緻化
  tbInfo = refineTbRelationship(tbPolygons, tbInfo, classes, 50);

  const tbClsId = classes.indexOf('text_block');
  const tableClsId = classes.indexOf('block_table');
  const baClsId = classes.indexOf('block_ad');

  // テーブル出力
  for (let iBa = 0; iBa < (resBboxArr[tableClsId] || []).length; iBa++) {
    if (tableInfo[iBa] === null) continue;
    const blockTable = resBboxArr[tableClsId][iBa];
    const conf = blockTable[4];
    const x = Math.floor(blockTable[0]);
    const y = Math.floor(blockTable[1]);
    const w = Math.floor(blockTable[2] - blockTable[0]);
    const h = Math.floor(blockTable[3] - blockTable[1]);
    s += `<BLOCK TYPE="表組" X="${x}" Y="${y}" WIDTH="${w}" HEIGHT="${h}" CONF = "${conf.toFixed(3)}">\n`;

    for (const [c, j] of tableInfo[iBa]!) {
      const line = resBboxArr[c][j];
      const lineConf = line[4];
      if (lineConf < scoreThr) continue;
      const predCharCnt = line.length >= 6 ? line[5] : 0;
      const lx = Math.floor(line[0]);
      const ly = Math.floor(line[1]);
      const lw = Math.floor(line[2] - line[0]);
      const lh = Math.floor(line[3] - line[1]);
      s += `      <LINE TYPE = "${nameToOrgName(classes[c])}" X = "${lx}" Y = "${ly}" WIDTH = "${lw}" HEIGHT = "${lh}" CONF = "${lineConf.toFixed(3)}" PRED_CHAR_CNT="${predCharCnt.toFixed(3)}"></LINE>\n`;
    }
    s += '    </BLOCK>\n';
  }

  // 広告ブロック出力
  for (let iBa = 0; iBa < (resBboxArr[baClsId] || []).length; iBa++) {
    if (adInfo[iBa] === null) continue;
    const blockAd = resBboxArr[baClsId][iBa];
    const conf = blockAd[4];
    const x = Math.floor(blockAd[0]);
    const y = Math.floor(blockAd[1]);
    const w = Math.floor(blockAd[2] - blockAd[0]);
    const h = Math.floor(blockAd[3] - blockAd[1]);
    s += `  <BLOCK TYPE="広告" X="${x}" Y="${y}" WIDTH="${w}" HEIGHT="${h}" CONF = "${conf.toFixed(3)}">\n`;

    for (const [c, j] of adInfo[iBa]!) {
      if (c === tbClsId) {
        if (tbInfo[j] === null) continue;
        s += addTextBlockHead(tbPolygons[j], resBboxArr[tbClsId][j][4], '    ');
        if (tbInfo[j]!.length === 0) {
          const [bx, by, bw, bh] = makeBboxFromPoly(tbPolygons[j]);
          if (bw >= minBboxSize && bh >= minBboxSize) {
            s += `      <LINE TYPE = "${nameToOrgName(classes[0])}" X = "${bx}" Y = "${by}" WIDTH = "${bw}" HEIGHT = "${bh}"></LINE>\n`;
          }
        } else {
          for (const [cId, i] of tbInfo[j]!) {
            const line = resBboxArr[cId][i];
            const lineConf = line[4];
            if (lineConf < scoreThr) continue;
            const predCharCnt = line.length >= 6 ? line[5] : 0;
            if (cId === tbClsId) {
              const [bx, by, bw, bh] = makeBboxFromPoly(tbPolygons[i]);
              if (bw >= minBboxSize && bh >= minBboxSize) {
                s += `      <LINE TYPE = "${nameToOrgName(classes[0])}" X = "${bx}" Y = "${by}" WIDTH = "${bw}" HEIGHT = "${bh}" CONF = "${lineConf.toFixed(3)}" PRED_CHAR_CNT="${predCharCnt.toFixed(3)}"></LINE>\n`;
              }
            } else {
              const lx = Math.floor(line[0]);
              const ly = Math.floor(line[1]);
              const lw = Math.floor(line[2] - line[0]);
              const lh = Math.floor(line[3] - line[1]);
              s += `      <LINE TYPE = "${nameToOrgName(classes[cId])}" X = "${lx}" Y = "${ly}" WIDTH = "${lw}" HEIGHT = "${lh}" CONF = "${lineConf.toFixed(3)}" PRED_CHAR_CNT="${predCharCnt.toFixed(3)}"></LINE>\n`;
            }
          }
        }
        s += '    </TEXTBLOCK>\n';
        tbInfo[j] = null;
      } else {
        const line = resBboxArr[c][j];
        const lineConf = line[4];
        if (lineConf < scoreThr) continue;
        const predCharCnt = line.length >= 6 ? line[5] : 0;
        const lx = Math.floor(line[0]);
        const ly = Math.floor(line[1]);
        const lw = Math.floor(line[2] - line[0]);
        const lh = Math.floor(line[3] - line[1]);
        s += `      <LINE TYPE = "${nameToOrgName(classes[c])}" X = "${lx}" Y = "${ly}" WIDTH = "${lw}" HEIGHT = "${lh}" CONF = "${lineConf.toFixed(3)}" PRED_CHAR_CNT="${predCharCnt.toFixed(3)}"></LINE>\n`;
      }
    }
    s += '    </BLOCK>\n';
  }

  // テキストブロックと内部の行要素
  for (let j = 0; j < tbInfo.length; j++) {
    if (tbInfo[j] === null || tbPolygons[j] === null) continue;

    if (tbInfo[j]!.length === 0) {
      const [bx, by, bw, bh] = makeBboxFromPoly(tbPolygons[j]);
      s += addTextBlockHead(tbPolygons[j], resBboxArr[tbClsId][j][4], '  ');
      if (bw >= minBboxSize && bh >= minBboxSize) {
        s += `    <LINE TYPE = "${nameToOrgName(classes[1])}" X = "${bx}" Y = "${by}" WIDTH = "${bw}" HEIGHT = "${bh}"></LINE>\n`;
      }
    } else {
      s += addTextBlockHead(tbPolygons[j], resBboxArr[tbClsId][j][4], '  ');
      for (const [cId, i] of tbInfo[j]!) {
        const line = resBboxArr[cId][i];
        const lineConf = line[4];
        if (lineConf < scoreThr) continue;
        const predCharCnt = line.length >= 6 ? line[5] : 0;
        if (cId === tbClsId) {
          const [bx, by, bw, bh] = makeBboxFromPoly(tbPolygons[i]);
          if (bw >= minBboxSize && bh >= minBboxSize) {
            s += `    <LINE TYPE = "${nameToOrgName(classes[1])}" X = "${bx}" Y = "${by}" WIDTH = "${bw}" HEIGHT = "${bh}" CONF = "${lineConf.toFixed(3)}" PRED_CHAR_CNT="${predCharCnt.toFixed(3)}"></LINE>\n`;
          }
        } else {
          const lx = Math.floor(line[0]);
          const ly = Math.floor(line[1]);
          const lw = Math.floor(line[2] - line[0]);
          const lh = Math.floor(line[3] - line[1]);
          s += `    <LINE TYPE = "${nameToOrgName(classes[cId])}" X = "${lx}" Y = "${ly}" WIDTH = "${lw}" HEIGHT = "${lh}" CONF = "${lineConf.toFixed(3)}" PRED_CHAR_CNT="${predCharCnt.toFixed(3)}"></LINE>\n`;
        }
      }
    }
    s += '  </TEXTBLOCK>\n';
  }

  // テキストブロック外の独立行
  for (const [c, j] of independLines) {
    const line = resBboxArr[c][j];
    const lineConf = line[4];
    if (lineConf < scoreThr) continue;
    const predCharCnt = line.length >= 6 ? line[5] : 0;
    const lx = Math.floor(line[0]);
    const ly = Math.floor(line[1]);
    const lw = Math.floor(line[2] - line[0]);
    const lh = Math.floor(line[3] - line[1]);
    s += `    <LINE TYPE = "${nameToOrgName(classes[c])}" X = "${lx}" Y = "${ly}" WIDTH = "${lw}" HEIGHT = "${lh}" CONF = "${lineConf.toFixed(3)}" PRED_CHAR_CNT="${predCharCnt.toFixed(3)}"></LINE>\n`;
  }

  // ブロック要素（block_ad以外）
  for (let c = 0; c < classes.length; c++) {
    const cls = classes[c];
    if (cls.startsWith('block_') && cls !== 'block_table') {
      for (const block of resBboxArr[c] || []) {
        const conf = block[4];
        if (conf < scoreThr) continue;
        const bx = Math.floor(block[0]);
        const by = Math.floor(block[1]);
        const bw = Math.floor(block[2] - block[0]);
        const bh = Math.floor(block[3] - block[1]);
        s += `  <BLOCK TYPE = "${nameToOrgName(cls)}" X = "${bx}" Y = "${by}" WIDTH = "${bw}" HEIGHT = "${bh}" CONF = "${conf.toFixed(3)}"></BLOCK>\n`;
      }
    }
  }

  s += '</PAGE>\n';
  return s;
}

/**
 * Detection配列をPython版と同じresultobj形式に変換
 */
export function detectionsToResultObj(
  detections: Detection[],
  numClasses: number = 17
): [Record<number, number[][]>, Record<number, number[][]>] {
  const result0: Record<number, number[][]> = {};
  result0[0] = [];
  const result1: Record<number, number[][]> = {};
  for (let i = 0; i < numClasses; i++) {
    result1[i] = [];
  }

  for (const det of detections) {
    const [xmin, ymin, xmax, ymax] = det.box;
    if (det.classIndex === 0) {
      result0[0].push([xmin, ymin, xmax, ymax]);
    }
    result1[det.classIndex].push([xmin, ymin, xmax, ymax, det.confidence, det.predCharCount]);
  }

  return [result0, result1];
}
