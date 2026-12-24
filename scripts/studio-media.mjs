// Films a short tour of the studio preview (#studio-preview) and takes screenshots,
// for build-in-public posts. Run from the repo root after `pnpm nx build web`:
//   pnpm exec playwright install chromium
//   node scripts/studio-media.mjs
// Output: docs/media/studio-*.png and /tmp/studio-media/studio-silent.mp4 (add music
// with PostPilot: python -m app.music). Needs ffmpeg.
//
// The page's clock is stepped by hand and each frame is captured, so the clip is
// smooth at FPS frames a second however slow the machine is. WebGL runs on
// SwiftShader, so no GPU is needed.
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(path.resolve('package.json'));
const { chromium } = require('@playwright/test');

const root = path.resolve('dist/apps/web/browser');
const out = path.resolve('docs/media');
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

// Serves the artifact build; models ship as base64 text, so .glb requests are decoded on the fly.
const server = http
  .createServer((req, res) => {
    let p = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(root, path.normalize(p));
    if (!file.startsWith(root)) {
      res.writeHead(403);
      return res.end();
    }
    if (!fs.existsSync(file) && fs.existsSync(file + '.b64.txt')) {
      res.writeHead(200, { 'content-type': 'model/gltf-binary' });
      return res.end(Buffer.from(fs.readFileSync(file + '.b64.txt', 'utf8'), 'base64'));
    }
    if (!fs.existsSync(file)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(8811);

const tmp = '/tmp/studio-media';
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(path.join(tmp, 'frames'), { recursive: true });
// Never hang a CI job: give up after 25 minutes whatever happens.
setTimeout(() => {
  console.error('studio-media: timed out');
  process.exit(1);
}, 25 * 60_000).unref();

const FPS = 20;
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.clock.install();
// Run animation frames only when asked, so each captured frame costs one render
// (the stepped clock alone would fire several per frame).
await page.addInitScript(() => {
  let queue = new Map();
  let next = 1;
  window.requestAnimationFrame = (cb) => {
    queue.set(next, cb);
    return next++;
  };
  window.cancelAnimationFrame = (id) => queue.delete(id);
  window.__studioStep = () => {
    const due = queue;
    queue = new Map();
    const now = performance.now();
    for (const cb of due.values()) cb(now);
  };
});
await page.goto('http://127.0.0.1:8811/#studio-preview');
// The project card shows sample text in preview mode: keep it out of the shots.
await page.addStyleTag({
  content: '.hf-s-project, .hf-s-reopen, .hf-s-hint { display: none !important; }',
});
// Let the models load: real time for the network, page time for the app.
for (let i = 0; i < 60; i++) {
  await page.clock.runFor(200);
  await page.evaluate(() => window.__studioStep());
  await page.waitForTimeout(150);
}

let frames = 0;
/** Advances the page by one frame and keeps it . */
const frame = async () => {
  await page.clock.runFor(1000 / FPS);
  await page.evaluate(() => window.__studioStep());
  const name = path.join(tmp, 'frames', `${String(frames++).padStart(5, '0')}.jpg`);
  await page.screenshot({
    path: name,
    type: 'jpeg',
    quality: 88,
  });
};
const hold = async (seconds) => {
  for (let i = 0; i < seconds * FPS; i++) await frame();
};
/** Clicks a button without Playwright's waits, which rely on the stopped clock. */
const press = (pattern) =>
  page.evaluate((source) => {
    const re = new RegExp(source);
    const button = [...document.querySelectorAll('button')].find((b) =>
      re.test(b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''),
    );
    button?.click();
    return button !== undefined;
  }, pattern);
/** Drags across the view while frames roll, to turn the camera smoothly. */
const sweep = async (dx, seconds) => {
  const steps = Math.round(seconds * FPS);
  await page.mouse.move(480, 300);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(480 + (dx * i) / steps, 300);
    await frame();
  }
  await page.mouse.up();
};

// 1. The whole building, turning slowly by itself.
await hold(4);
await page.screenshot({ path: path.join(out, 'studio-overview.png') });

// 2. Every floor, bottom to top, with a slow turn on each.
for (let floor = 0; floor < 8; floor++) {
  if (!(await press(`^Floor ${floor},`))) continue;
  await hold(1.4);
  await page.screenshot({
    path: path.join(out, `studio-floor${floor}.png`),
  });
  await sweep(floor % 2 === 0 ? 140 : -140, 1.8);
  console.log(`studio-media: floor ${floor} done (${frames} frames)`);
}

// 3. Closer on the Roblox floor: zoom in among the desks, then back out to the building.
if (await press('^Floor 1,')) {
  await hold(1.2);
  await page.mouse.move(480, 300);
  for (let i = 0; i < 2.5 * FPS; i++) {
    await page.mouse.wheel(0, -14);
    await frame();
  }
  await sweep(-180, 2.5);
  await press('^Whole building$');
  await hold(3.5);
}
await browser.close();
server.close();

const made = spawnSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-y',
    '-framerate',
    String(FPS),
    '-i',
    path.join(tmp, 'frames', '%05d.jpg'),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '21',
    '-pix_fmt',
    'yuv420p',
    path.join(tmp, 'studio-silent.mp4'),
  ],
  { stdio: 'inherit' },
);
if (made.status !== 0) process.exit(1);
console.log(`studio-media: ${frames} frames, ${(frames / FPS).toFixed(1)} s`);
