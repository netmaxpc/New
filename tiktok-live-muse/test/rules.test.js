import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, createState, render } from '../src/rules.js';
import { normalize } from '../src/schema.js';

const cfg = (over = {}) => normalize({ business: { name: 'X' }, tiktok: { username: 'x' }, ...over });
const u = { uniqueId: 'fan1', nickname: 'Fan One' };

test('render fills variables and blanks unknowns', () => {
  assert.equal(render('hi {nickname} {nope}', { nickname: 'A' }), 'hi A ');
});

test('keyword reply fires once then respects cooldown', () => {
  const c = cfg(), s = createState();
  const a1 = evaluate({ type: 'chat', user: u, comment: 'HOW MUCH is it' }, c, s, 0);
  assert.equal(a1[0].type, 'overlay');
  assert.match(a1[0].text, /Fan One, pricing/);
  assert.equal(evaluate({ type: 'chat', user: u, comment: 'price?' }, c, s, 1000).length, 0);
  assert.equal(evaluate({ type: 'chat', user: u, comment: 'price?' }, c, s, 31_000).length, 1);
});

test('chat replies only when enabled', () => {
  const c = cfg({ output: { overlay: false, chatReplies: true } });
  const a = evaluate({ type: 'chat', user: u, comment: 'link pls' }, c, createState(), 0);
  assert.deepEqual(a.map((x) => x.type), ['chat']);
});

test('streak gifts only fire on repeatEnd and big gifts ping discord', () => {
  const c = cfg(), s = createState();
  assert.equal(evaluate({ type: 'gift', user: u, giftType: 1, repeatEnd: false, repeatCount: 3, giftName: 'Rose', diamondCount: 1 }, c, s).length, 0);
  const a = evaluate({ type: 'gift', user: u, giftType: 1, repeatEnd: true, repeatCount: 120, giftName: 'Rose', diamondCount: 1 }, c, s);
  assert.match(a[0].text, /120x Rose/);
  assert.ok(a.some((x) => x.type === 'discord'));
  assert.equal(s.stats.diamonds, 120);
});

test('like milestones fire once per threshold', () => {
  const c = cfg(), s = createState();
  assert.equal(evaluate({ type: 'like', totalLikeCount: 900 }, c, s).length, 0);
  assert.match(evaluate({ type: 'like', totalLikeCount: 1050 }, c, s)[0].text, /1,000 likes/);
  assert.equal(evaluate({ type: 'like', totalLikeCount: 1200 }, c, s).length, 0);
});

test('follow from same user only thanked once per hour', () => {
  const c = cfg(), s = createState();
  assert.equal(evaluate({ type: 'follow', user: u }, c, s, 0).length, 1);
  assert.equal(evaluate({ type: 'follow', user: u }, c, s, 60_000).length, 0);
});

test('queue: !submit adds, keyword does not double-fire, big gift boosts', () => {
  const c = cfg({ rules: { queue: { enabled: true } } }), s = createState();
  const a = evaluate({ type: 'chat', user: u, comment: '!submit Lil Test - Cold Night' }, c, s);
  assert.deepEqual(a, [{ type: 'queueAdd', entry: { uniqueId: 'fan1', nickname: 'Fan One', text: 'Lil Test - Cold Night' } }]);
  const g = evaluate({ type: 'gift', user: u, giftType: 2, repeatCount: 1, giftName: 'Hat', diamondCount: 99 }, c, s);
  assert.ok(g.some((x) => x.type === 'queueBoost' && x.diamonds === 99));
});

test('queue disabled: !submit is just chat', () => {
  const a = evaluate({ type: 'chat', user: u, comment: '!submit song' }, cfg(), createState());
  assert.ok(!a.some((x) => x.type === 'queueAdd'));
});
