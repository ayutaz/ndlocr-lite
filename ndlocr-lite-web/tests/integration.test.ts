import { describe, it, expect } from 'vitest';
import { evalXml, getOrderedLines } from '../src/core/reading-order';
import { convertToXmlString, detectionsToResultObj } from '../src/core/ndl-parser';
import { NDL_CLASS_LIST } from '../src/core/config';
import type { Detection } from '../src/core/types';

/**
 * Python版の出力XMLをベースにした統合テスト
 * digidepo_2531162_0024.jpg の検出結果を模倣
 */
describe('統合テスト: XMLパイプライン', () => {
  // Python版の検出結果を模倣したDetection配列
  const mockDetections: Detection[] = [
    // テキストブロック
    { classIndex: 0, confidence: 0.974, box: [410, 265, 998, 551], predCharCount: 0, className: 'text_block' },
    { classIndex: 0, confidence: 0.931, box: [522, 610, 741, 633], predCharCount: 0, className: 'text_block' },
    { classIndex: 0, confidence: 0.370, box: [1151, 223, 1775, 249], predCharCount: 0, className: 'text_block' },
    { classIndex: 0, confidence: 0.961, box: [1189, 354, 1771, 503], predCharCount: 0, className: 'text_block' },
    { classIndex: 0, confidence: 0.967, box: [1184, 567, 1771, 672], predCharCount: 0, className: 'text_block' },
    { classIndex: 0, confidence: 0.980, box: [1159, 742, 1767, 889], predCharCount: 0, className: 'text_block' },
    { classIndex: 0, confidence: 0.281, box: [605, 1261, 658, 1274], predCharCount: 0, className: 'text_block' },

    // 本文行（テキストブロック1内）
    { classIndex: 16, confidence: 0.895, box: [380, 229, 569, 251], predCharCount: 0, className: 'line_title' },
    { classIndex: 1, confidence: 0.937, box: [432, 262, 990, 293], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.945, box: [411, 307, 990, 337], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.946, box: [412, 352, 970, 380], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.948, box: [416, 389, 995, 422], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.951, box: [412, 437, 993, 466], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.950, box: [416, 477, 996, 508], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.930, box: [416, 525, 730, 550], predCharCount: 0, className: 'line_main' },

    // キャプション
    { classIndex: 2, confidence: 0.921, box: [522, 610, 741, 633], predCharCount: 0, className: 'line_caption' },

    // 右カラム行
    { classIndex: 1, confidence: 0.937, box: [1152, 223, 1775, 249], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.800, box: [1171, 270, 1442, 287], predCharCount: 0, className: 'line_main' },
    { classIndex: 16, confidence: 0.921, box: [1165, 309, 1280, 327], predCharCount: 0, className: 'line_title' },
    { classIndex: 1, confidence: 0.944, box: [1213, 354, 1771, 379], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.941, box: [1191, 395, 1757, 421], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.945, box: [1190, 440, 1771, 464], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.936, box: [1194, 483, 1499, 504], predCharCount: 0, className: 'line_main' },

    // 右カラム・テキストブロック5
    { classIndex: 16, confidence: 0.905, box: [1159, 524, 1349, 542], predCharCount: 0, className: 'line_title' },
    { classIndex: 1, confidence: 0.943, box: [1210, 566, 1770, 591], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.943, box: [1189, 612, 1768, 635], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.926, box: [1185, 653, 1329, 672], predCharCount: 0, className: 'line_main' },

    // 右カラム・テキストブロック6
    { classIndex: 16, confidence: 0.915, box: [1144, 696, 1250, 713], predCharCount: 0, className: 'line_title' },
    { classIndex: 1, confidence: 0.942, box: [1185, 741, 1761, 764], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.941, box: [1162, 782, 1765, 807], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.943, box: [1159, 825, 1765, 850], predCharCount: 0, className: 'line_main' },
    { classIndex: 1, confidence: 0.934, box: [1162, 870, 1423, 889], predCharCount: 0, className: 'line_main' },

    // ノンブル
    { classIndex: 1, confidence: 0.5, box: [605, 1261, 658, 1274], predCharCount: 0, className: 'line_main' },

    // ブロック要素
    { classIndex: 6, confidence: 0.902, box: [1398, 942, 1525, 1142], predCharCount: 0, className: 'block_fig' },
    { classIndex: 6, confidence: 0.897, box: [468, 703, 824, 869], predCharCount: 0, className: 'block_fig' },
    { classIndex: 6, confidence: 0.764, box: [539, 901, 784, 1207], predCharCount: 0, className: 'block_fig' },
    { classIndex: 9, confidence: 0.712, box: [605, 1261, 658, 1274], predCharCount: 0, className: 'block_folio' },
    { classIndex: 9, confidence: 0.691, box: [1417, 1258, 1470, 1271], predCharCount: 0, className: 'block_folio' },
  ];

  it('検出結果からXMLを生成できる', () => {
    const result = detectionsToResultObj(mockDetections, 17);
    const xml = convertToXmlString(2048, 1446, 'digidepo_2531162_0024.jpg', NDL_CLASS_LIST, result);

    // 基本構造の確認
    expect(xml).toContain('PAGE');
    expect(xml).toContain('WIDTH = "2048"');
    expect(xml).toContain('HEIGHT = "1446"');
    expect(xml).toContain('TEXTBLOCK');
    expect(xml).toContain('LINE');
    expect(xml).toContain('BLOCK');

    // 日本語カテゴリ名の確認
    expect(xml).toContain('本文');
    expect(xml).toContain('図版');
    expect(xml).toContain('ノンブル');
  });

  it('XMLに読み順を付与できる', () => {
    const result = detectionsToResultObj(mockDetections, 17);
    const rawXml = convertToXmlString(2048, 1446, 'digidepo_2531162_0024.jpg', NDL_CLASS_LIST, result);
    const wrappedXml = `<OCRDATASET>\n${rawXml}\n</OCRDATASET>`;

    const orderedXml = evalXml(wrappedXml);
    expect(orderedXml).toContain('ORDER');

    // LINE要素を取得してORDERが設定されていることを確認
    const lines = getOrderedLines(orderedXml);
    expect(lines.length).toBeGreaterThan(0);
  });

  it('Python版と同様の行数を出力する', () => {
    const result = detectionsToResultObj(mockDetections, 17);
    const rawXml = convertToXmlString(2048, 1446, 'digidepo_2531162_0024.jpg', NDL_CLASS_LIST, result);
    const wrappedXml = `<OCRDATASET>\n${rawXml}\n</OCRDATASET>`;
    const orderedXml = evalXml(wrappedXml);
    const lines = getOrderedLines(orderedXml);

    // Python版は27行出力 (重複除去後)
    // 完全一致は求めないが、大幅に異なると問題
    expect(lines.length).toBeGreaterThanOrEqual(15);
    expect(lines.length).toBeLessThanOrEqual(35);
  });
});
