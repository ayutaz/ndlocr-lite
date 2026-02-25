/**
 * 設定データ（ndl.yaml / NDLmoji.yaml のJSON化）
 */

/** レイアウト検出クラス定義（ndl.yaml相当） */
export const NDL_CLASSES: Record<number, string> = {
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

/** クラス名のリスト（index順） */
export const NDL_CLASS_LIST: string[] = Object.values(NDL_CLASSES);

/** 文字セット（NDLmoji.yaml の charset_train） */
export const CHARSET_TRAIN: string =
  ` !"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_\`abcdefghijklmnopqrstuvwxyz{|}~×ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρςστυφχψωϑϕϖϱϵ\u2010\u2011\u2012\u2013\u2014\u2015\u2018\u2019\u201C\u201D\u2025\u2026※\u2043\u207B\u208B←↑→↓⇩−①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭■□▲△▽◆○●★☆♥♪❶❷❸❹❺❻❼❽❾、。〃々〆〇〈〉《》「」『』【】〔〕〝〟〳〴〵〻ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔ゛゜ゝゞゟァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴヵヶ・ーヽヾヿㇰㇱㇲㇳㇴㇵㇶㇷㇸㇹㇺㇻㇼㇽㇾㇿ㈱㈲㈴㈾㊀㊁㊂㊃㊄㊅㊆㊇㊈㊉㊞㸃`;

/**
 * 文字セットを配列で返す（charset_trainの各文字をインデックスで参照するため）
 * PARSeqモデルの出力は 1-indexed（0はEOS/BOS）なので、
 * charlist[i-1] で文字を取得する
 */
export function getCharList(): string[] {
  return [...CHARSET_TRAIN];
}

/** DEIM デフォルト設定 */
export const DEIM_CONFIG = {
  inputWidth: 800,
  inputHeight: 800,
  scoreThreshold: 0.2,
  confThreshold: 0.25,
  iouThreshold: 0.2,
  /** ImageNet mean */
  mean: [0.485, 0.456, 0.406] as const,
  /** ImageNet std */
  std: [0.229, 0.224, 0.225] as const,
};

/** PARSeq デフォルト設定 */
export const PARSEQ_CONFIG = {
  /** 30文字モデル */
  model30: { inputWidth: 256, inputHeight: 16, maxChars: 30 },
  /** 50文字モデル */
  model50: { inputWidth: 384, inputHeight: 16, maxChars: 50 },
  /** 100文字モデル */
  model100: { inputWidth: 768, inputHeight: 16, maxChars: 100 },
};

/** カスケード分岐の閾値 */
export const CASCADE_CONFIG = {
  /** pred_char_cnt == 3 → 30文字モデル */
  cascade30: 3,
  /** pred_char_cnt == 2 → 50文字モデル */
  cascade50: 2,
  /** 30文字モデルの結果が25文字以上 → 50文字モデルにフォールバック */
  fallback30to50: 25,
  /** 50文字モデルの結果が45文字以上 → 100文字モデルにフォールバック */
  fallback50to100: 45,
};

/** モデルファイル名 */
export const MODEL_FILES = {
  deim: 'deim-s-1024x1024.onnx',
  parseq30: 'parseq-ndl-16x256-30-tiny-192epoch-tegaki3.onnx',
  parseq50: 'parseq-ndl-16x384-50-tiny-146epoch-tegaki2.onnx',
  parseq100: 'parseq-ndl-16x768-100-tiny-165epoch-tegaki2.onnx',
};
