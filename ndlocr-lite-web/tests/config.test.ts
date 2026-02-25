import { describe, it, expect } from 'vitest';
import { NDL_CLASSES, NDL_CLASS_LIST, CHARSET_TRAIN, getCharList, DEIM_CONFIG, PARSEQ_CONFIG, CASCADE_CONFIG } from '../src/core/config';

describe('config', () => {
  it('NDL_CLASSES は17クラスを定義している', () => {
    expect(Object.keys(NDL_CLASSES)).toHaveLength(17);
    expect(NDL_CLASSES[0]).toBe('text_block');
    expect(NDL_CLASSES[1]).toBe('line_main');
    expect(NDL_CLASSES[16]).toBe('line_title');
  });

  it('NDL_CLASS_LIST はNDL_CLASSESの値のリスト', () => {
    expect(NDL_CLASS_LIST).toHaveLength(17);
    expect(NDL_CLASS_LIST[0]).toBe('text_block');
  });

  it('CHARSET_TRAIN は空でない文字列', () => {
    expect(CHARSET_TRAIN.length).toBeGreaterThan(100);
    // ひらがな・カタカナ・漢字を含む
    expect(CHARSET_TRAIN).toContain('あ');
    expect(CHARSET_TRAIN).toContain('ア');
  });

  it('getCharList は文字配列を返す', () => {
    const chars = getCharList();
    expect(chars.length).toBeGreaterThan(100);
    expect(chars[0]).toHaveLength(1); // 各要素が1文字
  });

  it('DEIM_CONFIG の入力サイズは800x800', () => {
    expect(DEIM_CONFIG.inputWidth).toBe(800);
    expect(DEIM_CONFIG.inputHeight).toBe(800);
    expect(DEIM_CONFIG.mean).toHaveLength(3);
    expect(DEIM_CONFIG.std).toHaveLength(3);
  });

  it('PARSEQ_CONFIG は3つのモデル構成を持つ', () => {
    expect(PARSEQ_CONFIG.model30.inputWidth).toBe(256);
    expect(PARSEQ_CONFIG.model50.inputWidth).toBe(384);
    expect(PARSEQ_CONFIG.model100.inputWidth).toBe(768);
    // 全モデルで高さ16
    expect(PARSEQ_CONFIG.model30.inputHeight).toBe(16);
    expect(PARSEQ_CONFIG.model50.inputHeight).toBe(16);
    expect(PARSEQ_CONFIG.model100.inputHeight).toBe(16);
  });

  it('CASCADE_CONFIG のカスケード分岐設定', () => {
    expect(CASCADE_CONFIG.cascade30).toBe(3);
    expect(CASCADE_CONFIG.cascade50).toBe(2);
    expect(CASCADE_CONFIG.fallback30to50).toBe(25);
    expect(CASCADE_CONFIG.fallback50to100).toBe(45);
  });
});
