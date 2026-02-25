/**
 * NDLOCR-Lite Web - UIロジック
 */

import type {
  WorkerRequest,
  WorkerResponse,
  ModelConfig,
  OCRResult,
  Locale,
} from '../core/types';

// ==============================
// 翻訳
// ==============================

const TRANSLATIONS: Record<string, Record<Locale, string>> = {
  subtitle: {
    ja: 'ブラウザで動作する軽量OCR',
    en: 'Lightweight OCR in your browser',
  },
  init_message: {
    ja: 'モデルをロードして開始します',
    en: 'Load models to start',
  },
  init_btn: { ja: 'モデルをロード', en: 'Load Models' },
  drop_message: {
    ja: '画像をドラッグ&ドロップ、またはクリックして選択',
    en: 'Drag & drop an image, or click to select',
  },
  tab_text: { ja: 'テキスト', en: 'Text' },
  tab_visual: { ja: '可視化', en: 'Visual' },
  tab_json: { ja: 'JSON', en: 'JSON' },
  copy_btn: { ja: 'コピー', en: 'Copy' },
  dl_text: { ja: 'TXT ダウンロード', en: 'Download TXT' },
  dl_json: { ja: 'JSON ダウンロード', en: 'Download JSON' },
  dl_xml: { ja: 'XML ダウンロード', en: 'Download XML' },
  copied: { ja: 'コピーしました', en: 'Copied!' },
  processing: { ja: '処理中...', en: 'Processing...' },
};

let currentLocale: Locale = 'ja';

function t(key: string): string {
  return TRANSLATIONS[key]?.[currentLocale] || key;
}

function updateI18n(): void {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n')!;
    el.textContent = t(key);
  });
}

// ==============================
// DOM要素
// ==============================

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const initPanel = $<HTMLElement>('initPanel');
const initProgress = $<HTMLElement>('initProgress');
const initStatus = $<HTMLElement>('initStatus');
const initBtn = $<HTMLButtonElement>('initBtn');
const processPanel = $<HTMLElement>('processPanel');
const dropZone = $<HTMLElement>('dropZone');
const fileInput = $<HTMLInputElement>('fileInput');
const progressArea = $<HTMLElement>('progressArea');
const ocrProgress = $<HTMLElement>('ocrProgress');
const ocrStatus = $<HTMLElement>('ocrStatus');
const resultArea = $<HTMLElement>('resultArea');
const resultText = $<HTMLTextAreaElement>('resultText');
const resultJson = $<HTMLTextAreaElement>('resultJson');
const vizCanvas = $<HTMLCanvasElement>('vizCanvas');
const copyBtn = $<HTMLButtonElement>('copyBtn');
const dlText = $<HTMLButtonElement>('dlText');
const dlJson = $<HTMLButtonElement>('dlJson');
const dlXml = $<HTMLButtonElement>('dlXml');
const langToggle = $<HTMLButtonElement>('langToggle');

// ==============================
// Worker管理
// ==============================

let worker: Worker | null = null;
let currentResult: OCRResult | null = null;
let currentImageData: ImageData | null = null;

function getModelBaseUrl(): string {
  // baseタグまたは現在のページURLからmodelsディレクトリを導出
  const base = document.baseURI || window.location.origin + '/';
  return new URL('models/', base).href;
}

function getModelConfig(): ModelConfig {
  const baseUrl = getModelBaseUrl();
  return {
    deimUrl: baseUrl + 'deim-s-1024x1024.onnx',
    parseq30Url: baseUrl + 'parseq-ndl-16x256-30-tiny-192epoch-tegaki3.onnx',
    parseq50Url: baseUrl + 'parseq-ndl-16x384-50-tiny-146epoch-tegaki2.onnx',
    parseq100Url: baseUrl + 'parseq-ndl-16x768-100-tiny-165epoch-tegaki2.onnx',
  };
}

function initWorker(): void {
  worker = new Worker(
    new URL('../worker/ocr-worker.ts', import.meta.url),
    { type: 'module' }
  );

  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    handleWorkerMessage(event.data);
  };

  worker.onerror = (event) => {
    console.error('Worker error:', event);
    ocrStatus.textContent = `Error: ${event.message}`;
  };
}

function handleWorkerMessage(msg: WorkerResponse): void {
  switch (msg.type) {
    case 'init-progress':
      initProgress.style.width = `${msg.progress * 100}%`;
      initStatus.textContent = msg.stage;
      break;

    case 'init-done':
      initPanel.style.display = 'none';
      processPanel.style.display = '';
      break;

    case 'progress':
      ocrProgress.style.width = `${msg.progress * 100}%`;
      ocrStatus.textContent = msg.stage;
      break;

    case 'result':
      currentResult = msg.data;
      showResult(msg.data);
      progressArea.style.display = 'none';
      resultArea.style.display = '';
      break;

    case 'error':
      ocrStatus.textContent = msg.message;
      ocrProgress.style.width = '0%';
      // エラー後にユーザーが再試行できるようプログレス表示を隠す
      setTimeout(() => {
        progressArea.style.display = 'none';
      }, 3000);
      break;
  }
}

// ==============================
// 画像処理
// ==============================

function loadImageAsImageData(file: File): Promise<ImageData> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, img.width, img.height);
        resolve(imageData);
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function processFile(file: File): Promise<void> {
  if (!worker) return;

  resultArea.style.display = 'none';
  progressArea.style.display = '';
  ocrProgress.style.width = '0%';
  ocrStatus.textContent = t('processing');

  try {
    const imageData = await loadImageAsImageData(file);
    // 可視化用にImageDataをクローン（postMessageでバッファが転送されるため）
    currentImageData = new ImageData(
      new Uint8ClampedArray(imageData.data),
      imageData.width,
      imageData.height,
    );

    const msg: WorkerRequest = {
      type: 'process',
      imageData,
      fileName: file.name,
    };
    worker.postMessage(msg, [imageData.data.buffer]);
  } catch (e) {
    ocrStatus.textContent = `Error: ${(e as Error).message}`;
  }
}

// ==============================
// 結果表示
// ==============================

function showResult(result: OCRResult): void {
  resultText.value = result.text;
  resultJson.value = JSON.stringify(result.jsonObj, null, 2);

  // 可視化
  if (currentImageData) {
    drawVisualization(currentImageData, result);
  }
}

function drawVisualization(imageData: ImageData, result: OCRResult): void {
  // 元画像を表示してバウンディングボックスを描画
  const canvas = vizCanvas;
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d')!;

  // 画像を描画
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = imageData.width;
  tmpCanvas.height = imageData.height;
  const tmpCtx = tmpCanvas.getContext('2d')!;
  tmpCtx.putImageData(imageData, 0, 0);
  ctx.drawImage(tmpCanvas, 0, 0);

  // バウンディングボックスを描画
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 2;
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#2563eb';

  for (const line of result.lines) {
    const [[x1, y1], , [x2], [, y2]] = line.boundingBox;
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);

    // テキストラベル
    if (line.text) {
      const label = line.text.slice(0, 20) + (line.text.length > 20 ? '...' : '');
      ctx.fillStyle = 'rgba(37, 99, 235, 0.8)';
      ctx.fillRect(x1, y1 - 18, ctx.measureText(label).width + 6, 18);
      ctx.fillStyle = 'white';
      ctx.fillText(label, x1 + 3, y1 - 4);
      ctx.fillStyle = '#2563eb';
    }
  }
}

function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ==============================
// イベントリスナー
// ==============================

// 自動初期化（ページロード時にモデルをロード開始）
initBtn.style.display = 'none';
initWorker();
const config = getModelConfig();
const initMsg: WorkerRequest = { type: 'init', modelConfig: config };
worker!.postMessage(initMsg);

// ファイル選択
dropZone.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', () => {
  if (fileInput.files && fileInput.files[0]) {
    processFile(fileInput.files[0]);
    // 同じファイルを再度選択できるようリセット
    fileInput.value = '';
  }
});

// ドラッグ&ドロップ
dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('dragover');
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer?.files[0]) {
    processFile(e.dataTransfer.files[0]);
  }
});

// タブ切替
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => {
      c.classList.remove('active');
      (c as HTMLElement).style.display = 'none';
    });
    tab.classList.add('active');
    const tabName = tab.getAttribute('data-tab')!;
    const content = document.getElementById(`tab${tabName.charAt(0).toUpperCase() + tabName.slice(1)}`)!;
    content.classList.add('active');
    content.style.display = '';
  });
});

// コピー
copyBtn.addEventListener('click', async () => {
  if (resultText.value) {
    try {
      await navigator.clipboard.writeText(resultText.value);
    } catch {
      // フォールバック: clipboardが使えない環境
      resultText.select();
      document.execCommand('copy');
    }
    copyBtn.textContent = t('copied');
    setTimeout(() => {
      copyBtn.textContent = t('copy_btn');
    }, 1500);
  }
});

// ダウンロード
dlText.addEventListener('click', () => {
  if (currentResult) {
    downloadFile(currentResult.text, 'result.txt', 'text/plain');
  }
});

dlJson.addEventListener('click', () => {
  if (currentResult) {
    downloadFile(
      JSON.stringify(currentResult.jsonObj, null, 2),
      'result.json',
      'application/json'
    );
  }
});

dlXml.addEventListener('click', () => {
  if (currentResult) {
    downloadFile(currentResult.xmlStr, 'result.xml', 'application/xml');
  }
});

// 言語切替
langToggle.addEventListener('click', () => {
  currentLocale = currentLocale === 'ja' ? 'en' : 'ja';
  updateI18n();
});

// Service Worker登録
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Service Workerはビルド後に有効化
    // navigator.serviceWorker.register('/sw.js');
  });
}
