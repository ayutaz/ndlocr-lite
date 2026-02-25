/**
 * PARSeq文字認識ラッパー
 * Python版 parseq.py に対応
 */

import * as ort from 'onnxruntime-web';
import { getCharList } from './config';
import { preprocessForParseq } from './preprocess';

export class PARSeq {
  private session: ort.InferenceSession | null = null;
  private inputNames: string[] = [];
  private outputNames: string[] = [];
  private inputWidth: number;
  private inputHeight: number;
  private charList: string[];

  constructor(inputWidth: number, inputHeight: number) {
    this.inputWidth = inputWidth;
    this.inputHeight = inputHeight;
    this.charList = getCharList();
  }

  /**
   * ONNXモデルをロードしてセッションを作成
   */
  async init(
    modelUrl: string,
    onProgress?: (progress: number) => void
  ): Promise<void> {
    const modelData = await this.fetchWithProgress(modelUrl, onProgress);

    this.session = await ort.InferenceSession.create(modelData, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    });

    this.inputNames = [...this.session.inputNames];
    this.outputNames = [...this.session.outputNames];
  }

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
   * 文字認識を実行
   * @param imageData 行画像のImageData
   * @returns 認識されたテキスト
   */
  async read(imageData: ImageData): Promise<string> {
    if (!this.session) {
      throw new Error('PARSeq model not initialized. Call init() first.');
    }

    // 前処理
    const tensor = preprocessForParseq(
      imageData,
      this.inputWidth,
      this.inputHeight
    );

    // ONNX推論
    const inputTensor = new ort.Tensor('float32', tensor, [
      1,
      3,
      this.inputHeight,
      this.inputWidth,
    ]);

    const feeds: Record<string, ort.Tensor> = {};
    feeds[this.inputNames[0]] = inputTensor;

    const results = await this.session.run(feeds);
    const output = results[this.outputNames[0]];

    // 後処理: argmax → 文字デコード
    return this.decode(output);
  }

  /**
   * モデル出力をテキストにデコード
   * Python版 parseq.py read() の後処理に対応
   */
  private decode(output: ort.Tensor): string {
    const data = output.data as Float32Array;
    const dims = output.dims; // [1, seqLen, vocabSize]
    const seqLen = dims[1] as number;
    const vocabSize = dims[2] as number;

    // argmax for each position
    const indices: number[] = [];
    for (let t = 0; t < seqLen; t++) {
      let maxVal = -Infinity;
      let maxIdx = 0;
      for (let v = 0; v < vocabSize; v++) {
        const val = data[t * vocabSize + v];
        if (val > maxVal) {
          maxVal = val;
          maxIdx = v;
        }
      }
      indices.push(maxIdx);
    }

    // EOS(0)までの文字をデコード
    const result: string[] = [];
    for (const idx of indices) {
      if (idx === 0) break; // EOS
      if (idx - 1 >= 0 && idx - 1 < this.charList.length) {
        result.push(this.charList[idx - 1]);
      }
    }
    return result.join('');
  }

  get isReady(): boolean {
    return this.session !== null;
  }

  async dispose(): Promise<void> {
    if (this.session) {
      await this.session.release();
      this.session = null;
    }
  }
}
