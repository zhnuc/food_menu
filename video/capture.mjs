// Record a clean clip of the real app (no frame, no captions) plus the finger's path.
//   node capture.mjs kitchen
// Output: public/<scene>.mp4 (60 fps, 2x pixels) and public/<scene>.touch.json
//
// Frame stepped, not real time: every output frame is one screenshot taken after the
// script has moved its own clock forward by 1/60 s. Slow screenshots can therefore
// never drop frames. CSS animations are paused and advanced by the same step, and
// swipes drive scrollLeft directly with a drag that follows the finger and a settle
// that eases out, which is what a phone does.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const scene = process.argv[2] || 'kitchen';
const APP = process.env.APP_URL || 'http://127.0.0.1:8767/';
const W = 390, H = 844, SCALE = 2, FPS = 60, DT = 1000 / FPS;
const work = path.resolve('out', 'capture-' + scene);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
mkdirSync('public', { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
const page = await context.newPage();
// The page's animation clock: pause every CSS animation/transition when first seen and
// advance it by exactly one step per output frame.
await page.addInitScript(() => {
  window.__tick = dt => {
    for (const a of document.getAnimations()) {
      if (!a.__ours) { a.__ours = true; a.pause(); a.currentTime = dt / 2; }
      else a.currentTime = (a.currentTime || 0) + dt;
      const end = a.effect?.getComputedTiming?.().endTime;
      if (end != null && isFinite(end) && a.currentTime >= end) { try { a.finish(); } catch {} }
    }
  };
});
await page.goto(APP);
await page.waitForSelector('#navigation button', { timeout: 15000 });
await page.waitForTimeout(1200);
const cdp = await context.newCDPSession(page);

// ---- frame machinery ---------------------------------------------------------
let n = 0;
const track = [];
const pad = i => String(i).padStart(5, '0');
async function frame(f) {
  await page.evaluate(dt => window.__tick(dt), DT);
  const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true, optimizeForSpeed: true, clip: { x: 0, y: 0, width: W, height: H, scale: SCALE } });
  writeFileSync(path.join(work, pad(n) + '.jpg'), Buffer.from(r.data, 'base64'));
  track.push({ t: +(n / FPS).toFixed(4), x: +f.x.toFixed(1), y: +f.y.toFixed(1), down: !!f.down, show: f.show !== false });
  n++;
}
const frames = sec => Math.max(1, Math.round(sec * FPS));
const easeInOut = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);
let pos = { x: W - 40, y: H - 120 }, down = false, show = false;
const cur = () => ({ ...pos, down, show });
// Run `sec` seconds of frames; onFrame(p) gets progress 0..1 and may move the finger or the page.
async function run(sec, onFrame) {
  const count = frames(sec);
  for (let i = 1; i <= count; i++) { await onFrame?.(i / count); await frame(cur()); }
}
const hold = sec => run(sec);
async function glide(x, y, sec, ease = easeInOut) {
  const from = { ...pos };
  await run(sec, p => { const e = ease(p); pos = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e }; });
}
// A horizontal swipe of the space carousel: the carousel follows the finger, then
// settles onto the nearest space with an ease-out, as native scrolling would.
async function swipe(from, dx, { drag = 0.45, settle = 0.4 } = {}) {
  show = true; await glide(from[0], from[1], 0.3);
  down = true; await hold(0.07);
  const s = await page.evaluate(() => {
    const t = document.querySelector('.space-carousel'), panels = [...t.children];
    t.style.scrollSnapType = 'none'; t.style.scrollBehavior = 'auto';
    return { left: t.scrollLeft, pitch: panels[1] ? panels[1].offsetLeft - panels[0].offsetLeft : panels[0].offsetWidth, count: panels.length };
  });
  const setLeft = v => page.evaluate(x => { document.querySelector('.space-carousel').scrollLeft = x; }, v);
  await run(drag, async p => { const e = easeInOut(p); pos = { x: from[0] + dx * e, y: from[1] }; await setLeft(s.left - dx * e); });
  down = false;
  const at = s.left - dx, target = Math.max(0, Math.min(s.count - 1, Math.round(at / s.pitch))) * s.pitch;
  await run(settle, async p => { await setLeft(at + (target - at) * easeOut(p)); if (p > 0.4) show = false; });
}

// ---- scenes --------------------------------------------------------------------
const scenes = {
  async kitchen() {
    await page.evaluate(() => document.querySelector('#navigation [data-page="kitchen"]').click());
    await hold(0.4);
    await swipe([300, 420], -230);        // fridge -> cupboard
    await hold(0.55);
    await swipe([80, 420], 230);          // and back
    await hold(0.5);
  },
};
await scenes[scene]();
await browser.close();

// ---- encode ----------------------------------------------------------------------
const ffmpeg = spawnSync(path.resolve('..', '.venv/Scripts/python.exe'), ['-X', 'utf8', '-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }).stdout.trim();
const out = path.resolve('public', `${scene}.mp4`);
const r = spawnSync(ffmpeg, ['-y', '-framerate', String(FPS), '-i', path.join(work, '%05d.jpg'), '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { encoding: 'utf8' });
if (r.status !== 0) throw Error(r.stderr.slice(-500));
writeFileSync(path.resolve('public', `${scene}.touch.json`), JSON.stringify({ fps: FPS, width: W, height: H, duration: +(n / FPS).toFixed(3), events: track }));
rmSync(work, { recursive: true, force: true });
console.log(`wrote ${out}: ${n} frames at ${FPS} fps = ${(n / FPS).toFixed(2)}s`);
