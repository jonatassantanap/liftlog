// Renders public/favicon.svg to the PNG icons the PWA manifest needs.
// Usage: node scripts/gen-icons.mjs  (uses the preinstalled Playwright Chromium)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const targets = [
  { file: 'pwa-192.png', size: 192, pad: 0, rounded: true },
  { file: 'pwa-512.png', size: 512, pad: 0, rounded: true },
  { file: 'apple-touch-icon.png', size: 180, pad: 0, rounded: false },
  { file: 'pwa-maskable-512.png', size: 512, pad: 0.18, rounded: false },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  const inner = t.rounded ? svg : svg.replace('rx="112"', 'rx="0"');
  const padPx = Math.round(t.size * t.pad);
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(
    `<body style="margin:0;background:#09090b;display:grid;place-items:center;width:${t.size}px;height:${t.size}px">
       <div style="width:${t.size - padPx * 2}px;height:${t.size - padPx * 2}px">${inner.replace('<svg', '<svg width="100%" height="100%"')}</div>
     </body>`,
  );
  await page.screenshot({ path: new URL(`../public/${t.file}`, import.meta.url).pathname, omitBackground: t.rounded });
  console.log('wrote', t.file);
}
await browser.close();
