// Gera os ícones PNG a partir dos SVGs usando o Chromium do Playwright.
// Uso: NODE_PATH=$(npm root -g) node scripts/gen-icons.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'public', 'icons');
const jobs = [
  { svg: 'icon.svg', out: 'icon-192.png', size: 192 },
  { svg: 'icon.svg', out: 'icon-512.png', size: 512 },
  { svg: 'icon-maskable.svg', out: 'icon-maskable-512.png', size: 512 },
  { svg: 'icon-maskable.svg', out: 'apple-touch-icon.png', size: 180 },
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const job of jobs) {
    const svg = fs.readFileSync(path.join(dir, job.svg), 'utf8');
    await page.setViewportSize({ width: job.size, height: job.size });
    await page.setContent(
      `<html><body style="margin:0;background:transparent">` +
        svg.replace('<svg ', `<svg width="${job.size}" height="${job.size}" `) +
        `</body></html>`,
    );
    await page.screenshot({ path: path.join(dir, job.out), omitBackground: true, clip: { x: 0, y: 0, width: job.size, height: job.size } });
    console.log('ok', job.out);
  }
  await browser.close();
})();
