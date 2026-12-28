// Run: node --test warhammer-app/tests/path.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const dir = path.join(__dirname, '..');
function app() {
  const store = {}, ctx = { console, setTimeout, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, document: { addEventListener() {}, getElementById: () => null, querySelectorAll: () => [] } };
  vm.createContext(ctx);
  const src = ['data', 'app', 'quiz', 'battle', 'learn', 'table-engine', 'table-ui', 'drills', 'path'].map(f => fs.readFileSync(`${dir}/${f}.js`, 'utf8')).join('\n');
  vm.runInContext(`${src}\n;globalThis.A={STATE,LEARN,LESSONS,DRILLS,NODES,SECTIONS,SKILL_QUESTIONS,QUIZ_QUESTIONS,nodeDone,nodeOpen,currentNode,completeNode,grade,dueKeys,itemFor,skillKeys,strength,recordDay,dayStreak,buildSession,shuffleAnswers}`, ctx);
  return ctx.A;
}
const node = (A, id) => A.NODES.find(n => n.id === id);

test('every quiz question belongs to exactly one lesson, every key resolves', () => {
  const A = app(), ids = Object.values(A.SKILL_QUESTIONS).flat();
  assert.deepEqual([...ids].sort((a, b) => a - b), [...A.QUIZ_QUESTIONS].map(q => q.id).sort((a, b) => a - b));
  for (const l of A.LESSONS) for (const k of A.skillKeys(l.id)) assert.equal(A.itemFor(k)?.skill, l.id, k);
  assert.equal(new Set(A.SECTIONS.flatMap(s => s.lessons)).size, A.LESSONS.length);
});
test('path unlocks one step at a time, checkpoints are always open', () => {
  const A = app();
  assert.equal(A.currentNode().id, 'learn:lesson_shape');
  assert.ok(!A.nodeOpen(node(A, 'drill:lesson_shape'))); assert.ok(A.nodeOpen(node(A, 'check:s2')));
  A.completeNode('learn:lesson_shape'); assert.equal(A.currentNode().id, 'drill:lesson_shape');
  for (const n of A.NODES) A.completeNode(n.id);
  assert.equal(A.currentNode(), null);
});
test('testing out clears the lessons it covers but not battles', () => {
  const A = app(); A.completeNode('check:s4');
  assert.ok(A.nodeDone(node(A, 'practice:lesson_command'))); assert.equal(A.currentNode().id, 'battle:skirmish');
});
test('lessons and drills finished before the path existed still count', () => {
  const A = app(); A.LEARN.completedLessons.push('lesson_shape'); A.STATE.drills = { lesson_shape: 0 };
  assert.equal(A.currentNode().id, 'practice:lesson_shape');
});
test('review spacing: 1, 3, 7, 14, 30 days; early answers do not count; a miss resets', () => {
  const A = app(); let day = 100;
  for (const gap of [1, 3, 7, 14, 30, 30]) { A.grade('q:1', true, day); assert.equal(A.STATE.srs['q:1'].d, day + gap); day += gap; }
  A.grade('q:1', true, day - 5); assert.equal(A.STATE.srs['q:1'].d, day);
  A.grade('q:1', false, day - 5); assert.deepEqual([...A.dueKeys(day - 5)], ['q:1']); assert.equal(A.STATE.srs['q:1'].b, 0);
});
test('memory strength rises with practice and fades when overdue', () => {
  const A = app(); assert.equal(A.strength('lesson_shape', 100), 0);
  A.grade('q:1', true, 100); const s = A.strength('lesson_shape', 100); assert.ok(s > 0); assert.ok(A.strength('lesson_shape', 105) < s);
});
test('day streak grows, survives until tomorrow, then breaks', () => {
  const A = app(); A.recordDay(10); A.recordDay(10); assert.equal(A.dayStreak(10), 1);
  A.recordDay(11); assert.equal(A.dayStreak(12), 2); assert.equal(A.dayStreak(13), 0); A.recordDay(13); assert.equal(A.dayStreak(13), 1);
});
test('sessions are the right size, with no repeats', () => {
  const A = app();
  for (let i = 0; i < 40; i++) for (const n of A.NODES) {
    if (n.kind === 'battle') continue;
    const s = A.buildSession(n), keys = s.filter(x => x.kind !== 'step').map(x => x.key);
    assert.equal(new Set(keys).size, keys.length, n.id); assert.ok(s.every(Boolean), n.id);
    if (n.kind === 'check') assert.equal(keys.length, 10, n.id);
    if (n.kind === 'practice') assert.ok(keys.length >= 6 && keys.length <= 8, `${n.id} ${keys.length}`);
    if (n.kind === 'learn') { assert.equal(keys.length, 3); assert.equal(s[0].kind, 'step'); }
  }
});
test('practice mixes in rules due from other lessons', () => {
  const A = app(); A.grade('q:1', false); A.grade('q:2', false);
  const s = A.buildSession(node(A, 'practice:lesson_movement')); assert.equal(s.filter(i => i.skill === 'lesson_shape').length, 2);
});
test('shuffling answers keeps the right one right', () => {
  const A = app(), spots = new Set();
  for (const q of A.QUIZ_QUESTIONS) for (let i = 0; i < 10; i++) { const r = A.shuffleAnswers(q); assert.equal(r.answers[r.correct], q.answers[q.correct]); spots.add(r.correct); }
  assert.equal(spots.size, 4);
});
test('jumping ahead tests every lesson being skipped', () => {
  const A = app(), s = A.buildSession(node(A, 'check:s4'));
  assert.equal(new Set(s.map(i => i.skill)).size, 9);
});
