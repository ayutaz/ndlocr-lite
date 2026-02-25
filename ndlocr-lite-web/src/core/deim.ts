/**
 * DEIMレイアウト検出ラッパー
 * Python版 deim.py に対応
 */

import * as ort from 'onnxruntime-web';
import { DEIM_CONFIG, NDL_CLASS_LIST } from './config';
import { preprocessForDeim } from './preprocess';
import type { Detection } from './types';

export class DEIM {
  private session: ort.InferenceSession | null = null;
  private inputNames: string[] = [];
  private outputNames: string[] = [];

  /**
   * ONNXモデルをロードしてセッションを作成
   */
  async init(
    modelUrl: string,
    onProgress?: (progress: number) => void
  ): Promise<void> {
    // モデルをfetchでダウンロード（進捗コールバック対応）
    const modelData = await this.fetchWithProgress(modelUrl, onProgress);

    this.session = await ort.InferenceSession.create(modelData, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    });

    this.inputNames = [...this.session.inputNames];
    this.outputNames = [...this.session.outputNames];
  }

  /**
   * 進捗付きfetch
   */
  private async fetchWithProgress(
    url: string,
    onProgress?: (progress: number) => void
  ): Promise<ArrayBuffer> {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch ${url}: ${response.status}`);
    }

    const contentLength = response.headers.get('content-length');
    if (!contentLength || !response.body) {
      const buffer = await response.arrayBuffer();
      onProgress?.(1.0);
      return buffer;
    }

    const total = parseInt(contentLength, 10);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      onProgress?.(received / total);
    }

    const buffer = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      buffer.set(chunk, offset);
      offset += chunk.length;
    }
    return buffer.buffer;
  }

  /**
   * レイアウト検出を実行
   */
  async detect(imageData: ImageData): Promise<Detection[]> {
    if (!this.session) {
      throw new Error('DEIM model not initialized. Call init() first.');
    }

    // 前処理
    const { tensor, originalWidth, originalHeight } =
      preprocessForDeim(imageData);

    const { inputWidth, inputHeight } = DEIM_CONFIG;

    // ONNX推論
    const inputTensor = new ort.Tensor('float32', tensor, [
      1,
      3,
      inputHeight,
      inputWidth,
    ]);
    const origSizeTensor = new ort.Tensor(
      'int64',
      BigInt64Array.from([BigInt(inputHeight), BigInt(inputWidth)]),
      [1, 2]
    );

    const feeds: Record<string, ort.Tensor> = {};
    feeds[this.inputNames[0]] = inputTensor;
    feeds[this.inputNames[1]] = origSizeTensor;

    const results = await this.session.run(feeds);

    // 出力テンソルを取得
    const outputs = this.outputNames.map((name) => results[name]);

    // 後処理
    return this.postprocess(outputs, originalWidth, originalHeight);
  }

  /**
   * 後処理: 信頼度フィルタ + 座標スケーリング
   * Python版 deim.py postprocess() に対応
   */
  private postprocess(
    outputs: ort.Tensor[],
    imageWidth: number,
    imageHeight: number
  ): Detection[] {
    const { inputWidth, confThreshold } = DEIM_CONFIG;
    const classes = NDL_CLASS_LIST;

    // outputs: [labels(int64), boxes(float), scores(float), char_count(int64)]
    if (outputs.length !== 4 && outputs.length !== 3) {
      throw new Error(`Unexpected number of outputs: ${outputs.length}`);
    }

    const rawLabels = outputs[0].data;   // BigInt64Array or Int32Array
    const bboxes = outputs[1].data as Float32Array;
    const scores = outputs[2].data as Float32Array;
    const rawCharCounts = outputs.length === 4 ? outputs[3].data : null; // BigInt64Array or null

    // スケール係数
    const scaleX = imageWidth / inputWidth;
    const scaleY = imageHeight / inputWidth; // Python版ではinput_widthで割っている

    const detections: Detection[] = [];

    for (let i = 0; i < scores.length; i++) {
      if (scores[i] <= confThreshold) continue;

      const x1 = Math.round(bboxes[i * 4 + 0] * scaleX);
      const y1 = Math.round(bboxes[i * 4 + 1] * scaleY);
      const x2 = Math.round(bboxes[i * 4 + 2] * scaleX);
      const y2 = Math.round(bboxes[i * 4 + 3] * scaleY);

      // labels は int64(BigInt64Array) の可能性がある
      const rawLabel = rawLabels[i];
      const classIndex = Number(rawLabel) - 1; // 1-indexed → 0-indexed

      const predCharCount = rawCharCounts ? Number(rawCharCounts[i]) : 100;

      detections.push({
        classIndex,
        confidence: scores[i],
        box: [x1, y1, x2, y2],
        predCharCount,
        className: classes[classIndex] || 'unknown',
      });
    }

    return detections;
  }

  /**
   * モデルが初期化済みか
   */
  get isReady(): boolean {
    return this.session !== null;
  }

  /**
   * リソース解放
   */
  async dispose(): Promise<void> {
    if (this.session) {
      await this.session.release();
      this.session = null;
    }
  }
}
