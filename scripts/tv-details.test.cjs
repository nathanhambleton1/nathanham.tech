const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let captionBox, people, Player;
before(async () => {
  global.window = {};
  global.document = { createElement: () => ({ append() {}, setAttribute() {} }) };
  global.TV = { stremio: { episodeLabel: () => 'S1 E2' }, prefs: {}, streams: {} };
  const js = n => pathToFileURL(path.join(__dirname, '../public/tv/js', n)).href;
  ({ captionBox, Player } = await import(js('player.js')));
  ({ people } = await import(js('cast.js')));
});
const row = (p, pLabel, kind, more = {}) => Object.fromEntries(Object.entries({ p, pLabel, kind: 'http://www.wikidata.org/prop/' + kind, ...more }).map(([k, value]) => [k, { value }]));

test('captions sit on the picture on an upright phone, and above the controls when those show', () => {
  const quiet = captionBox(393, 852, 1920, 1080, 0), picture = (852 - 393 * 9 / 16) / 2;
  assert.ok(quiet.bottom > picture && quiet.bottom < picture + 30);
  assert.equal(quiet.size, 16);
  assert.equal(captionBox(852, 393, 1920, 1080, 120).bottom, 120);
  assert.ok(captionBox(1920, 1080, 0, 0, 0).bottom > 0); // before the video's size is known
});
test('cast: listed names lead in order, one entry per person, directors last, nobody listed is dropped', () => {
  const list = people([
    row('1', 'Famous Person', 'P161', { links: '200', pic: 'http://commons.wikimedia.org/wiki/Special:FilePath/A.jpg' }),
    row('2', 'Zoë Lead', 'P725', { links: '3', cLabel: 'Hero' }),
    row('2', 'Zoë Lead', 'P725', { links: '3', cLabel: 'Hero', pic: 'http://commons.wikimedia.org/wiki/Special:FilePath/B.jpg' }),
    row('3', 'Q12345', 'P161'), row('4', 'The Director', 'P57')
  ], { cast: ['Zoe Lead', 'Second Lead'], director: ['The Director', 'Other Director'] });
  assert.deepEqual(list.map(p => p.name), ['Zoë Lead', 'Second Lead', 'Famous Person', 'The Director', 'Other Director']);
  assert.deepEqual([list[0].role, list[0].photo], ['Hero', 'https://commons.wikimedia.org/wiki/Special:FilePath/B.jpg?width=250']);
  assert.equal(list[3].role, 'Director');
});
test('the next episode is looked up once, and again after finding nothing', async () => {
  let asked = 0, answer = [];
  TV.streams.find = (want, done) => { asked++; done(null, answer); };
  TV.streams.address = () => {};
  const p = Object.assign(Object.create(Player.prototype), { want: { videoId: 'a:1:1' } });
  assert.deepEqual(await p.findNext({ id: 'a:1:2' }), []);
  answer = [{ url: 'x' }];
  assert.equal((await p.findNext({ id: 'a:1:2' })).length, 1);
  await p.findNext({ id: 'a:1:2' });
  assert.equal(asked, 2);
});
