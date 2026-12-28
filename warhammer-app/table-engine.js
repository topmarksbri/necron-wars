// ============================================================
// TABLE ENGINE — the rules, with no UI in it
// Section numbers refer to the 11th Edition core rules.
// Distances are inches; units are lists of model positions.
// ============================================================
const BASE_R = 0.63;          // 32mm base radius
const ENGAGE = 2;             // 03.04 engagement range
const DETECTION = 15;         // 13.09 hidden models are only seen within 15"
const VP_PER_OBJECTIVE = 5;   // this app's training mission
const TPHASES = ['command', 'movement', 'shooting', 'charge', 'fight'];

const d6 = () => Math.floor(Math.random() * 6) + 1;
const rollN = n => Array.from({ length: n }, d6);
const clampNeed = n => Math.max(2, Math.min(6, n));

// ---------- the four numbers every attack uses ----------
const hitNeed = (skill, cover) => clampNeed(skill + (cover ? 1 : 0));   // 05.01, 13.08
function woundNeed(S, T) {                                              // 05.02
  if (S >= T * 2) return 2;
  if (S > T) return 3;
  if (S === T) return 4;
  if (S * 2 <= T) return 6;
  return 5;
}
// 05.03-05.04. 7 means "no save possible": a 6 is NOT an automatic save.
function saveNeed(sv, ap, inv) {
  return Math.max(2, Math.min(sv - ap, inv || 7, 7));
}
const chance = need => need > 6 ? 0 : (7 - need) / 6;
function chargeOdds(gap) {                                              // 2D6 >= gap
  let ok = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= gap) ok++;
  return ok / 36;
}

// ---------- unit profiles ----------
const PROFILES = {
  warriors: { name: 'Necron Warriors', short: 'Warriors', icon: '💀', side: 'p', n: 10, cols: 5, M: 6, T: 4, Sv: 4, Inv: null, W: 1, Ld: 7, OC: 2,
    ranged: { name: 'Gauss Flayer', range: 24, A: 2, skill: 4, S: 4, AP: 0, D: 1 },
    melee: { name: 'Close combat weapon', A: 1, skill: 4, S: 4, AP: 0, D: 1 } },
  immortals: { name: 'Necron Immortals', short: 'Immortals', icon: '⚡', side: 'p', n: 5, cols: 5, M: 5, T: 4, Sv: 3, Inv: null, W: 2, Ld: 7, OC: 2,
    ranged: { name: 'Gauss Blaster', range: 24, A: 2, skill: 3, S: 5, AP: -2, D: 1 },
    melee: { name: 'Close combat weapon', A: 2, skill: 3, S: 4, AP: 0, D: 1 } },
  overlord: { name: 'Overlord', short: 'Overlord', icon: '👑', side: 'p', n: 1, cols: 1, M: 6, T: 5, Sv: 3, Inv: 4, W: 4, Ld: 7, OC: 1, brawler: true,
    ranged: { name: 'Gauss Pistol', range: 12, A: 2, skill: 3, S: 4, AP: -1, D: 1 },
    melee: { name: "Overlord's Blade", A: 5, skill: 2, S: 6, AP: -2, D: 2 } },
  intercessors: { name: 'Intercessors', short: 'Intercessors', icon: '🔵', side: 'e', n: 5, cols: 5, M: 6, T: 4, Sv: 3, Inv: null, W: 2, Ld: 6, OC: 2,
    ranged: { name: 'Bolt Rifle', range: 24, A: 2, skill: 3, S: 4, AP: -1, D: 1 },
    melee: { name: 'Close combat weapon', A: 3, skill: 4, S: 4, AP: 0, D: 1 } },
  assault: { name: 'Assault Intercessors', short: 'Assault', icon: '🪚', side: 'e', n: 5, cols: 5, M: 6, T: 4, Sv: 3, Inv: null, W: 2, Ld: 6, OC: 2, brawler: true,
    ranged: { name: 'Heavy Bolt Pistol', range: 18, A: 1, skill: 3, S: 4, AP: -1, D: 1 },
    melee: { name: 'Chainsword', A: 4, skill: 3, S: 4, AP: -1, D: 1 } },
  captain: { name: 'Space Marine Captain', short: 'Captain', icon: '🦅', side: 'e', n: 1, cols: 1, M: 6, T: 4, Sv: 3, Inv: 4, W: 5, Ld: 6, OC: 1, brawler: true,
    ranged: { name: 'Bolt Pistol', range: 12, A: 1, skill: 3, S: 4, AP: 0, D: 1 },
    melee: { name: 'Power Sword', A: 6, skill: 2, S: 4, AP: -2, D: 2 } }
};

function makeUnit(type, cx, cy, count) {
  const p = PROFILES[type], n = count || p.n, gap = 1.4;
  const front = p.side === 'p' ? 1 : -1;      // first row faces the enemy
  const rows = Math.ceil(n / p.cols);
  const models = Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / p.cols), inRow = Math.min(p.cols, n - row * p.cols);
    return { x: cx + (i % p.cols - (inRow - 1) / 2) * gap, y: cy + front * (row - (rows - 1) / 2) * gap, w: p.W };
  });
  return { ...p, type, id: type, models, start: n, shocked: false, moved: 'none', charged: false, fightsFirst: false, lastShot: -9 };
}

// ---------- maps ----------
const MAP = {
  w: 30, h: 34,
  areas: [
    { id: 'A', obj: true, x: 1.5, y: 19, w: 8, h: 6 },
    { id: 'B', obj: true, x: 11, y: 14, w: 8, h: 6 },
    { id: 'C', obj: true, x: 20.5, y: 9, w: 8, h: 6 },
    { id: 'r1', obj: false, x: 19, y: 23, w: 7, h: 3 },
    { id: 'r2', obj: false, x: 4, y: 8, w: 7, h: 3 }
  ]
};
const MISSIONS = {
  skirmish: { name: 'Skirmish', rounds: 3, xp: 200, desc: '2 units a side, 3 rounds. The best place to start.',
    units: [['warriors', 9, 30], ['immortals', 21, 30.5], ['intercessors', 9, 3.5], ['assault', 21, 3.5]] },
  battle: { name: 'Dynasty at War', rounds: 5, xp: 400, desc: 'Full 5 rounds. Your Overlord faces a Captain and a double-size Marine squad.',
    units: [['warriors', 9, 30], ['immortals', 21, 30.5], ['overlord', 15, 30], ['intercessors', 9, 3.5, 10], ['assault', 21, 3.5], ['captain', 15, 4]] }
};
function newGame(missionId) {
  const m = MISSIONS[missionId];
  return { mission: missionId, rounds: m.rounds, round: 1, turnNo: 0, active: 'p', phase: 'command', map: MAP,
    units: m.units.map(u => makeUnit(...u)), vp: { p: 0, e: 0 }, cp: { p: 0, e: 0 },
    used: {}, braveryUsed: { p: false, e: false }, kills: { p: 0, e: 0 }, over: false };
}

// ---------- geometry ----------
const mdist = (a, b) => Math.max(0, Math.hypot(a.x - b.x, a.y - b.y) - 2 * BASE_R);   // base edge to base edge
function gapBetween(u, v) {
  let best = Infinity;
  for (const a of u.models) for (const b of v.models) best = Math.min(best, mdist(a, b));
  return best;
}
const alive = (G, side) => G.units.filter(u => u.models.length && (!side || u.side === side));
const foes = (G, u) => G.units.filter(v => v.side !== u.side && v.models.length);
const isEngaged = (G, u) => foes(G, u).some(v => gapBetween(u, v) <= ENGAGE);
function inArea(m, a) {
  const dx = Math.max(a.x - m.x, 0, m.x - a.x - a.w), dy = Math.max(a.y - m.y, 0, m.y - a.y - a.h);
  return Math.hypot(dx, dy) <= BASE_R;
}
function segHitsRect(p, q, r) {
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dy = q.y - p.y;
  for (const [d, lo, hi] of [[dx, r.x - p.x, r.x + r.w - p.x], [dy, r.y - p.y, r.y + r.h - p.y]]) {
    if (Math.abs(d) < 1e-9) { if (lo > 0 || hi < 0) return false; continue; }
    const a = lo / d, b = hi / d;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    if (t0 > t1) return false;
  }
  return true;
}
// 13.10: a terrain area neither model is in blocks the line between them
const lineClear = (G, a, b) => !G.map.areas.some(r => !inArea(a, r) && !inArea(b, r) && segHitsRect(a, b, r));
// 13.09: in a ruin and hasn't shot this turn or last turn
const canHide = (G, u) => u.lastShot < G.turnNo - 1;
function sees(G, a, b, target) {
  if (!lineClear(G, a, b)) return false;
  return !(canHide(G, target) && G.map.areas.some(r => inArea(b, r)) && mdist(a, b) > DETECTION);
}
// 13.08: every target model must be in terrain or screened from the shooter
function hasCover(G, u, t) {
  const eye = u.models.reduce((best, m) => nearest(m, t) < nearest(best, t) ? m : best, u.models[0]);
  return t.models.every(m => G.map.areas.some(r => inArea(m, r)) || !lineClear(G, eye, m));
}
const nearest = (m, t) => Math.min(...t.models.map(x => mdist(m, x)));
const shooters = (G, u, t) => u.models.filter(m => t.models.some(x => mdist(m, x) <= u.ranged.range && sees(G, m, x, t))).length;
const fighters = (u, t) => u.models.filter(m => t.models.some(x => mdist(m, x) <= ENGAGE)).length;

// Why a unit can't shoot, or null if it can (10.02-10.05)
function whyNoShoot(G, u) {
  if (u.moved === 'advance') return 'it Advanced, and has no [ASSAULT] weapons';
  if (u.moved === 'fallback') return 'it Fell Back this turn';
  if (isEngaged(G, u)) return 'it is engaged in melee';
  return null;
}
// Why this unit can't shoot that target (04.02)
function whyNoTarget(G, u, t) {
  if (isEngaged(G, t)) return 'engaged in melee, so nobody can shoot it';
  if (shooters(G, u, t)) return null;
  const inRange = u.models.flatMap(m => t.models.filter(x => mdist(m, x) <= u.ranged.range).map(x => [m, x]));
  if (!inRange.length) return `out of range (${gapBetween(u, t).toFixed(1)}", needs ${u.ranged.range}")`;
  if (inRange.some(([m, x]) => lineClear(G, m, x))) return `Hidden in a ruin: get within ${DETECTION}"`;
  return 'a ruin blocks line of sight';
}
function whyNoCharge(G, u) {                                             // 11.02
  if (u.moved === 'advance') return 'it Advanced this turn';
  if (u.moved === 'fallback') return 'it Fell Back this turn';
  if (isEngaged(G, u)) return 'it is already engaged';
  if (!foes(G, u).some(v => gapBetween(u, v) <= 12)) return 'no enemy is within 12"';
  return null;
}

// ---------- moving ----------
const shifted = (u, dx, dy) => ({ ...u, models: u.models.map(m => ({ ...m, x: m.x + dx, y: m.y + dy })) });
// Returns null if legal, else the reason. chargeTarget: engaging it is allowed.
function whyIllegal(G, u, dx, dy, max, chargeTarget) {
  if (Math.hypot(dx, dy) > max + 0.01) return `That's further than ${max}"`;
  const s = shifted(u, dx, dy);
  if (s.models.some(m => m.x < BASE_R || m.y < BASE_R || m.x > G.map.w - BASE_R || m.y > G.map.h - BASE_R)) return 'Off the edge of the battlefield';
  for (const v of alive(G)) {
    if (v.id === u.id) continue;
    if (s.models.some(m => v.models.some(x => Math.hypot(m.x - x.x, m.y - x.y) < 2 * BASE_R - 0.02))) return `No room: ${v.short} are standing there`;
    if (v.side === u.side) continue;
    if (v !== chargeTarget && gapBetween(s, v) <= ENGAGE) return `Too close to ${v.short}. You can't end within 2" of an enemy`;
    if (v !== chargeTarget && u.models.some(m => v.models.some(x => {
      const l2 = dx * dx + dy * dy; if (!l2) return false;
      const t = Math.max(0, Math.min(1, ((x.x - m.x) * dx + (x.y - m.y) * dy) / l2));
      return Math.hypot(m.x + t * dx - x.x, m.y + t * dy - x.y) < 2 * BASE_R;
    }))) return `You can't move through ${v.short}`;
  }
  return null;
}
function applyMove(u, dx, dy) { u.models.forEach(m => { m.x += dx; m.y += dy; }); }
// Best legal charge position: engages the target, most models fighting
function findCharge(G, u, t, max) {
  if (gapBetween(u, t) > max) return null;                               // 11.04: target must be within the roll
  let best = null;
  for (let r = 0.5; r <= max; r += 0.5) for (let i = 0; i < 48; i++) {
    const a = i * Math.PI / 24, dx = Math.cos(a) * r, dy = Math.sin(a) * r, s = shifted(u, dx, dy);
    const g = gapBetween(s, t);
    if (g > 1 || whyIllegal(G, u, dx, dy, max, t)) continue;
    const score = fighters(s, t) * 10 - r - g;
    if (!best || score > best.score) best = { dx, dy, score };
  }
  return best;
}

// ---------- objectives ----------
function ocOn(G, area, side) {                                           // 14.02
  return alive(G, side).reduce((sum, u) => sum + (u.shocked ? 0 : u.OC * u.models.filter(m => inArea(m, area)).length), 0);
}
function controller(G, area) {
  const p = ocOn(G, area, 'p'), e = ocOn(G, area, 'e');
  return p > e ? 'p' : e > p ? 'e' : null;
}
const objectives = G => G.map.areas.filter(a => a.obj);
const held = (G, side) => objectives(G).filter(a => controller(G, a) === side).length;

// ---------- damage ----------
// 05.04: each failed save hits ONE model, wounded first. Extra damage is lost.
function takeDamage(u, fails, D) {
  let killed = 0;
  for (let i = 0; i < fails && u.models.length; i++) {
    let k = u.models.findIndex(m => m.w < u.W);
    if (k < 0) k = u.models.length - 1;
    u.models[k].w -= D;
    if (u.models[k].w <= 0) { u.models.splice(k, 1); killed++; }
  }
  return killed;
}
function expectedDamage(w, attacks, t, cover) {
  return attacks * chance(hitNeed(w.skill, cover)) * chance(woundNeed(w.S, t.T)) * (1 - chance(saveNeed(t.Sv, w.AP, t.Inv))) * Math.min(w.D, t.W);
}
const isHalf = u => u.start === 1 ? u.models[0].w * 2 <= u.W : u.models.length * 2 <= u.start;

// ---------- what a sensible player would do (enemy AI + your hints) ----------
function bestShot(G, u) {
  let best = null;
  for (const t of foes(G, u)) {
    if (isEngaged(G, t)) continue;
    const n = shooters(G, u, t);
    if (!n) continue;
    const cover = hasCover(G, u, t), dmg = expectedDamage(u.ranged, n * u.ranged.A, t, cover);
    const onObj = objectives(G).some(a => t.models.some(m => inArea(m, a)));
    const score = dmg + (onObj ? 0.7 : 0);
    if (!best || score > best.score) best = { t, n, cover, dmg, score };
  }
  return best;
}
function scorePosition(G, u, s) {
  const G2 = { ...G, units: G.units.map(v => v.id === u.id ? s : v) };
  let score = 0;
  const onObj = objectives(G).filter(a => s.models.some(m => inArea(m, a)));
  for (const a of objectives(G)) { const c = controller(G2, a); score += c === u.side ? 4 : c ? -2 : 0; }
  if (!onObj.length) {
    const c = s.models[Math.floor(s.models.length / 2)];
    score -= 0.35 * Math.min(...objectives(G).filter(a => controller(G2, a) !== u.side).map(a => Math.hypot(c.x - a.x - a.w / 2, c.y - a.y - a.h / 2)), 20);
  }
  const shot = bestShot(G2, s);
  if (shot) score += shot.dmg;
  for (const v of foes(G, u)) {
    const n = shooters(G2, v, s);
    if (n) score -= 0.5 * expectedDamage(v.ranged, n * v.ranged.A, s, hasCover(G2, v, s));
    if (u.brawler) score -= 0.12 * gapBetween(s, v);
  }
  return score;
}
function bestMove(G, u) {
  if (isEngaged(G, u)) return { type: 'stationary', dx: 0, dy: 0 };
  let best = { type: 'stationary', dx: 0, dy: 0, score: scorePosition(G, u, u) };
  for (const r of [u.M / 3, u.M * 2 / 3, u.M]) for (let i = 0; i < 16; i++) {
    const dx = Math.cos(i * Math.PI / 8) * r, dy = Math.sin(i * Math.PI / 8) * r;
    if (whyIllegal(G, u, dx, dy, u.M)) continue;
    const score = scorePosition(G, u, shifted(u, dx, dy));
    if (score > best.score + 0.05) best = { type: 'normal', dx, dy, score };
  }
  return best;
}
function bestCharge(G, u) {
  let best = null;
  for (const t of foes(G, u)) {
    const gap = gapBetween(u, t);
    if (gap > 12) continue;
    const give = expectedDamage(u.melee, Math.min(u.models.length, 10) * u.melee.A, t);
    const take = expectedDamage(t.melee, t.models.length * t.melee.A, u);
    const score = chargeOdds(gap) * (give - take * 0.5);
    if (chargeOdds(gap) >= 0.4 && score > 0.4 && (!best || score > best.score)) best = { t, gap, score };
  }
  return best;
}

// ============================================================
// GAME FLOW. `io` supplies decisions and dice, so the same rules
// run on screen and in the automated tests.
// ============================================================
async function attack(G, io, u, t, w, kind) {
  const melee = kind === 'fight';
  const models = melee ? fighters(u, t) : shooters(G, u, t);
  if (!models) return;
  const n = models * w.A, cover = !melee && hasCover(G, u, t), snap = kind === 'overwatch';
  const base = { u, t, w, kind, cover, models };
  if (!melee) u.lastShot = G.turnNo;
  await io.attackStart({ ...base, n });
  const pass = (dice, need) => dice.filter(d => d !== 1 && (d === 6 || d >= need)).length;

  const hn = snap ? 6 : hitNeed(w.skill, cover);
  const hits = pass(await io.roll({ ...base, stage: 'hit', by: u.side, n, need: hn, snap }), hn);
  const wn = woundNeed(w.S, t.T);
  const wounds = hits ? pass(await io.roll({ ...base, stage: 'wound', by: u.side, n: hits, need: wn }), wn) : 0;
  const sn = saveNeed(t.Sv, w.AP, t.Inv);
  let fails = 0;
  if (wounds) fails = (await io.roll({ ...base, stage: 'save', by: t.side, n: wounds, need: sn })).filter(d => d < sn).length;
  const killed = takeDamage(t, fails, w.D);
  G.kills[u.side] += killed;
  await io.attackEnd({ ...base, n, hits, wounds, fails, killed, dead: !t.models.length });
}

async function commandPhase(G, io) {
  G.cp.p++; G.cp.e++;                                                    // 08.02
  await io.phase('command');
  const side = G.active;
  for (const u of alive(G, side)) {
    if (u.side === 'p' && u.models.length < u.start || u.side === 'p' && u.models.some(m => m.w < u.W)) await reanimate(G, io, u);
  }
  for (const u of alive(G, side)) {                                      // 08.03
    if (!u.shocked && !isHalf(u)) continue;
    if (G.cp[side] >= 1 && !G.braveryUsed[side] && !u.shocked && await io.bravery(u)) {
      G.cp[side]--; G.braveryUsed[side] = true; u.shocked = false;
      continue;
    }
    const dice = await io.shock(u, rollN(2));
    u.shocked = dice[0] + dice[1] < u.Ld;
    await io.shockResult(u, dice);
  }
}
// Necron faction rule as this app teaches it: D3 wounds back per unit
async function reanimate(G, io, u) {
  let left = Math.ceil(d6() / 2), back = 0;
  const rolled = left;
  while (left > 0) {
    const hurt = u.models.find(m => m.w < u.W);
    if (hurt) { hurt.w++; left--; continue; }
    if (u.models.length >= u.start) break;
    const spot = spotBeside(G, u);
    if (!spot) break;
    u.models.push({ ...spot, w: 1 }); back++; left--;
  }
  await io.reanimated(u, rolled, back);
}
function spotBeside(G, u) {
  const others = alive(G);
  for (const m of u.models) for (let i = 0; i < 12; i++) {
    const p = { x: m.x + 1.4 * Math.cos(i * Math.PI / 6), y: m.y + 1.4 * Math.sin(i * Math.PI / 6) };
    if (p.x < BASE_R || p.y < BASE_R || p.x > G.map.w - BASE_R || p.y > G.map.h - BASE_R) continue;
    if (others.some(v => v.models.some(x => Math.hypot(x.x - p.x, x.y - p.y) < 2 * BASE_R + (v.side !== u.side ? ENGAGE : 0)))) continue;
    if (u.models.some(x => mdist(x, p) > 9)) continue;                   // 03.03 coherency
    return p;
  }
  return null;
}

async function movementPhase(G, io) {
  await io.phase('movement');
  const todo = alive(G, G.active).map(u => u.id);
  while (todo.length) {
    const mv = await io.move(G, todo);                                   // {id,type,dx,dy}
    const u = G.units.find(x => x.id === mv.id);
    applyMove(u, mv.dx, mv.dy);
    u.moved = mv.type;
    todo.splice(todo.indexOf(mv.id), 1);
    await io.movedUnit(u, mv);
  }
  const other = G.active === 'p' ? 'e' : 'p';                            // 15.08 Fire Overwatch
  if (G.cp[other] >= 1) {
    const pick = await io.overwatch(G, other);
    if (pick) { G.cp[other]--; await attack(G, io, pick.u, pick.t, pick.u.ranged, 'overwatch'); }
  }
}
async function shootingPhase(G, io) {
  await io.phase('shooting');
  const done = new Set();
  for (;;) {
    const can = alive(G, G.active).filter(u => !done.has(u.id) && !whyNoShoot(G, u) && foes(G, u).some(t => !whyNoTarget(G, u, t)));
    if (!can.length) return;
    const pick = await io.shoot(G, can);
    if (!pick) return;
    done.add(pick.u.id);
    await attack(G, io, pick.u, pick.t, pick.u.ranged, 'shoot');
  }
}
async function chargePhase(G, io) {
  await io.phase('charge');
  const done = new Set();
  for (;;) {
    const can = alive(G, G.active).filter(u => !done.has(u.id) && !whyNoCharge(G, u));
    if (!can.length) return;
    const pick = await io.charge(G, can);
    if (!pick) return;
    done.add(pick.u.id);
    const dice = await io.chargeRoll(pick.u, pick.t, gapBetween(pick.u, pick.t));
    const spot = findCharge(G, pick.u, pick.t, dice[0] + dice[1]);
    if (spot) { applyMove(pick.u, spot.dx, spot.dy); pick.u.charged = pick.u.fightsFirst = true; }
    await io.chargeResult(pick.u, pick.t, dice, !!spot);
  }
}
async function fightPhase(G, io) {                                       // 12.04
  await io.phase('fight');
  const done = new Set();
  let side = G.active;
  const ready = s => alive(G, s).filter(u => !done.has(u.id) && isEngaged(G, u));
  for (;;) {
    const flip = side === 'p' ? 'e' : 'p';
    const first = s => ready(s).filter(u => u.fightsFirst);
    const anyFirst = first(side).length + first(flip).length > 0;
    const pool = anyFirst ? first(side) : ready(side);
    if (!pool.length) {
      if (!(anyFirst ? first(flip) : ready(flip)).length) return;
      side = flip; continue;
    }
    const pick = await io.fight(G, pool);
    done.add(pick.u.id);
    await attack(G, io, pick.u, pick.t, pick.u.melee, 'fight');
    side = flip;
  }
}

const wiped = G => !alive(G, 'p').length || !alive(G, 'e').length;
async function playGame(G, io) {
  for (G.round = 1; G.round <= G.rounds; G.round++) {
    for (const side of ['p', 'e']) {
      G.active = side; G.turnNo++;
      G.units.forEach(u => { u.moved = 'none'; u.charged = false; u.fightsFirst = false; });
      for (const [name, run] of [['command', commandPhase], ['movement', movementPhase], ['shooting', shootingPhase], ['charge', chargePhase], ['fight', fightPhase]]) {
        G.phase = name; G.used = {};
        await run(G, io);
        if (wiped(G)) break;
      }
      const n = held(G, side);
      G.vp[side] += n * VP_PER_OBJECTIVE;
      await io.score(side, n);
      if (wiped(G)) {
        // Nobody left to contest: the survivor holds everything in the rounds that remain
        const s = alive(G, 'p').length ? 'p' : 'e';
        G.vp[s] += (G.rounds - G.round) * VP_PER_OBJECTIVE * objectives(G).length;
        G.over = true; G.wiped = s;
        return io.end();
      }
    }
  }
  G.round = G.rounds; G.over = true;
  return io.end();
}

// Decisions made by the AI, used for the enemy
const AI = {
  move: (G, todo) => {
    const u = G.units.find(x => x.id === todo[0]);
    return { id: u.id, ...bestMove(G, u) };
  },
  shoot: (G, can) => {
    const picks = can.map(u => ({ u, ...bestShot(G, u) })).filter(p => p.t).sort((a, b) => b.dmg - a.dmg);
    return picks[0] || null;
  },
  charge: (G, can) => {
    const picks = can.map(u => ({ u, ...bestCharge(G, u) })).filter(p => p.t).sort((a, b) => b.score - a.score);
    return picks[0] || null;
  },
  fight: (G, pool) => {
    const all = [];
    pool.forEach(u => foes(G, u).forEach(t => { const n = fighters(u, t); if (n) all.push({ u, t, dmg: expectedDamage(u.melee, n * u.melee.A, t) }); }));
    return all.sort((a, b) => b.dmg - a.dmg)[0];
  }
};

if (typeof module !== 'undefined') module.exports = { hitNeed, woundNeed, saveNeed, chargeOdds, makeUnit, newGame, MAP, PROFILES, mdist, gapBetween, inArea, lineClear, sees, hasCover, shooters, fighters, isEngaged, whyNoShoot, whyNoTarget, whyNoCharge, whyIllegal, shifted, applyMove, findCharge, ocOn, controller, held, takeDamage, isHalf, bestMove, bestShot, bestCharge, playGame, fightPhase, AI, rollN, alive, reanimate };
