// node test.mjs — rules checks. The first one is the economy regression guard from the design doc.
import assert from 'node:assert/strict';
import { newState, roll, tick, msToNextRoll, CAP, REFILL_MS, RING, TILES, UNIT } from './game.js';

// 1. Calibration: coins per net roll spent stays within 5% of the 80 the economy model assumes.
{ const s = newState(0, 12345); s.rolls = 1e9; for (let i = 0; i < 300000; i++) roll(s, 0);
  const per = s.coins / (1e9 - s.rolls); assert.ok(Math.abs(per - UNIT) / UNIT < 0.05, `per-roll payout ${per}`); }

// 2. Determinism: same seed, same game.
{ const a = newState(0, 7), b = newState(0, 7); for (let i = 0; i < 200; i++) assert.deepEqual(roll(a, 0), roll(b, 0)); }

// 3. Ring shape: 20 tiles, one start, the counts the design doc promises.
{ const n = t => TILES.filter(x => x === t).length;
  assert.equal(TILES.length, RING); assert.deepEqual([n('start'), n('coin'), n('chest'), n('shield'), n('chance')], [1, 9, 4, 2, 4]); }

// 4. Refill: offline gap, cap, and a clock that went backwards.
{ const s = newState(0, 1); s.rolls = 0; s.refillFrom = 0;
  tick(s, REFILL_MS * 3 + 5); assert.equal(s.rolls, 3);
  tick(s, REFILL_MS * 1000); assert.equal(s.rolls, CAP);
  const t = newState(10_000, 1); t.rolls = 5; t.refillFrom = 10_000; tick(t, 0); assert.equal(t.rolls, 5); assert.equal(t.refillFrom, 0);
  assert.equal(msToNextRoll(t, 0), REFILL_MS); }

// 5. Spending: no roll at zero, leaving full starts the clock, doubles refund.
{ const s = newState(0, 1); s.rolls = 0; s.refillFrom = 0; assert.equal(roll(s, 0), null);
  const f = newState(500, 3); const ev = roll(f, 900); assert.equal(f.refillFrom, 900);
  assert.equal(f.rolls, CAP - 1 + ev.rolls); }

// 6. Movement: path length equals the dice total, Start pays on pass and on landing, exactly once per crossing.
{ for (let seed = 1; seed < 400; seed++) { const s = newState(0, seed); s.rolls = 1e6; s.pos = 15;
    const ev = roll(s, 0); assert.equal(ev.steps.length, ev.total);
    const crossings = ev.steps.filter(x => x.i === 0).length; assert.equal(ev.steps.filter(x => x.bonus > 0).length, crossings);
    assert.ok(crossings <= 1); assert.equal(s.pos, ev.steps.at(-1).i); } }

// 7. Snake eyes always pays the gift; coins are never negative.
{ let seen = 0; for (let seed = 1; seed < 20000 && seen < 5; seed++) { const s = newState(0, seed); const ev = roll(s, 0);
    assert.ok(ev.coins >= 0); if (ev.snake) { seen++; assert.ok(ev.gift.coins > 0); assert.ok(ev.doubles); } }
  assert.equal(seen, 5); }
console.log('all checks passed');
