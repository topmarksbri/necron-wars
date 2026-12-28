// ============================================================
// DRILLS — one hands-on exercise per lesson
// Each drill is a list of rounds; a round resolves true/false.
// ============================================================
const mini = (units, areas = MAP.areas, h = 34) => ({ map: { w: 30, h, areas }, units, turnNo: 5, active: 'p', phase: 'movement', cp: { p: 0, e: 0 }, vp: { p: 0, e: 0 }, used: {} });
const at = (type, x, y, n, extra) => Object.assign(makeUnit(type, x, y, n), extra);

// "What would you do?" round: options = [text, correct?, why]
const pick = (scene, ask, given, keepOrder) => async (panel, svg) => {
  svg.style.display = 'none';
  const options = keepOrder ? given : shuffle(given);
  const said = await choose(panel, `<div class="t-scene">${scene}</div><div class="t-ask">${ask}</div>`, options.map((o, i) => ({ label: o[0], value: i })));
  const right = options[said][1];
  await choose(panel, `<div class="${right ? 't-good' : 't-bad'}">${right ? '✓ Good call.' : '✗ Not this time.'} ${options[said][2]}</div>${right ? '' : `<div class="t-good">Better: <b>${options.find(o => o[1])[0]}</b>. ${options.find(o => o[1])[2]}</div>`}`, [{ label: 'Next', value: 1, main: true }]);
  return right;
};
const phasePick = (scene, answer, why) => pick(scene, 'Which phase does this happen in?', TPHASES.map(p => [`${T_PHASE[p][0]} ${T_PHASE[p][1]}`, p === answer, p === answer ? why : `That's not the ${T_PHASE[p][1]} phase.`]), true);

// Pick a target, then see the expected damage for every option
const target = (type, count, options, lesson) => async (panel, svg) => {
  svg.style.display = 'none';
  const u = makeUnit(type, 0, 0, count), w = u.ranged;
  const rows = options.map(([t, cover]) => { const v = makeUnit(t, 0, 0); return { v, cover, dmg: expectedDamage(w, u.models.length * w.A, v, cover) }; });
  const best = Math.max(...rows.map(r => r.dmg));
  const said = await choose(panel, `<div class="t-scene">Your ${u.models.length} ${u.short} fire ${w.name}s: A${w.A}, BS ${w.skill}+, S${w.S}, AP ${w.AP}, D${w.D}. All three are in range.</div><div class="t-ask">Where will the shots do the most damage?</div>`,
    rows.map((r, i) => ({ label: `${r.v.icon} ${r.v.name}`, sub: `T${r.v.T} · Sv ${r.v.Sv}+${r.v.Inv ? ` · InSv ${r.v.Inv}+` : ''}${r.cover ? ' · in cover' : ' · in the open'}`, value: i })));
  const right = rows[said].dmg > best - 0.01;
  await choose(panel, `<div class="${right ? 't-good' : 't-bad'}">${right ? '✓ Best target.' : '✗ There was a softer target.'} ${lesson}</div>
    ${rows.map((r, i) => `<div class="t-bar"><span>${r.v.short}${r.cover ? ' (cover)' : ''}${i === said ? ' ← you' : ''}</span><i style="width:${r.dmg / best * 100}%"></i><b>${r.dmg.toFixed(1)}</b></div>`).join('')}<div class="t-sub">Average damage per volley</div>`, [{ label: 'Next', value: 1, main: true }]);
  return right;
};

// Move units on the board until `goal` is met. Wrong answers can be retried.
const board = (brief, make, ids, goal, opts = {}) => Object.assign(async (panel, svg) => {
  svg.style.display = 'block';
  for (let first = true; ; first = false) {
    const G = make(), todo = [...ids];
    drawBoard(svg, G, { active: todo });
    await choose(panel, `<div class="t-scene">${brief}</div>`, [{ label: first ? 'Start' : 'Try again', value: 1, main: true }]);
    while (todo.length) {
      const mv = await planMove(svg, panel, G, { ids: [...todo], hint: false, advance: opts.advance || false });
      const u = G.units.find(x => x.id === mv.id);
      applyMove(u, mv.dx, mv.dy); u.moved = mv.type;
      todo.splice(todo.indexOf(mv.id), 1);
    }
    drawBoard(svg, G);
    const [ok, why] = goal(G);
    const again = await choose(panel, `<div class="${ok ? 't-good' : 't-bad'}">${ok ? '✓' : '✗'} ${why}</div>`, ok ? [{ label: 'Next', value: false, main: true }] : [{ label: 'Try again', value: true, main: true }, { label: 'Skip', value: null }]);
    if (!again) return ok && first;
  }
}, { board: true });

// Call the number, then roll
const call = (stage, kind, uType, tType, cover, intro) => async (panel, svg) => {
  svg.style.display = 'none';
  const u = makeUnit(uType, 0, 0), t = makeUnit(tType, 0, 0), w = kind === 'fight' ? u.melee : u.ranged;
  const need = { hit: () => hitNeed(w.skill, cover), wound: () => woundNeed(w.S, t.T), save: () => saveNeed(t.Sv, w.AP, t.Inv) }[stage]();
  let right;
  await callAndRoll(panel, { u, t, w, kind, cover, stage, need, n: stage === 'hit' ? Math.min(10, u.models.length * w.A) : 5 }, { title: intro, tally: (_, ok) => { right = ok; } });
  return right;
};

const TANK = { name: 'a Dreadnought', T: 9, Sv: 2 };
const area = id => MAP.areas.find(a => a.id === id);

const DRILLS = {
  lesson_shape: { title: 'Which phase?', icon: '🔄', desc: 'Sort real table moments into the right phase', rounds: [
    phasePick('Your Warriors walk 6" into a ruin to grab an objective.', 'movement', 'Normal moves happen in the Movement phase, before any shooting.'),
    phasePick('You and your opponent each gain 1CP.', 'command', 'Both players gain 1CP in every Command phase, including your opponent\'s.'),
    phasePick('Your Overlord rolls 2D6 to reach a Marine squad 7" away.', 'charge', 'A charge is its own move, after shooting. It needs a 2D6 roll.'),
    phasePick('Five of your ten Warriors are dead. You test whether they keep their nerve.', 'command', 'Battle-shock tests come in your Command phase, for units at half strength or below.'),
    phasePick('It\'s your opponent\'s turn, and your Overlord swings his blade.', 'fight', 'The Fight phase is the one where both armies attack, whoever\'s turn it is.'),
    phasePick('Your Immortals fire Gauss Blasters at a squad 20" away.', 'shooting', 'Ranged attacks go here, as long as the unit didn\'t Advance or Fall Back.')
  ] },
  lesson_datasheets: { title: 'Pick your target', icon: '📋', desc: 'Read the stats, choose the shot, see the odds', rounds: [
    target('warriors', 10, [['intercessors', false], ['intercessors', true], ['captain', false]], 'Cover makes your BS 1 worse, which costs Warriors a third of their hits. The Captain\'s armour is the same 3+ against AP 0, so he\'s an equally good choice on paper.'),
    target('immortals', 5, [['captain', false], ['assault', false], ['intercessors', true]], 'AP -2 turns a 3+ save into 5+. The Captain ignores that with his 4+ invulnerable save.'),
    pick('Overlord\'s Blade: S6, AP -2, <b>D2</b>. Marines have <b>2 wounds</b> each. Warriors would have <b>1 wound</b> each.', 'Which target gets full value from Damage 2?', [
      ['2-wound Marines', true, 'Each unsaved hit deals exactly 2, removing a whole Marine.'], ['1-wound infantry', false, 'Damage doesn\'t spill over. The second point is wasted every time.'], ['It makes no difference', false, 'One attack can only ever hurt one model.']]),
    pick('An objective has your Overlord on it (OC 1). Two Marines (OC 2 each) step in.', 'Who controls it?', [
      ['The Marines', true, 'OC 4 v 1. The mightiest model on the table can still lose an objective to two foot soldiers.'], ['Your Overlord', false, 'Being a Character doesn\'t count for anything here. Only OC does.'], ['Nobody', false, 'That only happens on a tie.']])
  ] },
  lesson_movement: { title: 'Move out', icon: '👣', desc: 'Drag your units around a real board', rounds: [
    board('<b>Get into position.</b> Move the Warriors so at least 8 can shoot the Intercessors. End outside their red 2" engagement bubble.',
      () => mini([at('warriors', 15, 24), at('intercessors', 15, 5)], [{ id: 'r', x: 9, y: 13, w: 9, h: 3 }], 30), ['warriors'],
      G => { const [w, i] = G.units, n = shooters(G, w, i); return [n >= 8, `${n} of 10 can see and reach them.${n >= 8 ? '' : ' The ruin between you blocks line of sight, so go around it or step inside.'}`]; }),
    board('<b>Use cover.</b> A unit has cover when <b>every</b> model is in terrain. Get all 5 Immortals into the ruin.',
      () => mini([at('immortals', 11.5, 23), at('intercessors', 15, 4)], [{ id: 'r', x: 11, y: 16, w: 8, h: 5 }], 30), ['immortals'],
      G => { const ok = G.units[0].models.every(m => inArea(m, G.map.areas[0])); return [ok, ok ? 'All in. Enemy shooting is now at 1 worse BS, and they\'re Hidden: only visible within 15" until they shoot.' : 'Someone\'s left outside, so the whole unit loses the benefit.']; }),
    board('<b>Escape!</b> Your Warriors are stuck in melee and it\'s your Movement phase. Get them out of the enemy\'s 2" bubble.',
      () => mini([at('warriors', 15, 13), at('assault', 15, 9.6)], [], 24), ['warriors'],
      G => { const ok = !isEngaged(G, G.units[0]); return [ok, ok ? 'Fell Back. The price: no shooting or charging this turn, but your other units can now shoot those Marines.' : 'Still engaged. Units in melee can\'t make a Normal move: choose Fall Back, then drag.']; }),
    pick('An objective is 10" away. Your Warriors move 6". There\'s nothing worth shooting.', 'What do you do?', [
      ['Advance', true, 'You move 6+D6", and you weren\'t going to shoot anyway.'], ['Normal move', false, 'You\'d stop 4" short.'], ['Stay still', false, 'You can\'t score from here.']])
  ] },
  lesson_shooting: { title: 'Call your shots', icon: '🎯', desc: 'Say what you need, then roll it', rounds: [
    call('hit', 'shoot', 'warriors', 'intercessors', false, 'Warriors shoot Marines in the open'),
    call('wound', 'shoot', 'warriors', 'intercessors', false, 'Those shots hit. Now wound'),
    call('hit', 'shoot', 'immortals', 'intercessors', true, 'Immortals shoot Marines in a ruin'),
    call('wound', 'shoot', 'immortals', 'intercessors', false, 'Gauss Blasters hit home'),
    call('wound', 'fight', 'overlord', 'captain', false, 'The Overlord strikes the Captain'),
    pick(`Your Warriors (S4) shoot ${TANK.name} (T${TANK.T}).`, 'What do they need to wound?', [['4+', false, 'That\'s for equal Strength and Toughness.'], ['5+', false, 'That\'s when Strength is lower, but more than half.'], ['6+', true, '4 is less than half of 9, so it takes a 6. Bring something stronger.']])
  ] },
  lesson_saves: { title: 'Under fire', icon: '🛡️', desc: 'Your army is being shot. Roll your saves', rounds: [
    call('save', 'shoot', 'intercessors', 'warriors', false, 'Bolt Rifles hit your Warriors'),
    call('save', 'shoot', 'intercessors', 'immortals', false, 'Bolt Rifles hit your Immortals'),
    call('save', 'fight', 'captain', 'overlord', false, 'The Captain\'s sword v your Overlord'),
    call('save', 'fight', 'captain', 'warriors', false, 'The Captain cuts into your Warriors'),
    pick('3 attacks with <b>Damage 2</b> get through against your Warriors (1 wound each).', 'How many Warriors are destroyed?', [['3', true, 'One attack, one model. The extra damage is lost.'], ['6', false, 'That would be damage spilling over, which it doesn\'t.'], ['2', false, 'Each unsaved attack picks out a model.']]),
    pick('An Immortal (2 wounds) already lost 1. Two more <b>Damage 1</b> attacks get through on the unit.', 'What happens?', [['1 Immortal dies, another is wounded', true, 'Damage must go on the wounded model first, then on to the next.'], ['2 Immortals are wounded, none die', false, 'You can\'t spread damage around. Wounded models go first.'], ['2 Immortals die', false, 'There are only 2 damage, and the second lands on a fresh 2-wound model.']])
  ] },
  lesson_melee: { title: 'Charge or hold?', icon: '⚔️', desc: 'Judge the distance, then live with the dice', rounds: [
    pick('Overlord, 5" from a Marine squad. He made a Normal move and can declare a charge.', 'Charge?', [['Charge', true, `You need 5+ on 2D6: ${Math.round(chargeOdds(5) * 100)}%. Strong odds, and he fights first.`], ['Hold', false, 'You\'d pass up a very likely charge with your best fighter.']]),
    pick('10 Warriors, 9" from Assault Intercessors armed with chainswords.', 'Charge?', [['Charge', false, `9+ comes up only ${Math.round(chargeOdds(9) * 100)}% of the time, and Warriors get 1 weak attack each if they make it.`], ['Hold', true, 'Warriors are shooters. Let the enemy take the risk of crossing the gap.']]),
    pick('Immortals Advanced to reach an objective. An enemy is now 4" away.', 'Charge?', [['Charge', false, 'They aren\'t allowed to. A unit that Advanced can\'t declare a charge.'], ['They can\'t', true, 'Advancing gives up the charge for that turn, and shooting too without [ASSAULT] weapons.']]),
    pick('Marines charged your Overlord this turn. Now it\'s the Fight phase.', 'Who attacks first?', [['The Marines', true, 'Charging gives Fights First, and all Fights First units go before everyone else.'], ['Your Overlord', false, 'He would need Fights First too.'], ['Both at once', false, 'Units always fight one at a time, and models killed before they fight don\'t get to.']]),
    async (panel, svg) => {
      svg.style.display = 'none';
      const gap = 7;
      const said = await choose(panel, '<div class="t-scene">Your Overlord is exactly 7" from the Captain.</div><div class="t-ask">What are his chances of making the charge?</div>', [['About 1 in 3', 0], ['A bit better than half', 1], ['About 3 in 4', 0]].map(([label, value]) => ({ label, value })));
      const d = rollN(2);
      await choose(panel, `<div class="${said ? 't-good' : 't-bad'}">${said ? '✓' : '✗'} It's ${Math.round(chargeOdds(gap) * 100)}%. 7 is the most common result on 2D6, so it's a handy dividing line.</div><div class="t-dice"><span class="t-die spin">${d[0]}</span><span class="t-die spin">${d[1]}</span></div><div class="t-result">You rolled <b>${d[0] + d[1]}</b>: ${d[0] + d[1] >= gap ? 'he\'s in!' : 'he falls short and doesn\'t move.'}</div>`, [{ label: 'Next', value: 1, main: true }]);
      return !!said;
    }
  ] },
  lesson_command: { title: 'Spend it or save it', icon: '⚙️', desc: 'Right stratagem, right moment', rounds: [
    pick('You have 1CP. Your Overlord needed a 5 to charge the squad on the last objective, and rolled 4.', 'What do you do?', [['Command Re-roll', true, `Re-roll both dice for a ${Math.round(chargeOdds(5) * 100)}% chance. For a charge you must re-roll both.`], ['Save the CP', false, 'This is the moment that matters. A CP left at the end of the game is worth nothing.'], ['Insane Bravery', false, 'That\'s for battle-shock tests in your Command phase.']]),
    pick('6 of 10 Warriors are dead. The survivors are your only unit on an objective, and must take a battle-shock test.', 'What do you do?', [['Insane Bravery', true, 'Automatic pass, so they keep their OC and the objective. Once per battle.'], ['Risk the roll', false, 'If they fail, their OC counts as nothing and the objective is lost.'], ['Fire Overwatch', false, 'That\'s for the end of your opponent\'s Movement phase.']]),
    pick('A Marine squad ends its move right in front of 10 Warriors, in the open. You have 3CP.', 'What can you do in their turn?', [['Fire Overwatch', true, '20 shots hitting on 6s is about 3 hits. Big units are the ones worth doing this with.'], ['Command Re-roll', false, 'You haven\'t rolled anything yet.'], ['Nothing, it\'s not your turn', false, 'Several stratagems are made for your opponent\'s turn.']]),
    pick('Your lone Overlord has 1 pistol target 11" away. The enemy has finished moving, and you have 1CP.', 'Fire Overwatch?', [['Save the CP', true, '2 shots hitting on 6s is about 0.3 hits. A re-roll later is worth far more.'], ['Fire Overwatch', false, 'You\'d miss with both shots about 70% of the time.']]),
    pick('Two enemy units charged. One has just fought, and the other is about to hit your damaged Overlord. You have 2CP.', 'What lets him strike next?', [['Counteroffensive', true, '2CP: he gains Fights First and must be the next unit you pick to fight.'], ['Command Re-roll', false, 'It changes a die, not the order.'], ['Heroic Intervention', false, 'That\'s a charge, made at the end of the enemy\'s Charge phase.']])
  ] },
  lesson_objectives: { title: 'Take the ground', icon: '🏆', desc: 'Win on Objective Control, not kills', rounds: [
    board('<b>Take objective B.</b> 3 Marines hold it (OC 6). Move both units so your total OC beats theirs. Watch the 2" bubble.',
      () => mini([at('warriors', 11, 24), at('immortals', 21, 24), at('intercessors', 15, 10.5, 3)], [{ id: 'B', obj: true, x: 10, y: 10, w: 10, h: 9 }], 30), ['warriors', 'immortals'],
      G => { const p = ocOn(G, G.map.areas[0], 'p'), e = ocOn(G, G.map.areas[0], 'e'); return [p > e, `OC ${p} v ${e}.${p > e ? ' You control it, without firing a shot.' : ' You need more models inside the area.'}`]; }),
    board('<b>Split up.</b> You score 5VP for each objective. Finish controlling both A and C.',
      () => mini([at('warriors', 11, 25), at('immortals', 18, 25), at('intercessors', 15, 3)], [{ id: 'A', obj: true, x: 2, y: 15, w: 9, h: 6 }, { id: 'C', obj: true, x: 19, y: 15, w: 9, h: 6 }], 30), ['warriors', 'immortals'],
      G => { const n = held(G, 'p'); return [n === 2, n === 2 ? 'Both yours: 10VP a turn. One big blob would only have scored 5.' : `You hold ${n} of 2. Send one unit to each.`]; }),
    pick('10 Warriors on an objective fail their battle-shock test. One Marine (OC 2) is also on it.', 'Who controls it?', [['The Marine', true, 'Shocked units have no OC at all, so it\'s 2 v 0.'], ['The Warriors', false, 'Normally OC 20, but battle-shock wipes it out.'], ['Nobody', false, 'That needs a tie. 2 beats 0.']]),
    pick('Last round. You\'re 5VP behind. Your Immortals can either wipe out a wounded squad in the open, or step onto an empty objective.', 'Which wins you points?', [['Step onto the objective', true, 'And since a Normal move doesn\'t stop them shooting, look for a spot where they can do both.'], ['Wipe out the squad', false, 'Satisfying, but worth 0VP when that squad isn\'t on an objective.']])
  ] },
  lesson_necrons: { title: 'Right tool, right job', icon: '💚', desc: 'Give each Necron unit the job it\'s built for', rounds: [
    pick('The central objective will be fought over all game.', 'Who holds it?', [['10 Warriors', true, 'OC 20 between them, and Reanimation keeps standing them back up.'], ['Overlord alone', false, 'OC 1. Any single Marine outscores him.'], ['5 Immortals', false, 'They could, at OC 10, but their guns are better used on the enemy.']]),
    pick('Marines (Sv 3+) are standing in the open.', 'Who shoots them first?', [['5 Immortals', true, 'S5 and AP -2 average more kills with 10 shots than Warriors do with 20.'], ['10 Warriors', false, 'Plenty of hits, but AP 0 lets Marines save on 3+.'], ['The Overlord', false, 'His 2 pistol shots won\'t do much. He\'s here for melee.']]),
    pick('A Captain (4+ invulnerable) is stuck in with your Warriors.', 'Who do you send to kill him?', [['The Overlord', true, '5 attacks hitting on 2+, wounding on 3+, for 2 damage each.'], ['Immortals shooting', false, 'Not allowed: units engaged in melee can\'t be shot at.'], ['More Warriors', false, '1 attack each at AP 0 will barely scratch him.']]),
    pick('Your Warriors are down to 3 models, out in the open. It\'s your Movement phase.', 'What now?', [['Pull back into a ruin', true, 'Out of sight, they can reanimate. A unit that\'s wiped out can\'t.'], ['Push forward', false, 'Lose the last 3 and nobody\'s left to reanimate.'], ['Write them off', false, 'Never do that with Necrons.']])
  ] }
};

// ---------- the Practise screen ----------
const playDrill = id => runSession({ id: `drill:${id}`, kind: 'drill', lesson: id, title: DRILLS[id].title });
function renderDrillList() {
  const stars = STATE.drills || {}, due = dueKeys().length;
  tEl('drill-list').innerHTML = `<button class="t-mission" onclick="openNode('review')"><b>🔁 Review</b><span>${due ? `${due} rule${due === 1 ? ' is' : 's are'} ready to go over again` : 'Nothing due. Rules you\'ve met come back here over the next few days'}</span></button>
    <div class="t-pair"><button class="t-btn" onclick="showScreen('quiz')">🧠 Free quiz</button><button class="t-btn" onclick="showScreen('learn')">📚 Read lessons</button></div><h2 class="t-h2">Drills</h2>` + LESSONS.map(l => {
    const d = DRILLS[l.id], n = stars[l.id];
    return `<button class="t-mission" onclick="playDrill('${l.id}')"><b>${d.icon} ${d.title}</b><span>${d.desc}</span><em>${n === undefined ? d.rounds.length + ' rounds' : '★'.repeat(n) + '☆'.repeat(3 - n)}</em></button>`;
  }).join('');
}
