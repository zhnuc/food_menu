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
  // Timers follow the recorder's frame clock once recording starts (window.__fake), so
  // toasts, sheet closing and "just finished" marks last exactly as long on screen as
  // they would in real use, however slowly the screenshots are taken.
  const realSet = window.setTimeout.bind(window), realClear = window.clearTimeout.bind(window);
  const queue = []; let nextId = 1e7; window.__now = 0; window.__fake = false;
  window.setTimeout = (fn, ms = 0, ...args) => {
    if (!window.__fake || typeof fn !== 'function') return realSet(fn, ms, ...args);
    const t = { id: nextId++, due: window.__now + Number(ms || 0), fn, args }; queue.push(t); return t.id;
  };
  window.clearTimeout = id => { const k = queue.findIndex(t => t.id === id); if (k >= 0) queue.splice(k, 1); else realClear(id); };
  window.__tick = dt => {
    window.__now += dt;
    for (const a of document.getAnimations()) {
      if (!a.__ours) { a.__ours = true; a.pause(); a.currentTime = dt / 2; }
      else a.currentTime = (a.currentTime || 0) + dt;
      const end = a.effect?.getComputedTiming?.().endTime;
      if (end != null && isFinite(end) && a.currentTime >= end) { try { a.finish(); } catch {} }
    }
    queue.sort((x, y) => x.due - y.due);
    while (queue.length && queue[0].due <= window.__now) { const t = queue.shift(); try { t.fn(...t.args); } catch (e) { console.error(e); } }
  };
});
await page.goto(APP);
await page.waitForSelector('#navigation button', { timeout: 15000 });
await page.waitForTimeout(1200);
const cdp = await context.newCDPSession(page);

// ---- frame machinery ---------------------------------------------------------
await page.evaluate(() => { window.__fake = true; });
let n = 0;
const track = [];
const pad = i => String(i).padStart(5, '0');
async function frame(f) {
  // The clip is in page coordinates, so follow the scroll position or a scrolled page shows the wrong part.
  const sy = await page.evaluate(dt => { window.__tick(dt); return window.scrollY; }, DT);
  const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true, optimizeForSpeed: true, clip: { x: 0, y: sy, width: W, height: H, scale: SCALE } });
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
const center = sel => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
// Tag the first element matching `css` whose text contains `text`; returns a selector for it.
async function find(css, text, tag) {
  const ok = await page.evaluate(([c, t, g]) => { const el = [...document.querySelectorAll(c)].find(e => e.textContent.includes(t)); if (!el) return false; el.setAttribute('data-demo', g); return true; }, [css, text, tag]);
  if (!ok) throw Error(`no ${css} containing ${text}`);
  return `[data-demo="${tag}"]`;
}
async function tap(sel) {
  const [x, y] = await center(sel);
  show = true; await glide(x, y, 0.3);
  down = true; await hold(0.07);
  await page.mouse.click(x, y);            // the real click, so the app responds
  await hold(0.07); down = false; await hold(0.15);
}
async function scrollTo(target, sec = 0.5, offset = 250) {
  const to = typeof target === 'number' ? target : await page.evaluate(([s, o]) => Math.max(0, scrollY + document.querySelector(s).getBoundingClientRect().top - o), [target, offset]);
  const from = await page.evaluate(() => scrollY);
  await run(sec, p => page.evaluate(v => scrollTo(0, v), from + (to - from) * easeInOut(p)));
}
// Drag a prepare row sideways: pointer events, like a finger on the glass.
async function swipeRow(sel, dx, sec = 0.4) {
  const [cx, cy] = await center(sel), x0 = cx + 70 - dx / 2;
  show = true; await glide(x0, cy, 0.3);
  await page.mouse.move(x0, cy); await page.mouse.down(); down = true; await hold(0.07);
  await run(sec, async p => { const e = easeInOut(p); pos = { x: x0 + dx * e, y: cy }; await page.mouse.move(x0 + dx * e, cy); });
  down = false; await page.mouse.up(); await hold(0.05);
}
async function typeInto(sel, text, perChar = 0.09) {
  for (let i = 1; i <= text.length; i++) { await page.evaluate(([s, v]) => { const el = document.querySelector(s); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, [sel, text.slice(0, i)]); await hold(perChar); }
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
// Put the app in a known state before recording: a locked meal of pepper pork and tomato eggs.
async function seed(prepared = false) {
  await page.evaluate(prep => {
    const K = 'together-mobile-prototype-v1', C = window.KitchenCore, s = C.seed();
    C.toggleDish(s, 'demo-pepper'); C.toggleDish(s, 'demo-tomato'); C.lock(s);
    if (prep) C.prepare(s, JSON.stringify(['猪肉', '克']), 'left', 300);
    s.page = 'meal';
    localStorage.setItem(K, JSON.stringify({ state: s, recipeData: { version: 2, recipes: s.recipes, evidence: {} } }));
  }, prepared);
  await page.reload(); await page.waitForSelector('#navigation button'); await page.waitForTimeout(1200);
}

// ---- scenes --------------------------------------------------------------------
const scenes = {
  async hook() {
    await page.evaluate(() => document.querySelector('#navigation [data-page="recipes"]').click());
    await hold(0.5); await scrollTo(150, 1.4); await hold(0.4);
  },
  async kitchen() {
    await page.evaluate(() => document.querySelector('#navigation [data-page="kitchen"]').click());
    await hold(0.4);
    await swipe([300, 420], -230);        // fridge -> cupboard
    await hold(0.55);
    await swipe([80, 420], 230);          // and back
    await hold(0.5);
  },
  async pick() {
    await page.evaluate(() => document.querySelector('#navigation [data-page="recipes"]').click());
    await hold(0.5);
    await tap('.recipe-card:nth-child(1) .pick-button');
    await hold(0.2);
    await tap('.recipe-card:nth-child(2) .pick-button');
    await hold(0.5);
    await tap('.sticky-meal-link button');       // go to this meal
    await hold(0.7);
    await scrollTo('[data-action="lock"]', 0.7, 520);
    await tap('[data-action="lock"]');           // lock the menu
    await hold(0.9);
  },
  async shop() {
    await seed();
    await hold(0.3); await scrollTo('.shopping-card', 0.6, 190);
    await hold(0.4);
    await tap(await find('.shopping-card li button', '青椒', 'shop1'));
    await tap(await find('.shopping-card li button', '番茄', 'shop2'));
    await hold(1.0);
  },
  async prepare() {
    await seed();
    await hold(0.2); await scrollTo('.prepare-guide', 0.6, 130);
    await hold(0.4);
    await swipeRow(await find('.prepare-row .prepare-top', '猪肉', 'pork'), -150);   // use what is at home
    await hold(0.6);
    await tap('#sheet-body form button[type="submit"]');                                // confirm
    await hold(0.3); await scrollTo('.ready-row', 0.7, 330);
    await hold(1.0);
  },
  async finish() {
    await seed(true);
    await hold(0.2); await scrollTo('[data-action="begin"]', 0.6, 500);
    await tap('[data-action="begin"]');          // start cooking
    await hold(0.6);
    await scrollTo('[data-action="finish"]', 0.5, 480);
    await tap('[data-action="finish"]');         // record this meal
    await hold(1.2);
    await tap('[data-action="share-record"]');   // share
    await page.waitForSelector('#share-line', { timeout: 8000 }); await page.waitForTimeout(700); await hold(0.5);
    await tap('#share-line'); await typeInto('#share-line', '今晚辛苦啦');
    await tap('[data-action="share-line"]');
    await page.waitForTimeout(900); await hold(1.2);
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
