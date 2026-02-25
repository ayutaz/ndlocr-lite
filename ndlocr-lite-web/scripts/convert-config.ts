/**
 * YAML→JSON変換スクリプト（参照用）
 *
 * ndl.yaml と NDLmoji.yaml の内容は src/core/config.ts に直接埋め込み済み。
 * 設定ファイルが更新された場合、このスクリプトで再変換可能。
 *
 * Usage: npx tsx scripts/convert-config.ts
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const SRC_DIR = resolve(__dirname, '../../src/config');

// ndl.yaml の読み込み（簡易パーサー）
function parseNdlYaml(content: string): Record<number, string> {
  const result: Record<number, string> = {};
  const lines = content.split('\n');
  for (const line of lines) {
    const match = line.match(/^\s*(\d+):\s*(\S+)/);
    if (match) {
      result[parseInt(match[1])] = match[2];
    }
  }
  return result;
}

// NDLmoji.yaml の charset_train 抽出
function parseCharsetYaml(content: string): string {
  const match = content.match(/charset_train:\s*"([^]*)"/);
  if (match) {
    return match[1];
  }
  // フォールバック: charset_train: の後の文字列を取得
  const lines = content.split('\n');
  for (const line of lines) {
    if (line.includes('charset_train:')) {
      const idx = line.indexOf('"');
      if (idx >= 0) {
        return line.slice(idx + 1, line.lastIndexOf('"'));
      }
    }
  }
  throw new Error('charset_train not found');
}

try {
  const ndlContent = readFileSync(resolve(SRC_DIR, 'ndl.yaml'), 'utf-8');
  const classes = parseNdlYaml(ndlContent);
  console.log('NDL Classes:', JSON.stringify(classes, null, 2));

  const mojiContent = readFileSync(resolve(SRC_DIR, 'NDLmoji.yaml'), 'utf-8');
  const charset = parseCharsetYaml(mojiContent);
  console.log(`Charset length: ${[...charset].length}`);

  // JSON出力（必要なら）
  writeFileSync(
    resolve(__dirname, '../public/ndl-classes.json'),
    JSON.stringify(classes, null, 2)
  );
  console.log('Done.');
} catch (e) {
  console.error('Error:', e);
}
