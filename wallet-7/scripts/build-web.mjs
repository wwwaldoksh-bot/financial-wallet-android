#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'web-src');
const outPath = path.join(root, 'app/src/main/assets/htmlapp/root/index.html');

const template = fs.readFileSync(path.join(srcDir, 'template.html'), 'utf8');
const css = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8');
const coreJs = fs.readFileSync(path.join(srcDir, 'core.js'), 'utf8');
const exportJs = fs.readFileSync(path.join(srcDir, 'export.js'), 'utf8');
const appJs = fs.readFileSync(path.join(srcDir, 'app.js'), 'utf8');

const bundle = template
  .replace('/*__STYLES__*/', () => css.trim())
  .replace('/*__SCRIPTS__*/', () => [coreJs.trim(), exportJs.trim(), appJs.trim()].join('\n\n'));

if (process.argv.includes('--check')) {
  const existing = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : '';
  if (existing !== bundle) {
    console.error('FAIL: index.html is out of sync with web-src/. Run: node scripts/build-web.mjs');
    process.exit(1);
  }
  console.log('OK: index.html matches web-src/ (' + Buffer.byteLength(bundle, 'utf8') + ' bytes)');
  process.exit(0);
}

fs.writeFileSync(outPath, bundle, 'utf8');
console.log('Built', path.relative(root, outPath), '(' + Buffer.byteLength(bundle, 'utf8') + ' bytes)');
