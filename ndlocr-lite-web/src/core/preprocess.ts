/**
 * 画像前処理モジュール
 * Python版 deim.py の preprocess() に対応
 */

import { DEIM_CONFIG } from './config';

/**
 * ImageDataを正方形にパディングする
 * max(h, w) の正方形を作成し、左上に原画像を配置
 */
export function padToSquare(imageData: ImageData): {
  padded: Uint8ClampedArray;
  size: number;
  originalWidth: number;
  originalHeight: number;
} {
  const { width, height, data } = imageData;
  const size = Math.max(width, height);
  const padded = new Uint8ClampedArray(size * size * 4);

  // 黒(0)で初期化されているので、原画像をコピーするだけ
  for (let y = 0; y < height; y++) {
    const srcOffset = y * width * 4;
    const dstOffset = y * size * 4;
    padded.set(data.subarray(srcOffset, srcOffset + width * 4), dstOffset);
  }

  return { padded, size, originalWidth: width, originalHeight: height };
}

/**
 * 画像をリサイズする（OffscreenCanvas使用）
 * OffscreenCanvasが利用できない場合はバイリニア補間でフォールバック
 */
export function resizeImage(
  imageData: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number
): Uint8ClampedArray {
  // OffscreenCanvas が利用可能な場合（Web Worker内を含む）
  if (typeof OffscreenCanvas !== 'undefined') {
    const srcCanvas = new OffscreenCanvas(srcWidth, srcHeight);
    const srcCtx = srcCanvas.getContext('2d')!;
    const srcImgData = new ImageData(
      new Uint8ClampedArray(imageData),
      srcWidth,
      srcHeight
    );
    srcCtx.putImageData(srcImgData, 0, 0);

    const dstCanvas = new OffscreenCanvas(dstWidth, dstHeight);
    const dstCtx = dstCanvas.getContext('2d')!;
    dstCtx.drawImage(srcCanvas, 0, 0, dstWidth, dstHeight);
    return dstCtx.getImageData(0, 0, dstWidth, dstHeight).data;
  }

  // フォールバック: バイリニア補間
  return bilinearResize(imageData, srcWidth, srcHeight, dstWidth, dstHeight);
}

/**
 * バイリニア補間によるリサイズ（OffscreenCanvas不使用時）
 */
function bilinearResize(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Uint8ClampedArray {
  const dst = new Uint8ClampedArray(dstW * dstH * 4);
  const xRatio = srcW / dstW;
  const yRatio = srcH / dstH;

  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const srcX = x * xRatio;
      const srcY = y * yRatio;
      const x0 = Math.floor(srcX);
      const y0 = Math.floor(srcY);
      const x1 = Math.min(x0 + 1, srcW - 1);
      const y1 = Math.min(y0 + 1, srcH - 1);
      const dx = srcX - x0;
      const dy = srcY - y0;

      for (let c = 0; c < 4; c++) {
        const v00 = src[(y0 * srcW + x0) * 4 + c];
        const v01 = src[(y0 * srcW + x1) * 4 + c];
        const v10 = src[(y1 * srcW + x0) * 4 + c];
        const v11 = src[(y1 * srcW + x1) * 4 + c];
        const val =
          v00 * (1 - dx) * (1 - dy) +
          v01 * dx * (1 - dy) +
          v10 * (1 - dx) * dy +
          v11 * dx * dy;
        dst[(y * dstW + x) * 4 + c] = Math.round(val);
      }
    }
  }
  return dst;
}

/**
 * DEIM用前処理: パディング→リサイズ→正規化→転置
 * 入力: ImageData (RGBA)
 * 出力: Float32Array [1, 3, H, W] (CHW, ImageNet正規化済み)
 */
export function preprocessForDeim(imageData: ImageData): {
  tensor: Float32Array;
  originalWidth: number;
  originalHeight: number;
} {
  const { inputWidth, inputHeight, mean, std } = DEIM_CONFIG;

  // 1. 正方形パディング
  const { padded, size, originalWidth, originalHeight } = padToSquare(imageData);

  // 2. リサイズ (1024x1024)
  const resized = resizeImage(padded, size, size, inputWidth, inputHeight);

  // 3. 正規化 + 転置 (HWC RGBA → CHW RGB)
  const channelSize = inputWidth * inputHeight;
  const tensor = new Float32Array(3 * channelSize);

  for (let y = 0; y < inputHeight; y++) {
    for (let x = 0; x < inputWidth; x++) {
      const pixelIdx = (y * inputWidth + x) * 4;
      const spatialIdx = y * inputWidth + x;

      // R, G, B チャネル（Aは無視）
      for (let c = 0; c < 3; c++) {
        const value = resized[pixelIdx + c] / 255.0;
        tensor[c * channelSize + spatialIdx] = (value - mean[c]) / std[c];
      }
    }
  }

  return { tensor, originalWidth, originalHeight };
}

/**
 * PARSeq用前処理: 縦横判定→回転→リサイズ→BGR反転→正規化→転置
 * 入力: ImageData (RGBA)
 * 出力: Float32Array [1, 3, H, W]
 */
export function preprocessForParseq(
  imageData: ImageData,
  targetWidth: number,
  targetHeight: number
): Float32Array {
  let { width, height, data } = imageData;

  // 1. 縦画像なら反時計回り90度回転（Python PIL の Image.ROTATE_90 と同じ）
  let pixels = data;
  if (height > width) {
    const rotated = new Uint8ClampedArray(width * height * 4);
    // 反時計回り90度: (x, y) → (y, width - 1 - x), 回転後サイズ (height, width)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const srcIdx = (y * width + x) * 4;
        const dstX = y;
        const dstY = width - 1 - x;
        const dstIdx = (dstY * height + dstX) * 4;
        rotated[dstIdx] = data[srcIdx];
        rotated[dstIdx + 1] = data[srcIdx + 1];
        rotated[dstIdx + 2] = data[srcIdx + 2];
        rotated[dstIdx + 3] = data[srcIdx + 3];
      }
    }
    pixels = rotated;
    const tmp = width;
    width = height;
    height = tmp;
  }

  // 2. リサイズ
  const resized = resizeImage(pixels, width, height, targetWidth, targetHeight);

  // 3. BGR反転 + 正規化 + 転置
  const channelSize = targetWidth * targetHeight;
  const tensor = new Float32Array(3 * channelSize);

  for (let y = 0; y < targetHeight; y++) {
    for (let x = 0; x < targetWidth; x++) {
      const pixelIdx = (y * targetWidth + x) * 4;
      const spatialIdx = y * targetWidth + x;

      // BGR反転: R→B(ch0), G→G(ch1), B→R(ch2)
      const r = resized[pixelIdx];
      const g = resized[pixelIdx + 1];
      const b = resized[pixelIdx + 2];

      // 正規化: /255 → *2 - 1 (= [-1, 1]に正規化)
      tensor[0 * channelSize + spatialIdx] = 2.0 * (b / 255.0) - 1.0; // B
      tensor[1 * channelSize + spatialIdx] = 2.0 * (g / 255.0) - 1.0; // G
      tensor[2 * channelSize + spatialIdx] = 2.0 * (r / 255.0) - 1.0; // R
    }
  }

  return tensor;
}

/**
 * 画像のRGBA ImageDataから部分画像を切り出す
 */
export function cropImageData(
  imageData: ImageData,
  x: number,
  y: number,
  w: number,
  h: number
): ImageData {
  const { width, data } = imageData;
  const cropped = new Uint8ClampedArray(w * h * 4);

  for (let row = 0; row < h; row++) {
    const srcOffset = ((y + row) * width + x) * 4;
    const dstOffset = row * w * 4;
    cropped.set(data.subarray(srcOffset, srcOffset + w * 4), dstOffset);
  }

  return new ImageData(cropped, w, h);
}
