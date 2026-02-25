/**
 * OCRパイプライン統括
 * Python版 ocr.py に対応
 */

import { DEIM } from './deim';
import { PARSeq } from './parseq';
import { convertToXmlString, detectionsToResultObj } from './ndl-parser';
import { evalXml, getOrderedLines } from './reading-order';
import { cropImageData } from './preprocess';
import { NDL_CLASS_LIST, PARSEQ_CONFIG, CASCADE_CONFIG, MODEL_FILES } from './config';
import type {
  Detection,
  ModelConfig,
  OCRResult,
  OCRLineResult,
  OCRJsonResult,
  RecogLine,
} from './types';

export type ProgressCallback = (stage: string, progress: number) => void;

export class OCRPipeline {
  private deim: DEIM;
  private parseq30: PARSeq | null = null;
  private parseq50: PARSeq | null = null;
  private parseq100: PARSeq | null = null;
  private modelConfig: ModelConfig;

  constructor(modelConfig: ModelConfig) {
    this.deim = new DEIM();
    this.modelConfig = modelConfig;
  }

  /**
   * DEIMモデルを初期化（必須、最初に呼ぶ）
   */
  async initDeim(onProgress?: (progress: number) => void): Promise<void> {
    await this.deim.init(this.modelConfig.deimUrl, onProgress);
  }

  /**
   * PARSeqモデルを段階的にロード
   */
  private async ensureParseq30(
    onProgress?: (progress: number) => void
  ): Promise<void> {
    if (this.parseq30) return;
    const { inputWidth, inputHeight } = PARSEQ_CONFIG.model30;
    this.parseq30 = new PARSeq(inputWidth, inputHeight);
    await this.parseq30.init(this.modelConfig.parseq30Url, onProgress);
  }

  private async ensureParseq50(
    onProgress?: (progress: number) => void
  ): Promise<void> {
    if (this.parseq50) return;
    const { inputWidth, inputHeight } = PARSEQ_CONFIG.model50;
    this.parseq50 = new PARSeq(inputWidth, inputHeight);
    await this.parseq50.init(this.modelConfig.parseq50Url, onProgress);
  }

  private async ensureParseq100(
    onProgress?: (progress: number) => void
  ): Promise<void> {
    if (this.parseq100) return;
    const { inputWidth, inputHeight } = PARSEQ_CONFIG.model100;
    this.parseq100 = new PARSeq(inputWidth, inputHeight);
    await this.parseq100.init(this.modelConfig.parseq100Url, onProgress);
  }

  /**
   * OCR処理を実行
   */
  async process(
    imageData: ImageData,
    fileName: string,
    onProgress?: ProgressCallback
  ): Promise<OCRResult> {
    const imgW = imageData.width;
    const imgH = imageData.height;

    // Step 1: レイアウト検出
    onProgress?.('レイアウト検出中...', 0.1);
    const detections = await this.deim.detect(imageData);
    onProgress?.('レイアウト検出完了', 0.2);

    // Step 2: XML構造化
    onProgress?.('構造解析中...', 0.25);
    const classes = NDL_CLASS_LIST;
    const resultObj = detectionsToResultObj(detections);
    const rawXml = convertToXmlString(imgW, imgH, fileName, classes, resultObj);
    const wrappedXml = '<OCRDATASET>' + rawXml + '</OCRDATASET>';

    // Step 3: 読み順決定
    onProgress?.('読み順決定中...', 0.3);
    const orderedXml = evalXml(wrappedXml);

    // Step 4: 行画像の切り出しと認識
    const orderedLines = getOrderedLines(orderedXml);
    const totalLines = orderedLines.length;

    if (totalLines === 0) {
      return {
        text: '',
        xmlStr: orderedXml,
        jsonObj: {
          contents: [[]],
          imginfo: { img_width: imgW, img_height: imgH, img_name: fileName },
        },
        lines: [],
      };
    }

    // 行画像を切り出し
    const allLineObjs: RecogLine[] = [];
    for (let idx = 0; idx < orderedLines.length; idx++) {
      const line = orderedLines[idx];
      const { x, y, width, height, predCharCount } = line;

      // 境界チェック
      const safeX = Math.max(0, Math.min(x, imgW - 1));
      const safeY = Math.max(0, Math.min(y, imgH - 1));
      const safeW = Math.min(width, imgW - safeX);
      const safeH = Math.min(height, imgH - safeY);

      let lineImageData: ImageData | null = null;
      if (safeW > 0 && safeH > 0) {
        lineImageData = cropImageData(imageData, safeX, safeY, safeW, safeH);
      }

      allLineObjs.push({
        imageData: lineImageData,
        idx,
        predCharCount,
        predStr: '',
      });
    }

    // Step 5: カスケード文字認識
    onProgress?.('文字認識中...', 0.35);
    const resultTexts = await this.processCascade(
      allLineObjs,
      (progress) => {
        onProgress?.('文字認識中...', 0.35 + progress * 0.6);
      }
    );

    // Step 6: 結果組み立て
    onProgress?.('結果を整理中...', 0.95);

    let tateLineCount = 0;
    const jsonLines: OCRLineResult[] = [];

    for (let idx = 0; idx < orderedLines.length; idx++) {
      const line = orderedLines[idx];
      const text = resultTexts[idx] || '';
      const { x, y, width, height } = line;

      if (height > width) tateLineCount++;

      jsonLines.push({
        boundingBox: [
          [x, y],
          [x, y + height],
          [x + width, y],
          [x + width, y + height],
        ],
        id: idx,
        isVertical: height > width,
        text,
        isTextline: true,
        confidence: 0,
      });
    }

    // テキスト結合（縦書きが50%以上なら反転）
    let textList = resultTexts;
    if (tateLineCount / totalLines > 0.5) {
      textList = [...textList].reverse();
    }

    const fullText = textList.join('\n');

    const jsonObj: OCRJsonResult = {
      contents: [jsonLines],
      imginfo: {
        img_width: imgW,
        img_height: imgH,
        img_name: fileName,
      },
    };

    onProgress?.('完了', 1.0);

    return {
      text: fullText,
      xmlStr: orderedXml,
      jsonObj,
      lines: jsonLines,
    };
  }

  /**
   * カスケード文字認識
   * Python版 process_cascade() に対応
   */
  private async processCascade(
    allLineObjs: RecogLine[],
    onProgress?: (progress: number) => void
  ): Promise<string[]> {
    const { cascade30, cascade50, fallback30to50, fallback50to100 } =
      CASCADE_CONFIG;

    // 分類
    const target30: RecogLine[] = [];
    const target50: RecogLine[] = [];
    const target100: RecogLine[] = [];

    for (const lineObj of allLineObjs) {
      if (lineObj.predCharCount === cascade30) {
        target30.push(lineObj);
      } else if (lineObj.predCharCount === cascade50) {
        target50.push(lineObj);
      } else {
        target100.push(lineObj);
      }
    }

    const totalLines = allLineObjs.length;
    let processedCount = 0;

    // 30文字モデルで処理
    if (target30.length > 0) {
      await this.ensureParseq30();
      for (const lineObj of target30) {
        if (lineObj.imageData) {
          const text = await this.parseq30!.read(lineObj.imageData);
          if (text.length >= fallback30to50) {
            target50.push(lineObj); // フォールバック（最終モデルでカウント）
          } else {
            lineObj.predStr = text;
            processedCount++;
            onProgress?.(processedCount / totalLines);
          }
        } else {
          processedCount++;
          onProgress?.(processedCount / totalLines);
        }
      }
    }

    // 50文字モデルで処理
    if (target50.length > 0) {
      await this.ensureParseq50();
      for (const lineObj of target50) {
        if (lineObj.imageData) {
          const text = await this.parseq50!.read(lineObj.imageData);
          if (text.length >= fallback50to100) {
            target100.push(lineObj); // フォールバック（最終モデルでカウント）
          } else {
            lineObj.predStr = text;
            processedCount++;
            onProgress?.(processedCount / totalLines);
          }
        } else {
          processedCount++;
          onProgress?.(processedCount / totalLines);
        }
      }
    }

    // 100文字モデルで処理
    if (target100.length > 0) {
      await this.ensureParseq100();
      for (const lineObj of target100) {
        if (lineObj.imageData) {
          lineObj.predStr = await this.parseq100!.read(lineObj.imageData);
        }
        processedCount++;
        onProgress?.(processedCount / totalLines);
      }
    }

    // idx順にソートして結果を返す
    const sorted = [...allLineObjs].sort((a, b) => a.idx - b.idx);
    return sorted.map((l) => l.predStr);
  }

  /**
   * リソース解放
   */
  async dispose(): Promise<void> {
    await this.deim.dispose();
    await this.parseq30?.dispose();
    await this.parseq50?.dispose();
    await this.parseq100?.dispose();
  }
}
