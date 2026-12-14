// Prints the camera keyframes and the largest per-frame camera jump: PROJECT=<e2e folder> node keys.mjs
import { chromium } from './playwright.mjs';
import path from 'path';

const here = path.dirname(new URL(import.meta.url).pathname);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (error) => console.log('scene error:', error.message));
await page.goto('file://' + here + '/scene.html');
await page.evaluate(() => window.ready);
console.log(await page.evaluate(() => {
  let maxStep = 0;
  let previous = camera(0);
  for (let t = 1 / 60; t < duration - 1; t += 1 / 60) {
    const c = camera(t);
    maxStep = Math.max(maxStep, Math.hypot(c.x - previous.x, c.y - previous.y));
    previous = c;
  }
  return { duration, maxStep, keys: cameraKeys.map((k) => [k.t.toFixed(2), Math.round(k.x), Math.round(k.y), k.zoom.toFixed(2)].join(' ')) };
}));
await browser.close();
