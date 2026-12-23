// Records screenshots and a short demo clip of the studio preview (#studio-preview)
// for build-in-public posts. Run from the repo root after `pnpm nx build web` and
// `scripts/studio-artifact.sh`:
//   pnpm exec playwright install chromium
//   node scripts/studio-media.mjs
// Output: docs/media/studio-*.png and a raw .webm in /tmp/studio-media (trim it with ffmpeg).
// WebGL runs on SwiftShader, so no GPU is needed.
import { createRequire } from 'node:module';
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

fs.mkdirSync('/tmp/studio-media', { recursive: true });
// Never hang a CI job: give up after 3 minutes whatever happens.
setTimeout(() => {
  console.error('studio-media: timed out');
  process.exit(1);
}, 180_000).unref();

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: '/tmp/studio-media', size: { width: 1280, height: 720 } },
});
const page = await ctx.newPage();
const videoStart = Date.now();
await page.goto('http://127.0.0.1:8811/#studio-preview');
await page.waitForTimeout(15000);
await page.screenshot({ path: path.join(out, 'studio-overview.png') });
// Where the tour starts in the recording (4 s of overview first), so the clip can be cut there.
fs.writeFileSync(
  '/tmp/studio-media/start.txt',
  String(Math.max(0, (Date.now() - videoStart) / 1000 - 4).toFixed(1)),
);
for (const floor of ['1', '0', '3']) {
  try {
    await page
      .getByRole('button', { name: new RegExp(`^Floor ${floor},`) })
      .first()
      .click({ timeout: 20_000 });
    await page.waitForTimeout(6000);
    // Crop off the project card on the right, which shows sample text in preview mode.
    await page.screenshot({
      path: path.join(out, `studio-floor${floor}.png`),
      clip: { x: 0, y: 0, width: 940, height: 720 },
    });
  } catch (error) {
    console.error(`studio-media: floor ${floor} skipped: ${error}`);
  }
}
await ctx.close();
await browser.close();
server.close();
