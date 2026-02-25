import { describe, it, expect, beforeAll } from 'vitest';
import { padToSquare, cropImageData } from '../src/core/preprocess';

// jsdom に ImageData がないのでポリフィル
beforeAll(() => {
  if (typeof globalThis.ImageData === 'undefined') {
    (globalThis as any).ImageData = class ImageData {
      data: Uint8ClampedArray;
      width: number;
      height: number;
      constructor(dataOrWidth: Uint8ClampedArray | number, widthOrHeight: number, height?: number) {
        if (dataOrWidth instanceof Uint8ClampedArray) {
          this.data = dataOrWidth;
          this.width = widthOrHeight;
          this.height = height!;
        } else {
          this.width = dataOrWidth;
          this.height = widthOrHeight;
          this.data = new Uint8ClampedArray(this.width * this.height * 4);
        }
      }
    };
  }
});

describe('padToSquare', () => {
  it('正方形画像はそのまま', () => {
    const data = new Uint8ClampedArray(100 * 100 * 4);
    data.fill(128);
    const imageData = new ImageData(data, 100, 100);
    const result = padToSquare(imageData);
    expect(result.size).toBe(100);
    expect(result.originalWidth).toBe(100);
    expect(result.originalHeight).toBe(100);
  });

  it('横長画像は高さ方向にパディング', () => {
    const w = 200, h = 100;
    const data = new Uint8ClampedArray(w * h * 4);
    data.fill(255);
    const imageData = new ImageData(data, w, h);
    const result = padToSquare(imageData);
    expect(result.size).toBe(200);
    expect(result.originalWidth).toBe(200);
    expect(result.originalHeight).toBe(100);

    // 元画像の範囲はコピーされている
    const firstPixelR = result.padded[0];
    expect(firstPixelR).toBe(255);

    // パディング領域は0
    const paddedRowStart = 150 * 200 * 4; // y=150は元画像の外
    expect(result.padded[paddedRowStart]).toBe(0);
  });

  it('縦長画像は幅方向にパディング', () => {
    const w = 100, h = 200;
    const data = new Uint8ClampedArray(w * h * 4);
    data.fill(128);
    const imageData = new ImageData(data, w, h);
    const result = padToSquare(imageData);
    expect(result.size).toBe(200);
    expect(result.originalWidth).toBe(100);
    expect(result.originalHeight).toBe(200);
  });
});

describe('cropImageData', () => {
  it('部分画像を正しく切り出す', () => {
    const w = 10, h = 10;
    const data = new Uint8ClampedArray(w * h * 4);
    // 各ピクセルに座標情報を入れる
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        data[idx] = x;     // R = x
        data[idx + 1] = y; // G = y
        data[idx + 2] = 0;
        data[idx + 3] = 255;
      }
    }
    const imageData = new ImageData(data, w, h);

    // (2, 3) から 4x3 を切り出す
    const cropped = cropImageData(imageData, 2, 3, 4, 3);
    expect(cropped.width).toBe(4);
    expect(cropped.height).toBe(3);

    // 左上ピクセルの確認
    expect(cropped.data[0]).toBe(2); // R = x = 2
    expect(cropped.data[1]).toBe(3); // G = y = 3

    // 右下ピクセルの確認
    const lastIdx = (2 * 4 + 3) * 4;
    expect(cropped.data[lastIdx]).toBe(5);     // R = x = 2+3 = 5
    expect(cropped.data[lastIdx + 1]).toBe(5); // G = y = 3+2 = 5
  });
});
