/**
 * NDLOCR-Lite Web 型定義
 */

/** バウンディングボックス [x1, y1, x2, y2] */
export type BBox = [number, number, number, number];

/** レイアウト検出結果 */
export interface Detection {
  classIndex: number;
  confidence: number;
  box: BBox;
  predCharCount: number;
  className: string;
}

/** カテゴリID列挙 */
export const Category = {
  TEXT_BLOCK: 0,
  LINE_MAIN: 1,
  LINE_CAPTION: 2,
  LINE_AD: 3,
  LINE_NOTE: 4,
  LINE_NOTE_TOCHU: 5,
  BLOCK_FIG: 6,
  BLOCK_AD: 7,
  BLOCK_PILLAR: 8,
  BLOCK_FOLIO: 9,
  BLOCK_RUBI: 10,
  BLOCK_CHART: 11,
  BLOCK_EQN: 12,
  BLOCK_CFM: 13,
  BLOCK_ENG: 14,
  BLOCK_TABLE: 15,
  LINE_TITLE: 16,
} as const;

export type CategoryId = (typeof Category)[keyof typeof Category];

/** クラス名→ID マッピング */
export const CLASS_NAMES: Record<number, string> = {
  0: 'text_block',
  1: 'line_main',
  2: 'line_caption',
  3: 'line_ad',
  4: 'line_note',
  5: 'line_note_tochu',
  6: 'block_fig',
  7: 'block_ad',
  8: 'block_pillar',
  9: 'block_folio',
  10: 'block_rubi',
  11: 'block_chart',
  12: 'block_eqn',
  13: 'block_cfm',
  14: 'block_eng',
  15: 'block_table',
  16: 'line_title',
};

/** カテゴリ名→日本語名 マッピング */
export const CATEGORY_ORG_NAMES: Record<string, string> = {
  text_block: '本文ブロック',
  line_main: '本文',
  line_caption: 'キャプション',
  line_ad: '広告文字',
  line_note: '割注',
  line_note_tochu: '頭注',
  block_fig: '図版',
  block_ad: '広告',
  block_pillar: '柱',
  block_folio: 'ノンブル',
  block_rubi: 'ルビ',
  block_chart: '組織図',
  block_eqn: '数式',
  block_cfm: '化学式',
  block_eng: '欧文',
  block_table: '表組',
  line_title: 'タイトル本文',
};

/** 認識対象行 */
export interface RecogLine {
  imageData: ImageData | null;
  idx: number;
  predCharCount: number;
  predStr: string;
}

/** OCRパイプライン結果 */
export interface OCRResult {
  text: string;
  xmlStr: string;
  jsonObj: OCRJsonResult;
  lines: OCRLineResult[];
}

export interface OCRLineResult {
  boundingBox: [[number, number], [number, number], [number, number], [number, number]];
  id: number;
  isVertical: boolean;
  text: string;
  isTextline: boolean;
  confidence: number;
}

export interface OCRJsonResult {
  contents: OCRLineResult[][];
  imginfo: {
    img_width: number;
    img_height: number;
    img_name: string;
  };
}

/** モデルURL設定 */
export interface ModelConfig {
  deimUrl: string;
  parseq30Url: string;
  parseq50Url: string;
  parseq100Url: string;
}

/** Worker メッセージ型 */
export type WorkerRequest =
  | { type: 'init'; modelConfig: ModelConfig }
  | { type: 'process'; imageData: ImageData; fileName: string };

export type WorkerResponse =
  | { type: 'init-progress'; stage: string; progress: number }
  | { type: 'init-done' }
  | { type: 'progress'; stage: string; progress: number }
  | { type: 'result'; data: OCRResult }
  | { type: 'error'; message: string };

/** UI翻訳文字列 */
export type Locale = 'ja' | 'en';
