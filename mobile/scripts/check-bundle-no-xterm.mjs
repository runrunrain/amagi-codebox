#!/usr/bin/env node
// The remote workspace hosts a web page. Terminal emulation lives in the harness page bundle.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const distDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const failures = [];

if (!existsSync(distDir)) {
  console.error(`[xterm-bundle] dist 不存在：${distDir}（请先 npm run build）`);
  process.exit(1);
}

const html = readFileSync(join(distDir, 'index.html'), 'utf8');
const assetsDir = join(distDir, 'assets');
const assets = readdirSync(assetsDir);
for (const asset of assets) {
  if (/xterm/i.test(asset) || (asset.endsWith('.js') && /@xterm\/xterm|xterm-viewport/i.test(readFileSync(join(assetsDir, asset), 'utf8')))) {
    failures.push(`远程移动端包含独立终端资源 ${asset}`);
  }
}
if (!/<script[^>]*src=/.test(html)) failures.push('缺少移动端页面入口');
if (failures.length > 0) {
  console.error('[xterm-bundle] FAIL');
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log('[xterm-bundle] PASS');
