// Run: node --test warhammer-app/tests/engine.test.js
const test = require('node:test'), assert = require('node:assert');
const E = require('../table-engine.js');
const game = (units, areas = []) => ({ map: { w: 30, h: 34, areas }, units, turnNo: 5, active: 'p', cp: { p: 0, e: 0 }, used: {}, kills: { p: 0, e: 0 } });
const ruin = { id: 'r', obj: true, x: 10, y: 14, w: 9, h: 4 };

test('hit: cover worsens BS by 1', () => { assert.equal(E.hitNeed(4, false), 4); assert.equal(E.hitNeed(4, true), 5); });
test('wound table', () => { for (const [s, t, n] of [[8, 4, 2], [5, 4, 3], [4, 4, 4], [3, 4, 5], [2, 4, 6], [4, 9, 6], [6, 4, 3]]) assert.equal(E.woundNeed(s, t), n, `S${s} T${t}`); });
test('save: AP, invulnerable, impossible', () => { assert.equal(E.saveNeed(3, -1), 4); assert.equal(E.saveNeed(3, -2, 4), 4); assert.equal(E.saveNeed(3, 0, 4), 3); assert.equal(E.saveNeed(6, -2), 7); });
test('charge odds', () => { assert.equal(E.chargeOdds(7), 21 / 36); assert.equal(E.chargeOdds(12), 1 / 36); });
test('damage does not spill, wounded model first', () => {
  const w = E.makeUnit('warriors', 15, 20); assert.equal(E.takeDamage(w, 3, 2), 3);
  const m = E.makeUnit('immortals', 15, 20); m.models[0].w = 1;
  assert.equal(E.takeDamage(m, 2, 1), 1); assert.deepEqual(m.models.map(x => x.w).sort(), [1, 2, 2, 2]);
});
test('ruin blocks sight; standing in it does not', () => {
  const a = E.makeUnit('immortals', 14.5, 24), b = E.makeUnit('intercessors', 14.5, 5);
  assert.equal(E.shooters(game([a, b], [ruin]), a, b), 0);
  const c = E.makeUnit('immortals', 14.5, 16);
  assert.equal(E.shooters(game([c, b], [ruin]), c, b), 5);
});
test('hidden beyond 15" until it shoots, and in cover', () => {
  const a = E.makeUnit('immortals', 14.5, 16), b = E.makeUnit('intercessors', 14.5, 33), G = game([a, b], [ruin]);
  b.models.forEach(m => m.y = 33.2);
  assert.equal(E.shooters(G, b, a), 0); a.lastShot = 4; assert.equal(E.shooters(G, b, a), 5); assert.ok(E.hasCover(G, b, a));
});
test('engaged units cannot be shot, and restrict shooting/charging', () => {
  const a = E.makeUnit('warriors', 15, 13), b = E.makeUnit('assault', 15, 9.6), c = E.makeUnit('immortals', 15, 25), G = game([a, b, c]);
  assert.match(E.whyNoTarget(G, c, b), /engaged/); assert.ok(E.whyNoShoot(G, a)); assert.ok(E.whyNoCharge(G, a));
});
test('says why a target cannot be shot', () => {
  const a = E.makeUnit('warriors', 14.5, 30), b = E.makeUnit('intercessors', 14.5, 3), c = E.makeUnit('intercessors', 14.5, 8), d = E.makeUnit('intercessors', 14.5, 14.5);
  assert.match(E.whyNoTarget(game([a, b]), a, b), /out of range/);
  assert.match(E.whyNoTarget(game([a, c], [ruin]), a, c), /blocks/);
  a.models.forEach(m => m.y += 2.5);
  assert.match(E.whyNoTarget(game([a, d], [ruin]), a, d), /Hidden/);
});
test('advance and fall back stop shooting and charging', () => {
  const a = E.makeUnit('warriors', 15, 20), b = E.makeUnit('assault', 15, 10), G = game([a, b]);
  assert.equal(E.whyNoShoot(G, a), null); assert.equal(E.whyNoCharge(G, a), null);
  for (const m of ['advance', 'fallback']) { a.moved = m; assert.ok(E.whyNoShoot(G, a)); assert.ok(E.whyNoCharge(G, a)); }
});
test('cannot end a move within 2", go too far, or leave the table', () => {
  const a = E.makeUnit('warriors', 15, 20), b = E.makeUnit('assault', 15, 13), G = game([a, b]);
  assert.match(E.whyIllegal(G, a, 0, -3.5, 6), /close/); assert.match(E.whyIllegal(G, a, 0, 7, 6), /further/); assert.match(E.whyIllegal(G, a, 0, 14, 20), /edge/); assert.equal(E.whyIllegal(G, a, 0, 2, 6), null);
});
test('charge needs the full distance and ends engaged', () => {
  const a = E.makeUnit('overlord', 15, 20), b = E.makeUnit('assault', 15, 12), G = game([a, b]), gap = E.gapBetween(a, b);
  assert.equal(E.findCharge(G, a, b, Math.floor(gap)), null);
  const s = E.findCharge(G, a, b, Math.ceil(gap)); assert.ok(s); E.applyMove(a, s.dx, s.dy); assert.ok(E.isEngaged(G, a));
});
test('battle-shock removes OC; ties control nothing', () => {
  const a = E.makeUnit('immortals', 14.5, 17), b = E.makeUnit('intercessors', 14.5, 14.3), G = game([a, b], [ruin]);
  assert.equal(E.controller(G, ruin), null); a.shocked = true; assert.equal(E.ocOn(G, ruin, 'p'), 0); assert.equal(E.controller(G, ruin), 'e');
});
test('chargers fight before the active player, then sides alternate', async () => {
  const a = E.makeUnit('overlord', 15, 13), b = E.makeUnit('assault', 15, 10.6), G = game([a, b]); b.fightsFirst = true;
  const order = [], no = async () => {};
  await E.fightPhase(G, { phase: no, attackStart: no, attackEnd: no, fight: async (G, p) => { order.push(p[0].id); return E.AI.fight(G, p); }, roll: async c => Array(c.n).fill(1) });
  assert.deepEqual(order, ['assault', 'overlord']);
});
test('reanimation never exceeds starting strength', async () => {
  const a = E.makeUnit('warriors', 15, 20), G = game([a]); E.takeDamage(a, 1, 1);
  for (let i = 0; i < 20; i++) await E.reanimate(G, { reanimated: async () => {} }, a);
  assert.equal(a.models.length, 10);
});
