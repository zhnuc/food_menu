// Record a clean clip of the real app (no frame, no captions) plus the finger's path.
//   node capture.mjs kitchen
// Output: public/<scene>.mp4 (30 fps, 2x pixels) and public/<scene>.touch.json
// Frames are grabbed as fast as Chrome allows and resampled onto a constant
// 30 fps timeline so the clip is smooth and frame exact.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const scene = process.argv[2] || 'kitchen';
const APP = process.env.APP_URL || 'http://127.0.0.1:8767/';
const W = 390, H = 844, SCALE = 2, FPS = 30;
const work = path.resolve('out', 'capture-' + scene);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
mkdirSync('public', { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
const page = await context.newPage();
await page.goto(APP);
await page.waitForSelector('#navigation button', { timeout: 15000 });
await sleep(1200);

// ---- frame grabber ---------------------------------------------------------
// Chrome's screencast only delivers 1x pixels, so grab 2x screenshots in a loop
// (about 70 per second for a phone-sized page) and resample them to 30 fps later.
const cdp = await context.newCDPSession(page);
const frames = [];
let grabbing = true;
const grabber = (async () => {
  while (grabbing) {
    const before = Date.now() / 1000;
    const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true, optimizeForSpeed: true, clip: { x: 0, y: 0, width: W, height: H, scale: SCALE } });
    frames.push({ ts: (before + Date.now() / 1000) / 2, data: r.data });   // the picture belongs to the middle of the call
  }
})();
await sleep(400);
const T0 = Date.now() / 1000;

// ---- driver ----------------------------------------------------------------
const touch = [];                // {t, x, y, down, show}
const log = (x, y, down, show = true) => touch.push({ t: Date.now() / 1000, x: +x.toFixed(1), y: +y.toFixed(1), down, show });
let pos = { x: W / 2, y: H - 30 };
const ease = t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
async function glide(x, y, ms = 600, down = false) {
  const steps = Math.max(2, Math.round(ms / 16)), from = pos;
  for (let i = 1; i <= steps; i++) {
    const e = ease(i / steps), px = from.x + (x - from.x) * e, py = from.y + (y - from.y) * e;
    await page.mouse.move(px, py); log(px, py, down); await sleep(ms / steps);
  }
  pos = { x, y };
}
const center = sel => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
async function tapAt(x, y) {
  await glide(x, y, 650);
  log(x, y, true); await page.mouse.down(); await sleep(150);
  await page.mouse.up(); log(x, y, false); await sleep(200);
}
const tapEl = async sel => { const [x, y] = await center(sel); await tapAt(x, y); };
async function drag(a, b, ms = 800) {
  await glide(a[0], a[1], 500);
  log(a[0], a[1], true); await page.mouse.down(); await sleep(120);
  await glide(b[0], b[1], ms, true);
  await page.mouse.up(); log(b[0], b[1], false); await sleep(250);
}
const hideFinger = () => log(pos.x, pos.y, false, false);

// ---- scenes ----------------------------------------------------------------
const scenes = {
  async kitchen() {
    await sleep(600);
    await tapEl('#navigation [data-page="kitchen"]');
    await sleep(900);
    await drag([300, 420], [70, 420], 850);     // to the next storage space
    await sleep(1300);
    await drag([70, 420], [300, 420], 850);     // and back
    await sleep(900);
    hideFinger();
    await sleep(500);
  },
};
await scenes[scene]();
const T1 = Date.now() / 1000;

grabbing = false;
await grabber;
await browser.close();

// ---- build a constant-fps clip ----------------------------------------------
if (!frames.length) throw Error('no frames captured');
const first = T0 - 0.4;
const offset = 0;
const length = T1 - T0 + 0.4;
const count = Math.floor(length * FPS);
let k = 0;
for (let i = 0; i < count; i++) {
  const t = i / FPS;
  while (k + 1 < frames.length && frames[k + 1].ts - first <= t) k++;
  writeFileSync(path.join(work, String(i).padStart(5, '0') + '.jpg'), Buffer.from(frames[k].data, 'base64'));
}
const ffmpeg = spawnSync(path.resolve('..', '.venv/Scripts/python.exe'), ['-X', 'utf8', '-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }).stdout.trim();
const out = path.resolve('public', `${scene}.mp4`);
const r = spawnSync(ffmpeg, ['-y', '-framerate', String(FPS), '-i', path.join(work, '%05d.jpg'), '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { encoding: 'utf8' });
if (r.status !== 0) throw Error(r.stderr.slice(-500));
const t0 = T0 - 0.4;
writeFileSync(path.resolve('public', `${scene}.touch.json`), JSON.stringify({ fps: FPS, width: W, height: H, duration: length, events: touch.map(e => ({ ...e, t: +(e.t - t0).toFixed(3) })) }));
rmSync(work, { recursive: true, force: true });
console.log(`wrote ${out}: ${count} frames from ${frames.length} screenshots, ${touch.length} touch events, ${length.toFixed(1)}s (clock offset ${offset.toFixed(3)}s)`);
