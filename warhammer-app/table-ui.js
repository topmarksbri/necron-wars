// ============================================================
// TABLE UI — board, dice calls, and the playable battle
// ============================================================
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wait = ms => new Promise(r => setTimeout(r, ms));
const inches = n => `${n.toFixed(1)}"`;
const T_PHASE = { command: ['⚙️', 'Command'], movement: ['👣', 'Move'], shooting: ['🎯', 'Shoot'], charge: ['⚡', 'Charge'], fight: ['⚔️', 'Fight'] };

// Draw buttons into `el`; resolves with the chosen button's value
function choose(el, html, buttons) {
  return new Promise(resolve => {
    el.innerHTML = html + `<div class="t-btns">${buttons.map((b, i) =>
      `<button class="t-btn ${b.main ? 'main' : ''}" data-i="${i}">${b.label}${b.sub ? `<small>${b.sub}</small>` : ''}</button>`).join('')}</div>`;
    el.scrollTop = 0;
    el.querySelectorAll('.t-btn').forEach(b => b.onclick = () => resolve(buttons[+b.dataset.i].value));
  });
}

// ---------- BOARD ----------
function drawBoard(svg, G, opts = {}) {
  const { w, h, areas } = G.map;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  let s = `<rect width="${w}" height="${h}" class="b-ground"/>`;
  for (let i = 6; i < w; i += 6) s += `<line x1="${i}" x2="${i}" y1="0" y2="${h}" class="b-grid"/>`;
  for (let i = 6; i < h; i += 6) s += `<line y1="${i}" y2="${i}" x1="0" x2="${w}" class="b-grid"/>`;
  for (const a of areas) {
    const c = a.obj ? controller(G, a) : null;
    s += `<g class="b-area ${a.obj ? 'obj' : ''} ${c ? 'ctl-' + c : ''}"><rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" rx=".3"/>
      <path d="M${a.x + .3} ${a.y + 2}v-1.7h2M${a.x + a.w - .3} ${a.y + a.h - 2}v1.7h-2"/>`;
    if (a.obj) s += `<text x="${a.x + a.w / 2}" y="${a.y + a.h / 2 + .8}" class="b-letter">${a.id}</text>
      <text x="${a.x + a.w / 2}" y="${a.y - .35}" class="b-oc">OC ${ocOn(G, a, 'p')} v ${ocOn(G, a, 'e')}</text>`;
    s += '</g>';
  }
  if (opts.zone) s += `<rect class="b-zone" x="${opts.zone.x}" y="${opts.zone.y}" width="${opts.zone.w}" height="${opts.zone.h}"/>`;
  for (const u of alive(G)) {
    const cls = ['b-unit', u.side, opts.selected === u.id ? 'sel' : '', (opts.active || []).includes(u.id) ? 'can' : '', (opts.targets || []).includes(u.id) ? 'tgt' : ''].join(' ');
    s += `<g class="${cls}" data-unit="${u.id}">`;
    if (u.side === 'e' && opts.bubbles) s += u.models.map(m => `<circle cx="${m.x}" cy="${m.y}" r="${BASE_R + ENGAGE}" class="b-bubble"/>`).join('');
    s += u.models.map(m => `<circle cx="${m.x}" cy="${m.y}" r="${BASE_R}" class="b-model"/>${m.w < u.W ? `<text x="${m.x}" y="${m.y + .32}" class="b-wounds">${m.w}</text>` : ''}`).join('');
    const mx = u.models.reduce((t, m) => t + m.x, 0) / u.models.length, top = Math.min(...u.models.map(m => m.y));
    const name = (u.shocked ? '😱 ' : '') + u.short;
    s += `<text x="${Math.max(3, Math.min(w - 3, mx))}" y="${Math.max(1, top - .85)}" class="b-name">${name}</text></g>`;
  }
  s += '<g class="b-overlay"></g>';
  svg.innerHTML = s;
}
const svgPoint = (svg, e) => {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return { x: p.x, y: p.y };
};
const unitAt = (G, p, ids) => {
  let best = null;
  for (const u of alive(G)) if (!ids || ids.includes(u.id)) for (const m of u.models) {
    const d = Math.hypot(m.x - p.x, m.y - p.y);
    if (d < 1.8 && (!best || d < best.d)) best = { u, d };
  }
  return best && best.u;
};
// Ghost of a move being planned, with the tape measure
function drawGhost(svg, G, u, dx, dy, max, bad) {
  const layer = svg.querySelector('.b-overlay'), c = centre(u), len = Math.hypot(dx, dy);
  layer.innerHTML = `<circle cx="${c.x}" cy="${c.y}" r="${max}" class="b-reach"/>` + (len < 0.05 ? '' :
    `<line x1="${c.x}" y1="${c.y}" x2="${c.x + dx}" y2="${c.y + dy}" class="b-tape"/>` +
    u.models.map(m => `<circle cx="${m.x + dx}" cy="${m.y + dy}" r="${BASE_R}" class="b-ghost ${bad ? 'bad' : ''}"/>`).join('') +
    `<text x="${c.x + dx / 2 + .5}" y="${c.y + dy / 2}" class="b-len">${inches(len)}</text>`);
}
const centre = u => ({ x: u.models.reduce((t, m) => t + m.x, 0) / u.models.length, y: u.models.reduce((t, m) => t + m.y, 0) / u.models.length });

// What this position would mean, in plain words
function readout(G, u, dx, dy, type) {
  const s = shifted(u, dx, dy), G2 = { ...G, units: G.units.map(v => v.id === u.id ? s : v) }, out = [];
  objectives(G).filter(a => s.models.some(m => inArea(m, a))).forEach(a => {
    const p = ocOn(G2, a, 'p'), e = ocOn(G2, a, 'e');
    out.push([p > e ? 'good' : 'bad', `Objective ${a.id}: your OC ${p} v ${e}${p > e ? ', you control it' : p === e ? ', tied so nobody controls it' : ''}`]);
  });
  if (type !== 'advance' && type !== 'fallback') foes(G2, s).forEach(t => {
    const why = whyNoTarget(G2, s, t);
    out.push(why ? ['dim', `${t.short}: ${why}`] : ['good', `${shooters(G2, s, t)}/${s.models.length} can shoot ${t.short}${hasCover(G2, s, t) ? ' (in cover, -1 to your BS)' : ''}`]);
  }); else out.push(['bad', 'No shooting or charging this turn']);
  const seen = foes(G2, s).filter(v => shooters(G2, v, s));
  out.push(!seen.length ? ['good', 'No enemy can shoot you here as things stand']
    : [seen.every(v => hasCover(G2, v, s)) ? 'good' : 'dim', `${seen.map(v => v.short).join(' & ')} can shoot you${seen.every(v => hasCover(G2, v, s)) ? ', but you have cover' : ' in the open'}`]);
  return `<ul class="t-read">${out.map(([c, t]) => `<li class="${c}">${t}</li>`).join('')}</ul>`;
}

// Drag a unit, or tap where it should go. Resolves on confirm.
// cfg: {ids, max(u), type(u), actions(u), check(G), intro}
function planMove(svg, panel, G, cfg) {
  return new Promise(resolve => {
    let u = null, dx = 0, dy = 0, dragging = null, type = 'normal', max = 0;
    const paint = () => {
      drawBoard(svg, G, { active: cfg.ids, selected: u && u.id, bubbles: true, zone: cfg.zone });
      if (!u) return;
      // Not moving is always allowed, unless they've chosen to Fall Back
      const still = Math.hypot(dx, dy) < 0.05 && type !== 'fallback';
      const bad = still ? null : whyIllegal(G, u, dx, dy, max);
      drawGhost(svg, G, u, dx, dy, max, bad);
      panel.querySelector('.t-live').innerHTML = bad ? `<div class="t-bad">✋ ${bad}</div>` : readout(G, u, dx, dy, type);
      panel.querySelector('[data-a=ok]').disabled = !!bad;
      panel.querySelector('[data-a=ok]').textContent = Math.hypot(dx, dy) < 0.05 ? 'Stay here' : `Confirm ${inches(Math.hypot(dx, dy))} move`;
    };
    const finish = r => { svg.onpointerdown = svg.onpointermove = svg.onpointerup = svg.onpointercancel = null; resolve(r); };
    const select = unit => {
      u = unit; dx = dy = 0;
      type = isEngaged(G, u) ? 'stationary' : 'normal';
      max = type === 'normal' ? u.M : 0;
      panelFor();
    };
    const panelFor = () => {
      const eng = isEngaged(G, u);
      panel.innerHTML = `<div class="t-head">${u.icon} ${u.name} <button class="t-link" data-a="card">datasheet</button></div>
        <div class="t-sub">${eng && type === 'stationary' ? 'Engaged in melee: stay and fight, or Fall Back.' : type === 'advance' ? `Advanced: up to ${max}", but no shooting or charging.` : type === 'fallback' ? `Falling back: up to ${max}", but no shooting or charging.` : `Drag them, or tap where they should go. Up to ${max}".`}</div>
        <div class="t-btns">
        <button class="t-btn main" data-a="ok"></button>
        ${cfg.advance !== false && !eng && type === 'normal' ? '<button class="t-btn" data-a="adv">⚡ Advance<small>+D6", no shoot or charge</small></button>' : ''}
        ${eng && type === 'stationary' ? `<button class="t-btn" data-a="fb">🔙 Fall Back<small>up to ${u.M}", no shoot or charge</small></button>` : ''}
        ${type === 'fallback' ? '<button class="t-btn" data-a="undo">↩ Stay and fight</button>' : ''}
        ${cfg.hint !== false && type === 'normal' ? '<button class="t-btn" data-a="hint">💡 Suggest</button>' : ''}</div><div class="t-live"></div>`;
      panel.querySelectorAll('[data-a]').forEach(b => b.onclick = () => act(b.dataset.a));
      paint();
    };
    const act = a => {
      if (a === 'ok') { const moved = Math.hypot(dx, dy) >= 0.05; return finish({ id: u.id, type: moved || type === 'advance' ? type : 'stationary', dx: moved ? dx : 0, dy: moved ? dy : 0 }); }
      if (a === 'adv') { const r = d6(); type = 'advance'; max = u.M + r; cfg.ids = [u.id]; showToast(`⚡ Advance roll: ${r}. Move up to ${max}"`); return panelFor(); }
      if (a === 'fb') { type = 'fallback'; max = u.M; return panelFor(); }
      if (a === 'undo') return select(u);
      if (a === 'card') return showDatasheet(u);
      if (a === 'hint') { const b = bestMove(G, u); dx = b.dx; dy = b.dy; paint(); panel.querySelector('.t-live').insertAdjacentHTML('afterbegin', '<div class="t-tip">💡 I\'d weigh objectives first, then shots, then cover. Read off why below, and change it if you disagree.</div>'); }
    };
    const clampTo = (x, y) => { const l = Math.hypot(x, y), k = l > max ? max / l : 1; dx = x * k; dy = y * k; paint(); };
    svg.onpointerdown = e => {
      const p = svgPoint(svg, e), hit = unitAt(G, p);
      if (hit && cfg.ids.includes(hit.id)) {
        if (!u || hit.id !== u.id) select(hit);
        dragging = { x: p.x - dx, y: p.y - dy };
        try { svg.setPointerCapture(e.pointerId); } catch (_) {}
      } else if (hit && hit.side === 'e') showDatasheet(hit);
      else if (u && max) {
        const c = centre(u);
        clampTo(p.x - c.x, p.y - c.y);
        dragging = { x: p.x - dx, y: p.y - dy };
      }
    };
    svg.onpointermove = e => { if (dragging && u && max) { const p = svgPoint(svg, e); clampTo(p.x - dragging.x, p.y - dragging.y); } };
    svg.onpointerup = svg.onpointercancel = () => { dragging = null; };
    select(G.units.find(x => x.id === cfg.ids[0]));
  });
}

// Tap one of the highlighted units
function tapUnit(svg, panel, G, ids, html, buttons, opts = {}) {
  return new Promise(resolve => {
    drawBoard(svg, G, { ...opts, targets: ids });
    const done = v => { svg.onpointerdown = null; resolve(v); };
    svg.onpointerdown = e => {
      const p = svgPoint(svg, e), hit = unitAt(G, p, ids) || unitAt(G, p);
      if (hit) ids.includes(hit.id) ? done(hit) : showDatasheet(hit);
    };
    choose(panel, html, buttons).then(done);
  });
}

function showDatasheet(u) {
  const row = w => `<tr><td>${w.name}</td><td>${w.range ? w.range + '"' : 'Melee'}</td><td>${w.A}</td><td>${w.skill}+</td><td>${w.S}</td><td>${w.AP}</td><td>${w.D}</td></tr>`;
  const el = document.createElement('div');
  el.className = 't-sheet';
  el.innerHTML = `<div class="t-sheet-card"><div class="t-head">${u.icon} ${u.name}</div>
    <div class="t-chips">${[['M', u.M + '"'], ['T', u.T], ['Sv', u.Sv + '+'], u.Inv && ['InSv', u.Inv + '+'], ['W', u.W], ['Ld', u.Ld + '+'], ['OC', u.shocked ? '-' : u.OC]].filter(Boolean).map(([k, v]) => `<span><b>${v}</b>${k}</span>`).join('')}</div>
    <table><tr><th></th><th>Range</th><th>A</th><th>BS/WS</th><th>S</th><th>AP</th><th>D</th></tr>${row(u.ranged)}${row(u.melee)}</table>
    <div class="t-sub">${u.models.length} of ${u.start} models left${u.shocked ? '. Battle-shocked: OC counts as nothing' : ''}</div>
    <button class="t-btn main">Close</button></div>`;
  el.onclick = e => { if (e.target === el || e.target.tagName === 'BUTTON') el.remove(); };
  document.body.appendChild(el);
}

// ---------- DICE: you say what's needed, then roll ----------
function explainNeed(c) {
  const { u, t, w } = c;
  if (c.stage === 'hit') return c.snap ? 'Overwatch is snap shooting: only unmodified 6s hit, whatever your BS.'
    : `${c.kind === 'fight' ? 'WS' : 'BS'} ${w.skill}+${c.cover ? `, made 1 worse because ${t.short} have cover = ${c.need}+` : ''}. ${c.cover ? '' : `You hit on ${c.need} or more.`}`;
  if (c.stage === 'wound') {
    const word = { 2: 'at least double', 3: 'higher than', 4: 'equal to', 5: 'lower than', 6: 'half or less of' }[c.need];
    return `S${w.S} v T${t.T}. Strength is ${word} Toughness, so ${c.need}+.`;
  }
  const armour = t.Sv - w.AP;
  if (c.need > 6) return `Sv ${t.Sv}+ with AP ${w.AP} would need ${armour}+, which a D6 can't roll. No save.`;
  return t.Inv && t.Inv < armour ? `Armour would be ${armour}+ after AP ${w.AP}, but the ${t.Inv}+ invulnerable save ignores AP.`
    : `Sv ${t.Sv}+${w.AP ? `, and AP ${w.AP} takes ${-w.AP} off the roll, so ${armour}+.` : ' and AP 0, so no change.'}`;
}
function statChips(c) {
  const { t, w } = c;
  const list = c.stage === 'hit' ? [[c.kind === 'fight' ? 'WS' : 'BS', w.skill + '+'], ['cover', c.kind === 'fight' ? 'n/a' : c.cover ? 'yes' : 'no'], ['shot type', c.snap ? 'snap' : 'normal']].slice(0, c.kind === 'fight' ? 1 : 3)
    : c.stage === 'wound' ? [['Strength', w.S], ['Toughness', t.T]]
    : [['Save', t.Sv + '+'], ['AP', w.AP], ...(t.Inv ? [['InSv', t.Inv + '+']] : [])];
  return `<div class="t-chips">${list.map(([k, v]) => `<span><b>${v}</b>${k}</span>`).join('')}</div>`;
}
const ASK = { hit: 'What do you need to hit?', wound: 'What do you need to wound?', save: 'What do you need to save?' };
const passes = (c, d) => c.stage === 'save' ? d >= c.need : d !== 1 && (d === 6 || d >= c.need);
function diceHTML(dice, c, animate) {
  return `<div class="t-dice">${dice.map((d, i) => `<span class="t-die ${passes(c, d) ? 'ok' : 'no'} ${animate ? 'spin' : ''}" style="animation-delay:${Math.min(i * 30, 400)}ms">${d}</span>`).join('')}</div>`;
}
// opts: {quick, tally, title, reroll(dice) -> bool, fixed}
async function callAndRoll(panel, c, opts = {}) {
  const title = opts.title || `${c.u.short} → ${c.t.short}`;
  const head = `<div class="t-head">${title}</div><div class="t-sub">${c.n} ${{ hit: 'attacks', wound: 'hits to turn into wounds', save: 'saves to make' }[c.stage]} · ${c.w.name}</div>`;
  let note = '';
  if (!opts.quick) {
    const nums = [2, 3, 4, 5, 6].map(n => ({ label: n + '+', value: n }));
    if (c.stage === 'save') nums.push({ label: 'No save', value: 7 });
    const said = await choose(panel, head + statChips(c) + `<div class="t-ask">${ASK[c.stage]}</div>`, nums);
    const right = said === c.need;
    if (opts.tally) opts.tally(c.stage, right);
    note = `<div class="${right ? 't-good' : 't-bad'}">${right ? '✓ Right.' : `✗ It's ${c.need > 6 ? 'no save' : c.need + '+'}.`} ${explainNeed(c)}</div>`;
  } else note = `<div class="t-sub">${explainNeed(c)}</div>`;
  const dice = rollN(c.n);
  for (let first = true; ; first = false) {
    const ok = dice.filter(d => passes(c, d)).length;
    const word = { hit: 'hit', wound: 'wound', save: 'saved' }[c.stage];
    const btns = [{ label: 'Continue', value: 'go', main: true }];
    if (opts.canReroll && opts.canReroll() && ok < dice.length && c.need <= 6) btns.push({ label: '🔁 Command Re-roll', sub: '1CP: re-roll one failed die', value: 're' });
    const pick = await choose(panel, head + note + diceHTML(dice, c, first) + `<div class="t-result"><b>${ok}</b> of ${dice.length} ${word}</div>`, btns);
    if (pick === 'go') return dice;
    opts.onReroll();
    dice[dice.findIndex(d => !passes(c, d))] = d6();
  }
}

// ============================================================
// THE BATTLE SCREEN
// ============================================================
const TABLE = { G: null, run: 0, quick: false, tally: null };
const tEl = id => document.getElementById(id);

function showTableScreen() {
  // A game in progress is still waiting on its panel; only draw the menu if there isn't one
  if (!TABLE.G) tableMenu();
}
function tableMenu() {
  TABLE.run++; TABLE.G = null;
  tEl('table-play').style.display = 'none';
  tEl('table-menu').style.display = 'block';
  tEl('table-menu').innerHTML = `<p class="t-intro">Move your army, take objectives, and out-score the Space Marines. They take their own turns, and you roll your own saves. Every roll, you say what you need first.</p>
    ${Object.entries(MISSIONS).map(([id, m]) => `<button class="t-mission" onclick="startTable('${id}')"><b>${m.name}</b><span>${m.desc}</span><em>+${m.xp} XP for a win</em></button>`).join('')}
    <details class="t-note"><summary>What's simplified?</summary>The turn order, attack rolls, cover, Hidden, engagement, charges and objective control follow the 11th Edition core rules. To keep it playable on a phone: units move as a block, there's no pile-in or consolidation, only three stratagems are in play (Command Re-roll, Insane Bravery, Fire Overwatch), and Reanimation is D3 wounds per unit. The mission (${VP_PER_OBJECTIVE}VP per objective at the end of your turn) is a training one. Unit stats are this app's, so check your own datasheets before a real game.</details>`;
}
async function startTable(missionId) {
  const G = TABLE.G = newGame(missionId), run = ++TABLE.run;
  TABLE.tally = { hit: [0, 0], wound: [0, 0], save: [0, 0] };
  tEl('table-menu').style.display = 'none';
  tEl('table-play').style.display = 'flex';
  tEl('table-log').innerHTML = '';
  await playGame(G, tableIO(G, run));
}
function quitTable() { if (!TABLE.G || TABLE.G.over || confirm('Leave this battle? Your progress in it will be lost.')) tableMenu(); }
function toggleQuick() {
  TABLE.quick = !TABLE.quick;
  tEl('table-quick').textContent = TABLE.quick ? '🎲 Auto-count: on' : '🎲 Auto-count: off';
}

function tableIO(G, run) {
  const svg = tEl('table-board'), panel = tEl('table-panel');
  // If the player quits, park this game's flow forever
  const live = async p => { const v = await p; return TABLE.run === run ? v : new Promise(() => {}); };
  const mine = () => G.active === 'p';
  const log = (html, cls = '') => { tEl('table-log').insertAdjacentHTML('afterbegin', `<div class="${cls}">${html}</div>`); };
  const refresh = opts => {
    drawBoard(svg, G, opts);
    tEl('table-score').innerHTML = `<span class="p">You ${G.vp.p}</span><span>Round ${Math.min(G.round, G.rounds)}/${G.rounds} · ${G.cp.p}CP</span><span class="e">${G.vp.e} Marines</span>`;
    tEl('table-phases').className = 't-phases ' + (mine() ? 'p' : 'e');
    tEl('table-phases').innerHTML = TPHASES.map(p => `<span class="${p === G.phase ? 'on' : ''}">${T_PHASE[p][0]} ${T_PHASE[p][1]}</span>`).join('');
  };
  const go = (html, label = 'Continue') => live(choose(panel, html, [{ label, value: 1, main: true }]));
  const canStrat = (u, name) => G.cp.p >= 1 && !u.shocked && !G.used[name];
  const reroll = u => ({ canReroll: () => canStrat(u, 'reroll'), onReroll: () => { G.cp.p--; G.used.reroll = true; refresh(); } });
  const tally = (stage, ok) => { TABLE.tally[stage][ok ? 0 : 1]++; grade(`c:${stage}`, ok); if (ok) addXP(2); };

  return {
    phase: async p => {
      refresh();
      if (p !== 'command') return;
      log(`<b>Round ${G.round}: ${mine() ? 'your turn' : 'Space Marines\' turn'}</b>`, 'turn');
      await go(mine()
        ? `<div class="t-head">Round ${G.round}: your turn</div><div class="t-sub">Both players gain 1CP. ${G.round === 1 ? 'You score 5VP for each objective (A, B, C) you control at the <b>end of your turn</b>. Tap any unit to see its datasheet.' : `You hold ${held(G, 'p')} of 3 objectives.`}</div>`
        : `<div class="t-head e">Round ${G.round}: Space Marines' turn</div><div class="t-sub">Both players gain 1CP. Watch where they go, and be ready to roll your saves.</div>`, mine() ? 'Begin turn' : 'Brace yourself');
    },
    reanimated: async (u, rolled, back) => {
      refresh(); log(`${u.short} reanimate: ${rolled} wound${rolled > 1 ? 's' : ''} back${back ? `, ${back} model${back > 1 ? 's' : ''} stand up` : ''}`, 'p');
      await go(`<div class="t-head">☠️ Reanimation: ${u.short}</div><div class="t-sub">D3 roll: ${rolled}. ${back ? `${back} destroyed model${back > 1 ? 's return' : ' returns'} to the unit.` : 'Damaged models repair.'}</div>`);
    },
    bravery: async u => u.side === 'e' ? false : live(choose(panel, `<div class="t-head">😱 ${u.short} must take a battle-shock test</div><div class="t-sub">They're at half strength or below. Roll 2D6 and get ${u.Ld}+ (${Math.round(chargeOdds(u.Ld) * 100)}% chance), or their OC counts as nothing.</div>`,
      [{ label: 'Take the test', value: false, main: true }, { label: '🛡️ Insane Bravery', sub: '1CP: pass automatically, once per battle', value: true }])),
    shock: async (u, dice) => dice,
    shockResult: async (u, d) => {
      refresh(); log(`${u.short} battle-shock: ${d[0]}+${d[1]} = ${d[0] + d[1]}, needed ${u.Ld}. ${u.shocked ? 'Shocked!' : 'Passed'}`, u.side);
      await go(`<div class="t-head ${u.side}">${u.shocked ? '😱' : '💪'} ${u.short}: ${d[0]} + ${d[1]} = ${d[0] + d[1]}</div><div class="t-sub">Needed ${u.Ld}+. ${u.shocked ? 'Battle-shocked: they can\'t control objectives or be targeted by your side\'s stratagems.' : 'They hold their nerve.'}</div>`);
    },
    move: async (_, todo) => {
      if (mine()) { refresh(); return live(planMove(svg, panel, G, { ids: [...todo] })); }
      const mv = AI.move(G, todo), u = G.units.find(x => x.id === mv.id);
      refresh({ selected: u.id });
      drawGhost(svg, G, u, mv.dx, mv.dy, u.M);
      panel.innerHTML = `<div class="t-head e">${u.name} ${mv.type === 'normal' ? `move ${inches(Math.hypot(mv.dx, mv.dy))}` : isEngaged(G, u) ? 'stay locked in melee' : 'hold position'}</div>`;
      await live(wait(1100));
      return mv;
    },
    movedUnit: async (u, mv) => { refresh(); log(`${u.short}: ${mv.type === 'stationary' ? 'held position' : `${{ normal: 'moved', advance: 'Advanced', fallback: 'Fell Back' }[mv.type]} ${inches(Math.hypot(mv.dx, mv.dy))}`}`, u.side); },
    overwatch: async (_, side) => {
      if (side === 'e') return null;
      const opts = alive(G, 'p').filter(u => !u.shocked && !isEngaged(G, u)).map(u => {
        const t = foes(G, u).filter(v => gapBetween(u, v) <= 24 && !whyNoTarget(G, u, v)).sort((a, b) => shooters(G, u, b) - shooters(G, u, a))[0];
        return t && { u, t, n: shooters(G, u, t) * u.ranged.A };
      }).filter(Boolean);
      if (!opts.length) return null;
      return live(choose(panel, `<div class="t-head">Fire Overwatch? (you have ${G.cp.p}CP)</div><div class="t-sub">The enemy just finished moving. For 1CP a unit can shoot now, but snap shots only hit on 6s.</div>`,
        [{ label: 'Save my CP', value: null, main: true }, ...opts.map(o => ({ label: `${o.u.short} → ${o.t.short}`, sub: `${o.n} shots, about ${(o.n / 6).toFixed(1)} hits`, value: o }))]));
    },
    shoot: async (_, can) => {
      if (!mine()) { refresh(); return AI.shoot(G, can); }
      for (;;) {
        let u = can[0];
        if (can.length > 1) {
          u = await live(tapUnit(svg, panel, G, can.map(x => x.id), '<div class="t-head">🎯 Who shoots?</div><div class="t-sub">Tap a unit on the board or below.</div>', [...can.map(x => ({ label: `${x.icon} ${x.short}`, value: x })), { label: 'Done shooting', value: null }]));
          if (!u) return null;
        }
        const list = foes(G, u).map(t => ({ t, why: whyNoTarget(G, u, t) })), ok = list.filter(x => !x.why);
        const no = list.filter(x => x.why).map(x => `<li class="dim">${x.t.short}: ${x.why}</li>`).join('');
        const t = await live(tapUnit(svg, panel, G, ok.map(x => x.t.id), `<div class="t-head">${u.icon} ${u.short}: pick a target</div><div class="t-sub">${u.ranged.name}: ${u.ranged.range}", A${u.ranged.A}, BS ${u.ranged.skill}+, S${u.ranged.S}, AP ${u.ranged.AP}, D${u.ranged.D}</div>${no ? `<ul class="t-read">${no}</ul>` : ''}`,
          [...ok.map(({ t }) => ({ label: `${t.icon} ${t.short}`, sub: `${shooters(G, u, t) * u.ranged.A} shots · T${t.T} Sv${t.Sv}+${t.Inv ? ` InSv${t.Inv}+` : ''}${hasCover(G, u, t) ? ' · in cover' : ''}`, value: t })), { label: can.length > 1 ? '← Back' : 'Hold fire', value: null }], { selected: u.id }));
        if (t) return { u, t };
        if (can.length === 1) return null;
      }
    },
    charge: async (_, can) => {
      if (!mine()) { refresh(); return AI.charge(G, can); }
      const opts = [];
      can.forEach(u => foes(G, u).forEach(t => { const g = gapBetween(u, t); if (g <= 12) opts.push({ u, t, g }); }));
      opts.sort((a, b) => a.g - b.g);
      refresh({ active: can.map(u => u.id) });
      return live(choose(panel, '<div class="t-head">⚡ Charge?</div><div class="t-sub">Roll 2D6: you need at least the distance. Chargers fight first, but the survivors hit back.</div>',
        [...opts.slice(0, 5).map(o => ({ label: `${o.u.short} → ${o.t.short}`, sub: `${inches(o.g)} away, needs ${Math.ceil(o.g)}+ (${Math.round(chargeOdds(o.g) * 100)}%)`, value: o })), { label: 'No charges', value: null, main: true }]));
    },
    chargeRoll: async (u, t, gap) => {
      let d = rollN(2);
      if (!mine()) return d;
      const show = () => `<div class="t-head">⚡ ${u.short} charge ${t.short}</div><div class="t-dice"><span class="t-die spin">${d[0]}</span><span class="t-die spin">${d[1]}</span></div><div class="t-result"><b>${d[0] + d[1]}"</b> rolled, ${inches(gap)} needed</div>`;
      if (d[0] + d[1] < gap && canStrat(u, 'reroll') && await live(choose(panel, show(), [{ label: '🔁 Command Re-roll', sub: `1CP: re-roll both dice (${Math.round(chargeOdds(gap) * 100)}%)`, value: true, main: true }, { label: 'Accept it', value: false }]))) {
        G.cp.p--; G.used.reroll = true; d = rollN(2); refresh();
      }
      await go(show());
      return d;
    },
    chargeResult: async (u, t, d, ok) => {
      refresh(); log(`${u.short} charge ${t.short}: rolled ${d[0] + d[1]}. ${ok ? 'In!' : 'Failed'}`, u.side);
      await go(`<div class="t-head ${u.side}">${ok ? '💥' : '💨'} ${u.short} ${ok ? 'crash into' : 'fail to reach'} ${t.short}</div><div class="t-sub">Rolled ${d[0]} + ${d[1]}. ${ok ? 'They have Fights First this turn.' : 'A failed charge doesn\'t move at all.'}</div>`);
    },
    fight: async (_, pool) => {
      refresh();
      if (pool[0].side === 'e') return AI.fight(G, pool);
      const opts = [];
      pool.forEach(u => foes(G, u).forEach(t => { const n = fighters(u, t); if (n) opts.push({ u, t, n }); }));
      if (opts.length === 1) return opts[0];
      return live(choose(panel, '<div class="t-head">⚔️ Pick a unit to fight</div><div class="t-sub">Players alternate, so your most important fight should go first.</div>',
        opts.map(o => ({ label: `${o.u.short} → ${o.t.short}`, sub: `${o.n * o.u.melee.A} attacks`, value: o }))));
    },
    attackStart: async c => {
      refresh({ selected: c.u.id, targets: [c.t.id] });
      if (c.u.side === 'e') await go(`<div class="t-head e">${c.kind === 'fight' ? '⚔️' : '🎯'} ${c.u.short} ${c.kind === 'fight' ? 'fight' : 'shoot'} your ${c.t.short}</div><div class="t-sub">${c.n} attacks with ${c.w.name}: S${c.w.S}, AP ${c.w.AP}, D${c.w.D}.${c.cover ? ' Your cover makes them harder to land.' : ''}</div>`, 'Roll their dice');
    },
    roll: async c => {
      if (c.by === 'p') return live(callAndRoll(panel, c, { quick: TABLE.quick, tally, ...reroll(c.stage === 'save' ? c.t : c.u) }));
      const dice = rollN(c.n);
      const ok = dice.filter(d => passes(c, d)).length;
      await go(`<div class="t-head e">${c.stage === 'save' ? `${c.t.short} save` : `${c.u.short}: ${c.stage} rolls`} on ${c.need > 6 ? 'nothing' : c.need + '+'}</div><div class="t-sub">${explainNeed(c).replace('You hit', 'They hit')}</div>${diceHTML(dice, c, true)}<div class="t-result"><b>${ok}</b> of ${c.n} ${{ hit: 'hit', wound: 'wound', save: 'saved' }[c.stage]}</div>`);
      return dice;
    },
    attackEnd: async c => {
      refresh();
      const line = `${c.n} attacks → ${c.hits} hit → ${c.wounds} wound → ${c.fails} unsaved → ${c.killed} destroyed`;
      log(`${c.u.short} v ${c.t.short}: ${line}`, c.u.side);
      const spill = c.fails && c.w.D > 1 && c.t.W < c.w.D * c.fails && c.killed ? ' Leftover damage from one attack never carries over to the next model.' : '';
      await go(`<div class="t-head ${c.u.side}">${c.dead ? `💀 ${c.t.name} wiped out!` : c.killed ? `${c.killed} of the ${c.t.short} destroyed` : `${c.t.short} lose nobody`}</div><div class="t-funnel">${line}</div><div class="t-sub">${spill}</div>`);
    },
    score: async (side, n) => {
      refresh(); log(`${side === 'p' ? 'You' : 'Marines'} hold ${n}: +${n * VP_PER_OBJECTIVE}VP`, side);
      await go(`<div class="t-head ${side}">🏆 ${side === 'p' ? 'You' : 'Space Marines'} score ${n * VP_PER_OBJECTIVE}VP</div><div class="t-sub">${objectives(G).map(a => `${a.id}: OC ${ocOn(G, a, 'p')} v ${ocOn(G, a, 'e')}`).join(' · ')}</div>`);
    },
    end: async () => {
      refresh();
      const win = G.vp.p > G.vp.e, draw = G.vp.p === G.vp.e, xp = win ? MISSIONS[G.mission].xp : 75;
      addXP(xp);
      if (win) unlockAchievement('table_win');
      completeNode(`battle:${G.mission}`); recordDay(); tellStreak();
      const t = TABLE.tally, tot = Object.values(t).reduce((a, [r, w]) => [a[0] + r, a[1] + r + w], [0, 0]);
      const weak = Object.entries(t).filter(([, [r, w]]) => w).sort((a, b) => b[1][1] / (b[1][0] + b[1][1]) - a[1][1] / (a[1][0] + a[1][1]))[0];
      const drill = weak && { hit: 'lesson_shooting', wound: 'lesson_shooting', save: 'lesson_saves' }[weak[0]];
      const pick = await live(choose(panel, `<div class="t-head">${win ? '💚 Victory!' : draw ? '⚖️ A draw' : '💀 Defeat, for now'} ${G.vp.p} - ${G.vp.e}</div>
        <div class="t-sub">${G.wiped ? 'One army was wiped out, so the survivor scored every objective for the remaining rounds. ' : ''}Destroyed: ${G.kills.p}. Lost: ${G.kills.e}. +${xp} XP.${G.kills.p > G.kills.e && !win ? ' You killed more and still didn\'t win: objectives decide games.' : ''}</div>
        ${tot[1] ? `<div class="t-sub">You called <b>${tot[0]} of ${tot[1]}</b> rolls correctly.${weak ? ` Trickiest: ${weak[0]} rolls.` : ' Flawless.'}</div>` : ''}`,
        [{ label: 'Play again', value: 'again', main: true }, ...(drill ? [{ label: `Practise ${weak[0]} rolls`, value: drill }] : []), { label: 'Back to path', value: 'home' }]));
      tableMenu();
      if (pick === 'home') showScreen('home'); else if (pick !== 'again') playDrill(pick);
    }
  };
}
