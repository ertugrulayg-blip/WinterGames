// QA smoke test: runs every sport with 4 CPU players at high time-scale in headless Chromium.
// Usage: node tests/smoke.mjs [sportId,...] [--ts=8] [--shots]
// Requires a static server on :8123 (see tests/serve.sh) – or set BASE_URL.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:8123/index.html';
const args = process.argv.slice(2);
const ts = parseFloat((args.find((a) => a.startsWith('--ts=')) || '--ts=8').slice(5));
const shots = args.includes('--shots');
const outDir = process.env.SHOT_DIR || 'tests/out';
const ALL = ['alpine', 'speedskating', 'skijump', 'curling', 'sbx', 'luge', 'figure', 'xc', 'skeleton', 'halfpipe', 'bobsleigh', 'biathlon', 'shorttrack', 'nordic', 'skimo', 'hockey'];
const only = args.find((a) => !a.startsWith('--'));
const list = only ? only.split(',') : ALL;
if (shots) fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = [];
for (const id of list) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  const t0 = Date.now();
  await page.goto(`${BASE}?auto=1&sport=${id}&ts=${ts}`);
  let state = null;
  let shotTaken = 0;
  const limit = 240000;
  while (Date.now() - t0 < limit) {
    await page.waitForTimeout(1000);
    state = await page.evaluate(() => ({ ...window.__qa, log: undefined }));
    if (shots && state.state === 'play' && shotTaken < 2 && state.simTime > (shotTaken + 1) * 12) {
      await page.screenshot({ path: path.join(outDir, `${id}-${shotTaken}.png`) });
      shotTaken++;
    }
    if (state.results.length || state.errors.length > 5) break;
  }
  const res = state.results[0];
  const row = {
    id,
    ok: !!res && state.errors.length === 0 && consoleErrors.length === 0,
    simTime: res ? +res.simTime.toFixed(1) : null,
    maxViews: res ? res.maxViews : state.maxViews,
    results: res ? res.rows.map((r) => `${r.place + 1}:${r.ids.join('&')} ${r.text}`).join(' | ') : 'NO RESULT',
    errors: [...state.errors, ...consoleErrors].slice(0, 5),
    wall: Math.round((Date.now() - t0) / 1000),
  };
  report.push(row);
  console.log(`${row.ok ? 'PASS' : 'FAIL'} ${id} sim=${row.simTime}s views<=${row.maxViews} wall=${row.wall}s :: ${row.results}`);
  for (const e of row.errors) console.log('   ERR', e.slice(0, 400));
  await page.close();
}
await browser.close();
fs.mkdirSync('tests/out', { recursive: true });
fs.writeFileSync('tests/out/report.json', JSON.stringify(report, null, 2));
process.exit(report.every((r) => r.ok) ? 0 : 1);
