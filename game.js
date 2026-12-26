// Pip Takes Over — phase 0 rules. Pure: no DOM, no clock reads, no Math.random (state carries its own seed).
export const RING = 20, CAP = 30, REFILL_MS = 150_000, SHIELD_MS = 20 * 60_000;
export const UNIT = 80; // coins one roll is worth on average (economy model: world 1 roll payout = 80)
const K = 0.6595; // calibration: measured 121.3 coins per net roll at K=1, target 80 (see test.mjs)
export const TILES = ['start','coin','coin','chance','coin','chest','coin','chance','coin','shield',
  'chest','coin','chance','coin','shield','chest','coin','coin','chance','chest'];
// payout multipliers of UNIT
const M = { coin: 0.5, chest: 1.1, shield: 0.25, start: 1.1, gift: 5 };
export const CHANCE = [
  { c: 0.2, s: "A very small coin. Pip is proud anyway." },
  { c: 0.4, s: "Found a button. It's a coin now." },
  { c: 0.7, s: "Mayor Meeple tips you. Nervously." },
  { c: 1.0, s: "Dot sneezed. Coins fell out." },
  { c: 1.5, s: "Gambit dropped his wallet. Mine now." },
  { c: 2.5, s: "Madame Snake-Eyes pays you to stop talking." },
  { r: 1, s: "A spare roll under the cushion." },
  { r: 2, s: "Dot sneezed out two spare rolls." },
];
export const GIFTS = ["Snake eyes. Madame is… almost impressed.", "Two ones. She sighs and pays up.", "\"Do keep it. It's rather charming.\""];

export const newState = (now, seed = (now ^ 0x9e3779b9) >>> 0) =>
  ({ coins: 0, rolls: CAP, pos: 0, shieldUntil: 0, refillFrom: now, rs: seed >>> 0, throws: 0, v: 1 });

function rnd(s) { // mulberry32, state kept in s.rs so any bug report can be replayed from a saved state
  s.rs = (s.rs + 0x6D2B79F5) >>> 0; let t = s.rs;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pay = (m) => Math.round(UNIT * K * m);

// Refill rolls from elapsed time. A clock that went backwards is clamped, never rewarded.
export function tick(s, now) {
  if (s.rolls >= CAP) { s.refillFrom = now; return s; }
  if (now < s.refillFrom) { s.refillFrom = now; return s; }
  const n = Math.floor((now - s.refillFrom) / REFILL_MS);
  if (n > 0) { s.rolls = Math.min(CAP, s.rolls + n); s.refillFrom += n * REFILL_MS; }
  if (s.rolls >= CAP) s.refillFrom = now;
  return s;
}
export const msToNextRoll = (s, now) => s.rolls >= CAP ? 0 : Math.max(0, REFILL_MS - (now - s.refillFrom));

// One throw. Mutates s and returns what happened, in order, for the UI to play back.
export function roll(s, now) {
  tick(s, now);
  if (s.rolls < 1) return null;
  if (s.rolls >= CAP) s.refillFrom = now; // leaving "full" starts the refill clock
  s.rolls -= 1; s.throws += 1;
  const a = 1 + Math.floor(rnd(s) * 6), b = 1 + Math.floor(rnd(s) * 6), total = a + b;
  const doubles = a === b, snake = a === 1 && b === 1;
  const ev = { dice: [a, b], total, doubles, snake, steps: [], landing: null, gift: null, coins: 0, rolls: 0 };
  if (doubles) { s.rolls += 1; ev.rolls += 1; } // doubles give the roll back
  for (let k = 1; k <= total; k++) {
    const i = (s.pos + k) % RING, bonus = i === 0 ? pay(M.start) : 0;
    ev.steps.push({ i, bonus }); s.coins += bonus; ev.coins += bonus;
  }
  s.pos = ev.steps[ev.steps.length - 1].i;
  const type = TILES[s.pos], L = { type, coins: 0, rolls: 0, shieldMs: 0, say: '' };
  if (type === 'coin' || type === 'chest' || type === 'shield') L.coins = pay(M[type]);
  if (type === 'shield') { L.shieldMs = SHIELD_MS; s.shieldUntil = now + SHIELD_MS; L.say = "A 20-minute shield. Nobody's coming. Yet."; }
  if (type === 'chance') {
    const c = CHANCE[Math.floor(rnd(s) * CHANCE.length)];
    L.say = c.s; if (c.c) L.coins = pay(c.c); if (c.r) L.rolls = c.r;
  }
  if (snake) ev.gift = { coins: pay(M.gift), say: GIFTS[Math.floor(rnd(s) * GIFTS.length)] };
  s.coins += L.coins + (ev.gift?.coins ?? 0); s.rolls += L.rolls;
  ev.coins += L.coins + (ev.gift?.coins ?? 0); ev.rolls += L.rolls; ev.landing = L;
  return ev;
}
