// ============================================================
// THE PATH — guided sessions, and spaced review of every rule
// ============================================================

// ---------- which lesson teaches which quiz question ----------
const SKILL_QUESTIONS = {
  lesson_shape: [1, 2, 3, 27],
  lesson_datasheets: [7, 8, 9, 11],
  lesson_movement: [13, 14, 15, 16, 17, 18],
  lesson_shooting: [12, 19, 20, 21, 22, 26, 35, 36, 37, 43, 44, 45, 47, 48, 49, 51],
  lesson_saves: [10, 23, 24, 25, 46, 52, 53, 59],
  lesson_melee: [29, 30, 31, 32, 33],
  lesson_command: [4, 5, 6, 28, 39, 40, 41, 42],
  lesson_objectives: [34, 38, 56, 57, 58],
  lesson_necrons: [50, 54, 55, 60]
};
const SKILL_CALCS = { lesson_shooting: ['hit', 'wound'], lesson_saves: ['save'], lesson_melee: ['charge'] };

const SECTIONS = [
  { id: 's1', title: 'Learn the basics', goal: 'Know what happens in a turn and get your army moving', lessons: ['lesson_shape', 'lesson_datasheets', 'lesson_movement'] },
  { id: 's2', title: 'Roll to kill', goal: 'Shoot, save and fight without looking anything up', lessons: ['lesson_shooting', 'lesson_saves', 'lesson_melee'] },
  { id: 's3', title: 'Win the mission', goal: 'Spend CP well and take objectives', lessons: ['lesson_command', 'lesson_objectives'], battle: 'skirmish' },
  { id: 's4', title: 'Lead the Dynasty', goal: 'Play Necrons to their strengths', lessons: ['lesson_necrons'], battle: 'battle' }
];
const lessonById = id => LESSONS.find(l => l.id === id);

// Every stop on the path, in order
const NODES = SECTIONS.flatMap(s => [
  ...s.lessons.flatMap(id => [
    { id: `learn:${id}`, kind: 'learn', lesson: id, section: s.id, icon: lessonById(id).icon, title: lessonById(id).title, sub: 'Lesson' },
    { id: `drill:${id}`, kind: 'drill', lesson: id, section: s.id, icon: '🎯', title: DRILLS[id].title, sub: 'Drill' },
    { id: `practice:${id}`, kind: 'practice', lesson: id, section: s.id, icon: '💪', title: 'Practice', sub: 'New questions, plus older rules' }
  ]),
  { id: `check:${s.id}`, kind: 'check', section: s.id, icon: '🏅', title: `Checkpoint: ${s.title}`, sub: '10 questions, 8 to pass' },
  ...(s.battle ? [{ id: `battle:${s.battle}`, kind: 'battle', mission: s.battle, section: s.id, icon: '⚔️', title: `Battle: ${MISSIONS[s.battle].name}`, sub: 'Use it all at the table' }] : [])
]);

function nodeDone(n) {
  if ((STATE.path || []).includes(n.id)) return true;
  // Credit for work done before the path existed
  if (n.kind === 'learn') return LEARN.completedLessons.includes(n.lesson);
  if (n.kind === 'drill') return (STATE.drills || {})[n.lesson] !== undefined;
  return false;
}
const currentNode = () => NODES.find(n => !nodeDone(n)) || null;
// You can always jump ahead by passing a checkpoint
const nodeOpen = n => nodeDone(n) || n === currentNode() || n.kind === 'check';
function completeNode(id) {
  const i = NODES.findIndex(n => n.id === id);
  if (i < 0) return;
  // Passing a checkpoint also clears everything it covers
  const ids = NODES[i].kind === 'check' ? NODES.slice(0, i + 1).filter(n => n.kind !== 'battle').map(n => n.id) : [id];
  STATE.path = [...new Set([...(STATE.path || []), ...ids])];
  saveState();
}

// ---------- spaced review ----------
// Each rule has a box, 0-5. Right when due: up a box, and it comes back later.
// Wrong: back to box 0 and due straight away.
const REVIEW_DAYS = [0, 1, 3, 7, 14, 30];
const today = () => { const d = new Date(); return Math.floor((d - d.getTimezoneOffset() * 6e4) / 864e5); };
function grade(key, ok, day = today()) {
  STATE.srs = STATE.srs || {};
  const r = STATE.srs[key];
  if (!ok) STATE.srs[key] = { b: 0, d: day };
  else if (!r || r.d <= day) { const b = r ? Math.min(r.b + 1, 5) : 1; STATE.srs[key] = { b, d: day + REVIEW_DAYS[b] }; }
  saveState();
}
const dueKeys = (day = today()) => Object.entries(STATE.srs || {}).filter(([k, r]) => r.d <= day && itemFor(k))
  .sort((a, b) => a[1].b - b[1].b || a[1].d - b[1].d).map(([k]) => k);

// Keys: q:12 (quiz bank), l:lesson_x:0 (lesson question), d:lesson_x:0 (drill round), c:hit (generated roll)
function itemFor(key) {
  const [t, a, b] = key.split(':');
  if (t === 'q') {
    const q = QUIZ_QUESTIONS.find(x => x.id === +a), skill = Object.keys(SKILL_QUESTIONS).find(s => SKILL_QUESTIONS[s].includes(+a));
    return q && { key, kind: 'q', q, skill };
  }
  if (t === 'l') { const q = lessonById(a) && lessonById(a).quiz[+b]; return q && { key, kind: 'q', q, skill: a }; }
  if (t === 'd') { const run = DRILLS[a] && DRILLS[a].rounds[+b]; return run && { key, kind: 'round', run, skill: a }; }
  if (t === 'c') { const skill = Object.keys(SKILL_CALCS).find(s => SKILL_CALCS[s].includes(a)); return skill && { key, kind: 'calc', stage: a, skill }; }
  return null;
}
const skillKeys = id => [
  ...lessonById(id).quiz.map((_, i) => `l:${id}:${i}`), ...DRILLS[id].rounds.map((_, i) => `d:${id}:${i}`),
  ...SKILL_QUESTIONS[id].map(n => `q:${n}`), ...(SKILL_CALCS[id] || []).map(c => `c:${c}`)
];
// 0-1: how well a lesson's rules have stuck. Overdue rules count for half.
function strength(id, day = today()) {
  const seen = skillKeys(id).map(k => (STATE.srs || {})[k]).filter(Boolean);
  if (!seen.length) return 0;
  return seen.reduce((t, r) => t + Math.min(r.b / 4, 1) * (r.d <= day ? 0.5 : 1), 0) / seen.length;
}

// ---------- streak ----------
function recordDay(day = today()) {
  const s = STATE.days || { last: 0, run: 0 };
  if (s.last !== day) STATE.days = { last: day, run: s.last === day - 1 ? s.run + 1 : 1 };
  saveState();
}
const dayStreak = (day = today()) => STATE.days && STATE.days.last >= day - 1 ? STATE.days.run : 0;

// ---------- building a session ----------
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const uniq = a => [...new Set(a)];
const LEVEL = { easy: 0, medium: 1, hard: 2 };
const isNew = k => !(STATE.srs || {})[k];

function buildSession(n) {
  if (n.kind === 'learn') {
    // Teach a little, ask a little
    const l = lessonById(n.lesson), steps = l.steps.filter(s => s.type !== 'text' || s.body), out = [];
    steps.forEach((step, i) => {
      out.push({ kind: 'step', step });
      l.quiz.forEach((_, q) => { if (Math.ceil((q + 1) * steps.length / l.quiz.length) === i + 1) out.push(itemFor(`l:${l.id}:${q}`)); });
    });
    return out;
  }
  if (n.kind === 'drill') return DRILLS[n.lesson].rounds.map((_, i) => itemFor(`d:${n.lesson}:${i}`));
  if (n.kind === 'review') return shuffle(dueKeys().slice(0, 10)).map(itemFor);
  if (n.kind === 'practice') {
    const own = skillKeys(n.lesson).filter(k => k[0] !== 'd');
    const bank = SKILL_QUESTIONS[n.lesson].map(x => `q:${x}`).filter(isNew).sort((a, b) => LEVEL[itemFor(a).q.difficulty] - LEVEL[itemFor(b).q.difficulty]);
    const older = shuffle(dueKeys().filter(k => itemFor(k).skill !== n.lesson)).slice(0, 2);
    const keys = uniq([...(SKILL_CALCS[n.lesson] || []).map(c => `c:${c}`), ...bank.slice(0, 5), ...shuffle(own)]).slice(0, 8 - older.length);
    return shuffle([...keys, ...older]).map(itemFor);
  }
  // A checkpoint tests its section. The last one, or one used to jump ahead, tests everything up to it.
  const si = SECTIONS.findIndex(x => x.id === n.section), before = NODES.slice(0, NODES.indexOf(n));
  const all = si === SECTIONS.length - 1 || before.some(x => x.kind !== 'battle' && !nodeDone(x));
  const lessons = shuffle(all ? SECTIONS.slice(0, si + 1).flatMap(x => x.lessons) : SECTIONS[si].lessons);
  const per = lessons.map(id => shuffle(skillKeys(id).filter(k => k[0] !== 'd' && !(k[0] === 'q' && itemFor(k).q.category === 'advanced'))));
  const keys = [];
  for (let i = 0; keys.length < 10 && per.some(p => p.length); i++) { const p = per[i % per.length]; if (p.length) keys.push(p.pop()); }
  return shuffle(keys).map(itemFor);
}

// ---------- asking one item. Each resolves true/false ----------
async function askQuestion(panel, q, answered) {
  const order = shuffle(q.answers.map((_, i) => i));
  const said = await choose(panel, `<div class="s-q">${q.question}</div>`, order.map(i => ({ label: q.answers[i], value: i })));
  const ok = said === q.correct;
  if (answered) answered(ok); // save it now, in case you leave on the explanation
  await choose(panel, `<div class="s-q">${q.question}</div>${ok ? '' : `<div class="s-ans no">✗ ${q.answers[said]}</div>`}<div class="s-ans ok">✓ ${q.answers[q.correct]}</div>
    <div class="${ok ? 't-good' : 't-bad'}">${ok ? '<b>Correct.</b>' : '<b>Not quite.</b> You\'ll see this one again.'} ${q.explanation}</div>`, [{ label: 'Continue', value: 1, main: true }]);
  return ok;
}
const oneOf = a => a[Math.floor(Math.random() * a.length)];
async function askCalc(panel, stage) {
  if (stage === 'charge') {
    const gap = oneOf([4, 5, 6, 7, 8, 9, 10, 11]), pct = Math.round(chargeOdds(gap) * 100);
    const bands = ['Unlikely (under 40%)', 'Close to a coin flip (40-60%)', 'Likely (over 60%)'], right = pct < 40 ? 0 : pct <= 60 ? 1 : 2;
    return askQuestion(panel, { question: `An enemy is ${gap}" away. How good is your charge?`, answers: bands, correct: right, explanation: `You need ${gap}+ on 2D6, which comes up ${pct}% of the time. 7 is the most common total, so use it as your dividing line.` });
  }
  const skill = oneOf([2, 3, 4, 5]), cover = Math.random() < 0.5;
  const w = { name: 'made-up weapon', skill, S: oneOf([3, 4, 5, 6, 8, 9, 12]), AP: oneOf([0, -1, -2, -3]), D: 1 };
  const t = { short: 'the target', T: oneOf([3, 4, 5, 6, 9, 10]), Sv: oneOf([2, 3, 4, 5]), Inv: oneOf([null, null, 4, 5]) };
  const need = { hit: () => hitNeed(skill, cover), wound: () => woundNeed(w.S, t.T), save: () => saveNeed(t.Sv, w.AP, t.Inv) }[stage]();
  let ok;
  await callAndRoll(panel, { u: { short: 'You' }, t, w, kind: 'shoot', cover, stage, need, n: 5 },
    { title: { hit: 'Quick roll: hit', wound: 'Quick roll: wound', save: 'Quick roll: save' }[stage], tally: (_, r) => { ok = r; } });
  return ok;
}

// ---------- running a session ----------
const SESSION = { run: 0 };
const praise = n => n === 3 ? '3 in a row!' : n === 5 ? '5 in a row! 🔥' : n === 10 ? '10 in a row! ☠️🔥' : '';
function openNode(id) {
  const n = id === 'review' ? { id: 'review', kind: 'review', title: 'Review' } : NODES.find(x => x.id === id);
  if (!n || (n.id !== 'review' && !nodeOpen(n))) return showToast('🔒 Finish the steps before this one, or pass a checkpoint to jump ahead');
  if (n.kind === 'battle') {
    showScreen('table');
    if (!TABLE.G || TABLE.G.over) startTable(n.mission);
    return;
  }
  runSession(n);
}
async function runSession(n) {
  const items = buildSession(n);
  if (!items.length) return showToast('✨ Nothing to review yet');
  showScreen('session');
  const run = ++SESSION.run, panel = tEl('session-panel'), svg = tEl('session-board'), test = n.kind === 'check';
  const graded = items.filter(i => i.kind !== 'step').length, missed = new Set();
  let right = 0, combo = 0, xp = 0;
  const queue = [...items];
  for (let i = 0; i < queue.length; i++) {
    const it = queue[i];
    tEl('session-bar').style.width = `${i / queue.length * 100}%`;
    tEl('session-tag').textContent = it.again ? '🔁 Let\'s try that one again' : it.kind !== 'step' && n.kind !== 'drill' && it.skill !== n.lesson ? `From: ${lessonById(it.skill).title}` : praise(combo) || n.title;
    svg.style.display = 'none';
    let ok = true;
    if (it.kind === 'step') await choose(panel, renderStep(it.step), [{ label: 'Continue', value: 1, main: true }]);
    else ok = it.kind === 'q' ? await askQuestion(panel, it.q, r => { if (!it.again && SESSION.run === run) grade(it.key, r); }) : it.kind === 'calc' ? await askCalc(panel, it.stage) : await it.run(panel, svg);
    if (SESSION.run !== run) return;
    window.scrollTo(0, 0);
    if (it.kind === 'step') continue;
    if (it.again) { if (ok) { STATE.srs[it.key] = { b: 0, d: today() + 1 }; saveState(); } else if (it.again < 3) queue.push({ ...it, again: it.again + 1 }); continue; }
    grade(it.key, ok);
    STATE.totalAnswers++;
    if (ok) { right++; combo++; xp += 10; STATE.correctAnswers++; STATE.bestStreak = Math.max(STATE.bestStreak, combo); }
    else {
      combo = 0; missed.add(it.skill);
      // Missed rules come back before the session ends, except in a test or on the board (which has its own retry)
      if (!test && !it.run?.board) queue.push({ ...it, again: 1 });
    }
  }
  tEl('session-bar').style.width = '100%';
  svg.style.display = 'none';
  const need = Math.ceil(graded * 0.8), pass = !test || right >= need;
  if (n.kind === 'drill') {
    const stars = right === graded ? 3 : right >= graded * 0.6 ? 2 : right ? 1 : 0;
    STATE.drills = { ...STATE.drills, [n.lesson]: Math.max(stars, (STATE.drills || {})[n.lesson] || 0) };
    if (LESSONS.every(l => STATE.drills[l.id] !== undefined)) unlockAchievement('drills_all');
  }
  if (n.kind === 'learn' && !LEARN.completedLessons.includes(n.lesson)) {
    LEARN.completedLessons.push(n.lesson); saveLearnState(); xp += lessonById(n.lesson).xp;
    if (LEARN.completedLessons.length >= 3) unlockAchievement('learner_3');
    if (LEARN.completedLessons.length >= LESSONS.length) unlockAchievement('learner_all');
  }
  if (test && pass) xp += 100;
  if (pass) completeNode(n.id);
  recordDay(); addXP(xp); checkQuizAchievements(); tellStreak();
  tEl('session-tag').textContent = n.title;

  const next = currentNode(), days = dayStreak();
  const btns = !pass ? [{ label: 'Try again', value: n.id, main: true }]
    : next ? [{ label: `Next: ${next.title}`, sub: next.sub, value: next.id, main: true }] : [];
  await finish();
  async function finish() {
    const go = await choose(panel, `<div class="s-end"><div class="s-big">${!pass ? '🛡️' : right === graded ? '🏆' : '💚'}</div>
      <div class="t-head">${!pass ? `${right} of ${graded}. You need ${need} to pass` : test ? 'Checkpoint passed!' : right === graded ? 'Flawless!' : 'Done!'}</div>
      <div class="t-sub">${missed.size ? `Worth another look: ${[...missed].map(s => lessonById(s).title).join(', ')}. ${test ? 'The ones you missed are in your review.' : 'What you missed is saved for review.'}` : 'Those rules will come back in a few days, to make sure they stick.'}</div>
      <div class="t-chips"><span><b>${right}/${graded}</b>first try</span><span><b>+${xp}</b>XP</span><span><b>🔥 ${days}</b>day${days === 1 ? '' : 's'}</span></div></div>`,
      [...btns, { label: 'Back to path', value: 'home', main: !btns.length }]);
    if (SESSION.run !== run) return;
    go === 'home' ? showScreen('home') : openNode(go);
  }
}
function tellStreak() {
  const d = dayStreak();
  if (d >= 3) unlockAchievement('days_3');
  if (d >= 7) unlockAchievement('days_7');
}
function leaveSession() { SESSION.run++; showScreen('home'); }

// ---------- the home screen ----------
function renderPath() {
  const el = tEl('path');
  if (!el) return;
  const cur = currentNode(), due = dueKeys().length, days = dayStreak(), practised = STATE.days && STATE.days.last === today();
  tEl('home-days').textContent = `🔥 ${days}`;
  // One obvious thing to do next: clear a review pile first, otherwise carry on
  const reviewFirst = due >= 8 || (!cur && due);
  const go = cur && `<button class="p-go ${reviewFirst ? 'second' : ''}" onclick="openNode('${cur.id}')"><small>${nodeDone(NODES[0]) ? 'Continue' : 'Start here'} · ${cur.sub}</small><b>${cur.title}</b></button>`;
  const rev = due ? `<button class="p-go ${reviewFirst ? '' : 'second'}" onclick="openNode('review')"><small>Keep it fresh</small><b>Review ${Math.min(due, 10)} rule${due === 1 ? '' : 's'}${due > 10 ? ` of ${due}` : ''}</b></button>` : '';
  tEl('path-next').innerHTML = (reviewFirst ? rev + (go || '') : (go || '') + rev) +
    `<p class="p-day">${practised ? 'Today\'s practice is done. Anything more is a bonus.' : days ? `Finish one session today to keep your ${days}-day streak.` : 'Finish one session a day to build a streak.'}</p>`;
  const sway = [0, 1, 1.5, 1, 0, -1, -1.5, -1];
  el.innerHTML = SECTIONS.map((s, si) => {
    const nodes = NODES.filter(n => n.section === s.id), done = nodes.filter(nodeDone).length;
    return `<section class="p-section"><header><small>Section ${si + 1} · ${done}/${nodes.length}</small><h2>${s.title}</h2><p>${s.goal}</p>
      ${s.lessons.map(id => { const v = strength(id); return `<button class="p-strength" onclick="showScreen('learn');openLesson('${id}')"><span>${lessonById(id).title}</span><i aria-label="Memory strength ${Math.round(v * 100)}%"><u style="width:${v * 100}%"></u></i></button>`; }).join('')}</header>
      <div class="p-nodes">${nodes.map((n, i) => {
        const d = nodeDone(n), c = n === cur, jump = n.kind === 'check' && !d && !c;
        return `<button class="p-node ${d ? 'done' : ''} ${c ? 'cur' : ''} ${jump ? 'jump' : ''} ${!d && !c && !jump ? 'locked' : ''} ${n.kind}" style="--x:${sway[i % 8]}" onclick="openNode('${n.id}')" ${c ? 'id="path-cur"' : ''}>
          <span class="p-dot">${d ? '✓' : !c && !jump ? '🔒' : n.icon}</span><span class="p-label">${n.title}<small>${jump ? 'Know this already? Test out' : n.sub}</small></span></button>`;
      }).join('')}</div></section>`;
  }).join('');
}
