import { describe, it, expect } from 'vitest';
import { pointInPolygon, convertToXmlString, detectionsToResultObj } from '../src/core/ndl-parser';
import { NDL_CLASS_LIST } from '../src/core/config';
import type { Detection } from '../src/core/types';

describe('pointInPolygon', () => {
  const square: number[][] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  it('内部の点は1を返す', () => {
    expect(pointInPolygon([5, 5], square)).toBe(1);
    expect(pointInPolygon([1, 1], square)).toBe(1);
    expect(pointInPolygon([9, 9], square)).toBe(1);
  });

  it('外部の点は-1を返す', () => {
    expect(pointInPolygon([15, 5], square)).toBe(-1);
    expect(pointInPolygon([-1, 5], square)).toBe(-1);
    expect(pointInPolygon([5, 15], square)).toBe(-1);
  });

  it('境界上の点は0を返す', () => {
    expect(pointInPolygon([0, 5], square)).toBe(0);
    expect(pointInPolygon([5, 0], square)).toBe(0);
    expect(pointInPolygon([10, 5], square)).toBe(0);
    expect(pointInPolygon([5, 10], square)).toBe(0);
  });

  it('三角形ポリゴンで動作する', () => {
    const triangle: number[][] = [
      [0, 0],
      [10, 0],
      [5, 10],
    ];
    expect(pointInPolygon([5, 3], triangle)).toBe(1);
    expect(pointInPolygon([0, 10], triangle)).toBe(-1);
  });
});

describe('detectionsToResultObj', () => {
  it('Detection配列を正しく変換する', () => {
    const detections: Detection[] = [
      { classIndex: 0, confidence: 0.95, box: [100, 200, 500, 600], predCharCount: 0, className: 'text_block' },
      { classIndex: 1, confidence: 0.90, box: [110, 210, 490, 240], predCharCount: 3, className: 'line_main' },
      { classIndex: 1, confidence: 0.88, box: [110, 250, 490, 280], predCharCount: 3, className: 'line_main' },
      { classIndex: 6, confidence: 0.85, box: [600, 100, 900, 400], predCharCount: 0, className: 'block_fig' },
    ];

    const [result0, result1] = detectionsToResultObj(detections, 17);

    // result0 にはtext_block (class 0) のみ
    expect(result0[0]).toHaveLength(1);
    expect(result0[0][0]).toEqual([100, 200, 500, 600]);

    // result1 にはすべてのクラスが入る
    expect(result1[0]).toHaveLength(1); // text_block
    expect(result1[1]).toHaveLength(2); // line_main x2
    expect(result1[6]).toHaveLength(1); // block_fig

    // confidence が含まれる
    expect(result1[1][0][4]).toBe(0.90);
    expect(result1[1][1][4]).toBe(0.88);
  });

  it('空のDetection配列を処理できる', () => {
    const [result0, result1] = detectionsToResultObj([], 17);
    expect(result0[0]).toHaveLength(0);
    for (let i = 0; i < 17; i++) {
      expect(result1[i]).toHaveLength(0);
    }
  });
});

describe('convertToXmlString', () => {
  it('テキストブロックと行を含むXMLを生成する', () => {
    const detections: Detection[] = [
      { classIndex: 0, confidence: 0.95, box: [100, 200, 500, 600], predCharCount: 0, className: 'text_block' },
      { classIndex: 1, confidence: 0.90, box: [110, 210, 490, 240], predCharCount: 3, className: 'line_main' },
    ];

    const result = detectionsToResultObj(detections, 17);
    const xml = convertToXmlString(1024, 768, 'test.jpg', NDL_CLASS_LIST, result);

    expect(xml).toContain('PAGE');
    expect(xml).toContain('IMAGENAME = "test.jpg"');
    expect(xml).toContain('WIDTH = "1024"');
    expect(xml).toContain('HEIGHT = "768"');
    expect(xml).toContain('TEXTBLOCK');
    expect(xml).toContain('LINE');
    expect(xml).toContain('本文');
  });

  it('ブロック要素を含むXMLを生成する', () => {
    const detections: Detection[] = [
      { classIndex: 6, confidence: 0.85, box: [100, 200, 400, 500], predCharCount: 0, className: 'block_fig' },
      { classIndex: 9, confidence: 0.70, box: [500, 900, 600, 920], predCharCount: 0, className: 'block_folio' },
    ];

    const result = detectionsToResultObj(detections, 17);
    const xml = convertToXmlString(1024, 768, 'test.jpg', NDL_CLASS_LIST, result);

    expect(xml).toContain('BLOCK');
    expect(xml).toContain('図版');
    expect(xml).toContain('ノンブル');
  });
});
