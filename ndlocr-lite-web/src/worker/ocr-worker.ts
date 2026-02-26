/**
 * OCR Web Worker
 * メインスレッドをブロックせずにOCR処理を実行
 */

import * as ort from 'onnxruntime-web';
import { OCRPipeline } from '../core/pipeline';
import type { WorkerRequest, WorkerResponse, ModelConfig } from '../core/types';

// WASM環境設定（InferenceSession.create前に設定する必要がある）
// 1. WASMファイルパスを明示指定（public/に配置済み）
const baseUrl = self.location.origin + import.meta.env.BASE_URL;
ort.env.wasm.wasmPaths = baseUrl;
// 2. シングルスレッドモード（SharedArrayBuffer不要で安定動作）
ort.env.wasm.numThreads = 1;
// 3. SIMDは有効のまま
ort.env.wasm.simd = true;

let pipeline: OCRPipeline | null = null;

function postMsg(msg: WorkerResponse): void {
  self.postMessage(msg);
}

async function handleInit(modelConfig: ModelConfig): Promise<void> {
  try {
    pipeline = new OCRPipeline(modelConfig);

    postMsg({ type: 'init-progress', stage: 'DEIMモデルをロード中...', progress: 0 });
    await pipeline.initDeim((progress) => {
      postMsg({ type: 'init-progress', stage: 'DEIMモデルをロード中...', progress });
    });

    postMsg({ type: 'init-done' });
  } catch (e) {
    postMsg({ type: 'error', message: `初期化エラー: ${(e as Error).message}` });
  }
}

async function handleProcess(
  imageData: ImageData,
  fileName: string
): Promise<void> {
  if (!pipeline) {
    postMsg({ type: 'error', message: 'パイプラインが初期化されていません' });
    return;
  }

  try {
    const result = await pipeline.process(imageData, fileName, (stage, progress) => {
      postMsg({ type: 'progress', stage, progress });
    });

    postMsg({ type: 'result', data: result });
  } catch (e) {
    postMsg({ type: 'error', message: `処理エラー: ${(e as Error).message}` });
  }
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  try {
    const msg = event.data;

    switch (msg.type) {
      case 'init':
        await handleInit(msg.modelConfig);
        break;
      case 'process':
        await handleProcess(msg.imageData, msg.fileName);
        break;
    }
  } catch (e) {
    postMsg({ type: 'error', message: `Worker内部エラー: ${(e as Error).message}` });
  }
};
