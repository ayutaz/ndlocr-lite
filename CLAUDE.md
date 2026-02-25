# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

NDLOCR-Liteは国立国会図書館（NDL）が開発した軽量OCRアプリケーション。GPU不要でCPUのみで動作し、書籍・雑誌の文字認識を行う。デスクトップGUI（Flet）とCLIの両方を提供する。

ライセンス: CC BY 4.0

## 開発環境セットアップ

```bash
# Python 3.10以上が必要
pip install -r requirements.txt

# またはuvを使用
uv tool install .
```

## よく使うコマンド

### CLI実行
```bash
# ディレクトリ内の全画像を処理
cd src
python ocr.py --sourcedir <画像ディレクトリ> --output <出力先>

# 単一画像を処理
python ocr.py --sourceimg <画像ファイル> --output <出力先>

# 検出領域を可視化（青枠表示）
python ocr.py --sourceimg <画像> --output <出力先> --viz True

# GPU使用（ベータ）
python ocr.py --sourceimg <画像> --output <出力先> --device cuda
```

### GUI実行
```bash
cd ndlocr-lite-gui
flet run .
```

### ビルド（デスクトップアプリ）
```bash
cd ndlocr-lite-gui
flet build windows   # Windows
flet build macos     # macOS
flet build linux     # Linux
```

CI/CDは`.github/workflows/build-flet-cross.yml`でタグプッシュ時にクロスプラットフォームビルドを実行。Python 3.12 + Flutter 3.27.4を使用。

## テスト

専用のテストフレームワークは未導入。手動でCLI/GUIを実行して検証する。

## アーキテクチャ

### OCRパイプライン（3段階）

```
入力画像 → レイアウト検出(DEIM) → XML構造化(ndl_parser) → 読み順決定(XY-Cut) → カスケード文字認識(PARSeq) → 出力(XML/JSON/TXT)
```

1. **レイアウト検出** (`src/deim.py`): DEIMv2-Sモデル（ONNX）で17種類の領域を検出（テキストブロック、本文行、キャプション、図、表など）
2. **XML構造化・読み順** (`src/ndl_parser.py` + `src/reading_order/`): 検出結果をXML化し、XY-Cutアルゴリズムで読み順を決定。縦書き検出（50%以上の行が縦書きなら読み順を反転）
3. **カスケード文字認識** (`src/ocr.py::process_cascade` + `src/parseq.py`): 行の予測文字数に応じて3段階のPARSeqモデルを使い分け
   - 30文字以下 → `parseq-...-30-...onnx`（入力幅256）
   - 50文字以下 → `parseq-...-50-...onnx`（入力幅384）
   - 100文字以下 → `parseq-...-100-...onnx`（入力幅768）

### 主要ディレクトリ構成

| ディレクトリ | 役割 |
|---|---|
| `src/` | OCRエンジン本体（CLI含む） |
| `src/model/` | 事前学習済みONNXモデル（約147MB） |
| `src/config/` | レイアウトクラス定義(`ndl.yaml`)、文字セット(`NDLmoji.yaml`) |
| `src/reading_order/` | 読み順決定モジュール（XY-Cut、並べ替え、割り注処理） |
| `ndlocr-lite-gui/` | Fletベースのデスクトップアプリ |
| `train/` | モデル学習コード（DEIMv2、PARSeq） |

### 主要ファイル

- `src/ocr.py` — CLIエントリポイント。パイプライン全体を統括。`pyproject.toml`で`ndlocr-lite = "ocr:main"`として登録
- `src/deim.py` — `DEIM`クラス。ONNXモデルのロード・前処理（パディング→リサイズ→正規化）・後処理（信頼度フィルタ、座標スケーリング）
- `src/parseq.py` — `PARSEQ`クラス。文字認識ONNXモデルのラッパー
- `src/ndl_parser.py` — 検出結果→XML変換、NDLLine/NDLTextblock/NDLPage等のデータクラス、TEI XML対応
- `src/tablerecog.py` — 表構造認識、セル内容抽出、HTMLテーブル生成
- `ndlocr-lite-gui/main.py` — GUI本体（Flet）。画像選択、スクリーンキャプチャ、バッチ処理、PDF対応

### 設計上の注意点

- **パス制約**: 半角英数字パスのみ対応（全角文字パスは不可）
- **並列推論**: `ThreadPoolExecutor`でモデル推論を並列化
- **ONNX最適化**: グラフ最適化レベル設定、CPUスレッド数制御（`intra_op_num_threads`, `inter_op_num_threads`）
- **GUI多言語対応**: `uicomponent/localelabel.py`で日本語/英語の翻訳文字列を管理
- **Windows DPIスケーリング**: GUI側で`ctypes`を使用したDPI対応処理あり
- **PDF対応**: `pypdfium2`でPDF→画像変換後にOCR処理
