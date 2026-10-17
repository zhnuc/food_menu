// Record two phones in one household at once: she orders, his phone updates.
//   node capture-duo.mjs
// Output: public/duo-her.mp4, public/duo-him.mp4 and public/duo.json (finger paths + sync moments).
//
// Two fresh test accounts are made on the LOCAL dev server only (random logins and
// passwords, kept in out/demo-accounts.json, never printed). Both phones are stepped
// frame by frame like capture.mjs; the other phone pulls the household's changes at
// the exact frame we choose, so the "it just appeared on his phone" moment is precise.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const APP = process.env.APP_URL || 'http://127.0.0.1:8767/';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(APP)) throw Error('demo accounts are only made on the local dev server');
const W = 390, H = 844, SCALE = 2, FPS = 60, DT = 1000 / FPS;
const work = path.resolve('out', 'capture-duo');
rmSync(work, { recursive: true, force: true });
mkdirSync(path.join(work, 'her'), { recursive: true }); mkdirSync(path.join(work, 'him'), { recursive: true });
mkdirSync('public', { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const clock = () => {
  // Same frame clock as capture.mjs, plus: background polling is off while recording,
  // so a phone only changes when the script says so.
  const realSet = window.setTimeout.bind(window), realClear = window.clearTimeout.bind(window), realInterval = window.setInterval.bind(window);
  const queue = []; let nextId = 1e7; window.__now = 0; window.__fake = false;
  window.setInterval = (fn, ms, ...args) => realInterval(() => { if (!window.__fake) fn(...args); }, ms);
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
    return window.scrollY;
  };
};
async function phone(name) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
  const page = await context.newPage();
  await page.addInitScript(clock);
  await page.goto(APP); await page.waitForSelector('#navigation button', { timeout: 15000 }); await sleep(800);
  return { name, context, page, cdp: await context.newCDPSession(page), pos: { x: W - 40, y: H - 120 }, down: false, show: false, track: [] };
}
const her = await phone('her'), him = await phone('him');

// ---- local test accounts in one household ---------------------------------------
const post = (p, url, body) => p.page.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { ok: r.ok, data: await r.json() }; }, [url, body]);
const suffix = randomBytes(3).toString('hex');
const creds = { him: { login: `demo-he-${suffix}`, password: randomBytes(12).toString('hex'), nickname: '阿禾' }, her: { login: `demo-she-${suffix}`, password: randomBytes(12).toString('hex'), nickname: '小满' } };
writeFileSync(path.resolve('out', 'demo-accounts.json'), JSON.stringify(creds, null, 2));
const snapshot = await him.page.evaluate(() => { const s = window.KitchenCore.seed(); return { state: s, recipeData: { version: 2, recipes: s.recipes, evidence: {} } }; });
let r = await post(him, '/api/account/register', { ...creds.him, snapshot });
if (!r.ok) throw Error('register him: ' + r.data.error);
const invite = r.data.household.invite;
r = await post(her, '/api/account/register', { ...creds.her, snapshot });
if (!r.ok) throw Error('register her: ' + r.data.error);
r = await post(her, '/api/household/join', { code: invite });
if (!r.ok) throw Error('join: ' + r.data.error);
for (const p of [her, him]) { await p.page.reload(); await p.page.waitForSelector('#navigation button'); await sleep(1500); }
// She orders as the foodie; he cooks.
await her.page.evaluate(() => document.querySelector('[data-action="role"][data-role="foodie"]').click()); await sleep(400);
await her.page.evaluate(() => document.querySelector('#navigation [data-page="recipes"]').click());
await him.page.evaluate(() => document.querySelector('#navigation [data-page="meal"]').click());
await sleep(800);
for (const p of [her, him]) await p.page.evaluate(() => { window.scrollTo(0, 0); window.__fake = true; });

// ---- frame machinery for two phones -----------------------------------------------
let n = 0;
const syncs = [];
async function frame() {
  for (const p of [her, him]) {
    const sy = await p.page.evaluate(dt => window.__tick(dt), DT);
    const shot = await p.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true, optimizeForSpeed: true, clip: { x: 0, y: sy, width: W, height: H, scale: SCALE } });
    writeFileSync(path.join(work, p.name, String(n).padStart(5, '0') + '.jpg'), Buffer.from(shot.data, 'base64'));
    p.track.push({ t: +(n / FPS).toFixed(4), x: +p.pos.x.toFixed(1), y: +p.pos.y.toFixed(1), down: p.down, show: p.show });
  }
  n++;
}
const easeInOut = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
async function run(sec, onFrame) { const count = Math.max(1, Math.round(sec * FPS)); for (let i = 1; i <= count; i++) { await onFrame?.(i / count); await frame(); } }
const hold = sec => run(sec);
const center = (p, sel) => p.page.evaluate(s => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
async function glide(p, x, y, sec) { const from = { ...p.pos }; await run(sec, q => { const e = easeInOut(q); p.pos = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e }; }); }
async function tap(p, sel) {
  const c = await center(p, sel); if (!c) throw Error(`${p.name}: no ${sel}`);
  p.show = true; await glide(p, c[0], c[1], 0.3);
  p.down = true; await hold(0.07);
  await p.page.mouse.click(c[0], c[1]);
  await sleep(700);                                   // let the household save finish (no frames pass)
  await hold(0.07); p.down = false; await hold(0.12);
  return c;
}
// The other phone pulls the change now; remember where it came from and where it lands.
async function sync(from, to, fromPoint, landSel) {
  await to.page.evaluate(() => window.AccountClient.refresh());
  await sleep(700);
  const land = await center(to, landSel);
  syncs.push({ t: +(n / FPS).toFixed(4), from: from.name, to: to.name, fromPoint, toPoint: land });
}
async function scrollTo(p, sel, sec, offset) {
  const to = await p.page.evaluate(([s, o]) => Math.max(0, scrollY + document.querySelector(s).getBoundingClientRect().top - o), [sel, offset]);
  const from = await p.page.evaluate(() => scrollY);
  await run(sec, q => p.page.evaluate(v => scrollTo(0, v), from + (to - from) * easeInOut(q)));
}

// ---- the scene ------------------------------------------------------------------------
await hold(0.5);
let at = await tap(her, '.recipe-card:nth-child(1) .pick-button');             // she picks pepper pork
await sync(her, him, at, '#navigation [data-page="meal"]');
await hold(0.7);
at = await tap(her, '.recipe-card:nth-child(2) .pick-button');                  // and tomato eggs
await sync(her, him, at, '#navigation [data-page="meal"]');
await hold(0.8);
her.show = false;
await scrollTo(him, '[data-action="lock"]', 0.6, 520);
at = await tap(him, '[data-action="lock"]');                                     // he fixes the menu
await sync(him, her, at, '.recipe-list');
await hold(1.2);
him.show = false;
await hold(0.3);

await browser.close();

// ---- encode both phones -----------------------------------------------------------------
const ffmpeg = spawnSync(path.resolve('..', '.venv/Scripts/python.exe'), ['-X', 'utf8', '-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }).stdout.trim();
for (const p of [her, him]) {
  const out = path.resolve('public', `duo-${p.name}.mp4`);
  const res = spawnSync(ffmpeg, ['-y', '-framerate', String(FPS), '-i', path.join(work, p.name, '%05d.jpg'), '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { encoding: 'utf8' });
  if (res.status !== 0) throw Error(res.stderr.slice(-500));
}
writeFileSync(path.resolve('public', 'duo.json'), JSON.stringify({ fps: FPS, duration: +(n / FPS).toFixed(3), her: her.track, him: him.track, syncs }));
rmSync(work, { recursive: true, force: true });
console.log(`wrote duo clips: ${n} frames = ${(n / FPS).toFixed(2)}s, ${syncs.length} sync moments`);
