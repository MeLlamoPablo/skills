// Renders scene.html of the folder it sits in, frame by frame: PROJECT=<e2e folder> node render.mjs <out.mp4>
// Stills to check single moments: PROJECT=<e2e folder> node render.mjs x t1,t2,...  (writes still-<t>.png)
import { chromium } from './playwright.mjs';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const here = path.dirname(new URL(import.meta.url).pathname);
const [out, stills] = process.argv.slice(2);
const fps = 60;
const workers = Number(process.env.WORKERS || 6);
const browser = await chromium.launch();
async function open() {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (error) => console.error('scene error:', error.message));
  await page.goto('file://' + here + '/' + (process.env.SCENE || 'scene.html'));
  await page.evaluate(() => window.ready);
  return page;
}
if (stills) {
  const page = await open();
  for (const t of stills.split(',')) {
    await page.evaluate((t) => window.render(t), +t);
    await page.screenshot({ path: `${here}/still-${t}.png` });
  }
} else {
  const duration = await (await open()).evaluate(() => window.duration);
  const total = Math.round(duration * fps);
  const chunk = Math.ceil(total / workers);
  await Promise.all([...Array(workers).keys()].map(async (w) => {
    const page = await open();
    const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', `${here}/part${w}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let f = w * chunk; f < Math.min(total, (w + 1) * chunk); f++) {
      await page.evaluate((t) => window.render(t), f / fps);
      const png = await page.screenshot({ type: 'png' });
      if (!ff.stdin.write(png)) await new Promise((resolve) => ff.stdin.once('drain', resolve));
    }
    ff.stdin.end();
    await new Promise((resolve) => ff.on('close', resolve));
  }));
  fs.writeFileSync(`${here}/parts.txt`, [...Array(workers).keys()].map((w) => `file 'part${w}.mp4'`).join('\n'));
  await new Promise((resolve) => spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${here}/parts.txt`,
    '-c', 'copy', '-movflags', '+faststart', path.resolve(out)], { stdio: 'inherit' }).on('close', resolve));
}
await browser.close();
