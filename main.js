import { newState, roll, tick, msToNextRoll, CAP, TILES } from './game.js';

const $ = (id) => document.getElementById(id);
const KEY = 'pip-v0', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// shortcut: localStorage can be evicted on iOS when the page is not installed; phase 1 moves this to IndexedDB + an export file.
let state;
try { state = JSON.parse(localStorage.getItem(KEY)); } catch { state = null; }
if (!state || state.v !== 1) state = newState(Date.now());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
tick(state, Date.now());

// ---- sound (synthesised, no files) -------------------------------------------------------------
let ac, muted = localStorage.getItem('pip-muted') === '1';
const ctx = () => { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; };
function tone(f, d = 0.09, type = 'square', v = 0.05, when = 0, slide = 0) {
  if (muted || !ac) return;
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.02);
}
function rattle() {
  if (muted || !ac) return;
  for (let k = 0; k < 7; k++) {
    const n = ac.createBufferSource(), b = ac.createBuffer(1, 1200, ac.sampleRate), g = ac.createGain(), t = ac.currentTime + k * 0.085;
    const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    n.buffer = b; g.gain.value = 0.18; n.connect(g).connect(ac.destination); n.start(t);
  }
}
const sfx = {
  hop: (k) => tone(260 + k * 28, 0.07, 'triangle', 0.07),
  coin: () => { tone(988, 0.07, 'square', 0.04); tone(1319, 0.16, 'square', 0.04, 0.07); },
  chest: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 'square', 0.05, i * 0.07)),
  gift: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, 'triangle', 0.08, i * 0.08)),
  free: () => tone(440, 0.25, 'sine', 0.08, 0, 2.2),
  fail: () => tone(300, 0.2, 'sawtooth', 0.04, 0, 0.5),
};
const buzz = (p) => { try { navigator.vibrate?.(p); } catch {} };

// ---- board -------------------------------------------------------------------------------------
const board = $('board'), pawn = $('pawn'), pip = $('pip').ownerSVGElement, btn = $('roll'), dot = $('dot');
const cell = (i) => i < 6 ? [0, i] : i < 11 ? [i - 5, 5] : i < 16 ? [5, 15 - i] : [20 - i, 0]; // [row, col], clockwise from top-left
const tiles = TILES.map((t, i) => {
  const el = document.createElement('div'), [r, c] = cell(i);
  el.className = 'tile'; el.dataset.t = t; el.style.gridArea = `${r + 1} / ${c + 1}`; el.innerHTML = '<i></i>';
  board.append(el); return el;
});
const place = (i) => { const [r, c] = cell(i); pawn.style.setProperty('--r', r); pawn.style.setProperty('--c', c); };
place(state.pos);

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const dice = [$('d1'), $('d2')];
dice.forEach((d) => { for (let i = 0; i < 9; i++) d.append(document.createElement('b')); });
const face = (d, n) => [...d.children].forEach((b, i) => b.classList.toggle('on', PIPS[n].includes(i)));
dice.forEach((d, i) => face(d, i ? 2 : 5));

// ---- HUD ---------------------------------------------------------------------------------------
const shown = { coins: state.coins, rolls: state.rolls };
const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n));
let tween = 0;
function setCoins(to, animate = true) {
  cancelAnimationFrame(tween); const from = shown.coins, t0 = performance.now();
  if (!animate || reduced) { shown.coins = to; $('coin-n').textContent = fmt(to); return; }
  const step = (t) => { const p = Math.min(1, (t - t0) / 450); shown.coins = from + (to - from) * (1 - (1 - p) ** 3);
    $('coin-n').textContent = fmt(shown.coins); if (p < 1) tween = requestAnimationFrame(step); };
  tween = requestAnimationFrame(step);
}
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
let busy = false;
function renderMeta() {
  const now = Date.now(); if (!busy) { tick(state, now); shown.rolls = state.rolls; }
  $('rolls-n').textContent = shown.rolls + (shown.rolls < CAP ? '/' + CAP : ' MAX');
  $('rolls-t').textContent = state.rolls < CAP ? '+1 ' + mmss(msToNextRoll(state, now)) : '';
  const sh = state.shieldUntil - now; $('shield').hidden = sh <= 0; if (sh > 0) $('shield-t').textContent = mmss(sh);
  if (!busy) { btn.disabled = state.rolls < 1; btn.textContent = state.rolls < 1 ? 'NEXT ' + mmss(msToNextRoll(state, now)) : 'ROLL'; }
}
$('mute').classList.toggle('off', muted);
$('mute').onclick = () => { muted = !muted; localStorage.setItem('pip-muted', muted ? '1' : '0'); $('mute').classList.toggle('off', muted); };
if (state.throws === 0) btn.classList.add('hint');

// ---- effects -----------------------------------------------------------------------------------
const say = (t) => { const s = $('say'); s.textContent = t; if (!reduced) s.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 220 }); };
const mood = (m) => { dot.className = m; };
const at = (i) => { const [r, c] = cell(i); return [(c + 0.5) / 6 * 100, (r + 0.5) / 6 * 100]; };
function pop(i, text, cls = '') {
  const el = document.createElement('div'), [x, y] = at(i); el.className = 'pop ' + cls; el.textContent = text;
  el.style.left = x + '%'; el.style.top = y + '%'; board.append(el);
  const a = el.animate([{ transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.15)', opacity: 1, offset: 0.25 },
    { transform: 'translate(-50%,-190%) scale(1)', opacity: 0 }], { duration: reduced ? 400 : 1100, easing: 'ease-out' });
  a.onfinish = () => el.remove();
}
function fly(i, n) { // gold bits from a tile to the counter
  if (reduced) return; const from = tiles[i].getBoundingClientRect(), to = document.querySelector('#coins .coin').getBoundingClientRect();
  const x0 = from.left + from.width / 2 - 7, y0 = from.top + from.height / 2 - 7, x1 = to.left + to.width / 2 - 7, y1 = to.top + to.height / 2 - 7;
  for (let k = 0; k < n; k++) {
    const b = document.createElement('i'); b.className = 'bit'; b.style.cssText = 'left:0;top:0'; $('app').append(b);
    const mx = (x0 + x1) / 2 + (Math.random() - 0.5) * 120, my = Math.min(y0, y1) - 30 - Math.random() * 60;
    b.animate([{ transform: `translate(${x0}px,${y0}px) scale(1)` }, { transform: `translate(${mx}px,${my}px) scale(1.15)`, offset: 0.4 },
      { transform: `translate(${x1}px,${y1}px) scale(.5)` }], { duration: 650 + Math.random() * 250, delay: k * 45, easing: 'ease-in', fill: 'backwards' }).onfinish = () => b.remove();
  }
}
function confetti() {
  if (reduced) return; const r = board.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, cols = ['#ffcf3f', '#ff5d73', '#7fc4ff', '#9be57a', '#e3b8ff'];
  for (let k = 0; k < 36; k++) {
    const b = document.createElement('i'), a = Math.random() * 6.283, d = 90 + Math.random() * r.width * 0.5;
    b.className = 'bit'; b.style.cssText = `left:0;top:0;width:10px;height:10px;border-radius:2px;background:${cols[k % 5]};box-shadow:none`; $('app').append(b);
    b.animate([{ transform: `translate(${cx}px,${cy}px) rotate(0)`, opacity: 1 }, { transform: `translate(${cx + Math.cos(a) * d}px,${cy + Math.sin(a) * d + 60}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }],
      { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => b.remove();
  }
}
const shake = (px = 6) => reduced || board.animate([{ transform: 'none' }, { transform: `translate(${-px}px,${px / 2}px)` }, { transform: `translate(${px}px,${-px / 2}px)` },
  { transform: `translate(${-px / 2}px,${px / 3}px)` }, { transform: 'none' }], { duration: 340 });
const light = (i) => { tiles[i].classList.remove('lit'); void tiles[i].offsetWidth; tiles[i].classList.add('lit'); };

async function hop(from, to, k) {
  const [r0, c0] = cell(from), [r1, c1] = cell(to), ms = reduced ? 60 : 150;
  sfx.hop(k); buzz(8);
  if (!reduced) pip.animate([{ transform: 'scale(1.14,.86)' }, { transform: 'translateY(-42%) scale(.92,1.1)', offset: 0.5 }, { transform: 'scale(1.14,.86)', offset: 0.9 }, { transform: 'none' }], { duration: ms });
  const a = pawn.animate([{ transform: `translate(${c0 * 100}%,${r0 * 100}%)` }, { transform: `translate(${c1 * 100}%,${r1 * 100}%)` }], { duration: ms, easing: 'linear' });
  await a.finished; place(to); a.cancel();
}

// ---- one roll ----------------------------------------------------------------------------------
async function onRoll() {
  if (busy) return; ctx();
  const from0 = state.pos, ev = roll(state, Date.now());
  if (!ev) { sfx.fail(); return renderMeta(); }
  save(); busy = true; btn.disabled = true; btn.classList.remove('hint'); btn.textContent = '…';
  setCoins(state.coins - ev.coins, false); shown.rolls = state.rolls - ev.rolls; renderMeta();
  dice.forEach((d) => { d.classList.remove('snake'); d.classList.add('tumble'); }); mood('roll'); rattle(); buzz(15);
  const flick = setInterval(() => dice.forEach((d) => face(d, 1 + Math.floor(Math.random() * 6))), 70);
  await sleep(reduced ? 150 : 650); clearInterval(flick);
  dice.forEach((d, i) => { d.classList.remove('tumble'); face(d, ev.dice[i]); d.classList.toggle('snake', ev.snake); }); mood(ev.snake ? 'snake' : 'idle');
  if (ev.doubles) { say(ev.snake ? 'SNAKE EYES!' : 'Doubles! That roll comes back.'); shown.rolls += 1; renderMeta(); sfx.free(); }
  else say(`Pip moves ${ev.total}.`);
  await sleep(reduced ? 50 : 300);

  let at0 = from0;
  for (let k = 0; k < ev.steps.length; k++) {
    const s = ev.steps[k]; await hop(at0, s.i, k); at0 = s.i;
    if (s.bonus) { light(0); pop(0, '+' + s.bonus); fly(0, 6); sfx.coin(); setCoins(shown.coins + s.bonus); say('Passed GO. Madame pays up.'); mood('win'); }
  }
  const L = ev.landing; light(state.pos);
  if (L.coins) { pop(state.pos, '+' + L.coins, L.type === 'chest' ? 'big' : ''); fly(state.pos, L.type === 'chest' ? 12 : 5); (L.type === 'chest' ? sfx.chest : sfx.coin)(); setCoins(shown.coins + L.coins); mood('win'); }
  if (L.type === 'chest') { shake(5); buzz([20, 30, 20]); say('A chest! Dot peeks inside first.'); }
  if (L.rolls) { pop(state.pos, '+' + L.rolls + ' roll' + (L.rolls > 1 ? 's' : ''), 'rolls'); shown.rolls += L.rolls; renderMeta(); sfx.free(); }
  if (L.say) say(L.say);
  if (ev.gift) {
    await sleep(reduced ? 100 : 650); confetti(); shake(9); buzz([30, 40, 30, 40, 60]); sfx.gift();
    pop(state.pos, '+' + ev.gift.coins, 'big'); setCoins(shown.coins + ev.gift.coins); say(ev.gift.say);
  }
  await sleep(reduced ? 50 : 500); mood('idle');
  setCoins(state.coins); shown.rolls = state.rolls; busy = false; renderMeta(); save();
}
btn.onclick = onRoll;
addEventListener('keydown', (e) => { if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); onRoll(); } });

// ---- lifecycle & debug -------------------------------------------------------------------------
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else renderMeta(); });
addEventListener('pagehide', save);
setInterval(renderMeta, 500); setCoins(state.coins, false); renderMeta();
if (new URLSearchParams(location.search).has('debug')) {
  $('debug').hidden = false;
  $('debug').onclick = (e) => { const d = e.target.dataset.d; if (!d || busy) return;
    if (d === 'rolls') state.rolls += 30;
    if (d === 'skip') { state.refillFrom -= 600000; state.shieldUntil -= 600000; }
    if (d === 'reset') { localStorage.removeItem(KEY); location.reload(); }
    save(); renderMeta(); };
}
globalThis.__pip = { state: () => state, onRoll };
