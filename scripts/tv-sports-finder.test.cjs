const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const load = name => fs.readFileSync(path.join(__dirname, '../public/tv/js', name), 'utf8');
const json = v => JSON.parse(JSON.stringify(v));
const gameFixture = () => ({ id: 'game-1', date: new Date().toISOString(), status: { type: { state: 'in', shortDetail: '3rd Quarter' }, period: 3 },
  competitions: [{ competitors: [
    { homeAway: 'away', team: { id: '1', displayName: 'Charlotte Hornets', shortDisplayName: 'Hornets', name: 'Hornets', color: '1d1160' }, score: '72' },
    { homeAway: 'home', team: { id: '2', displayName: 'Miami Heat', shortDisplayName: 'Heat', name: 'Heat', color: '98002e' }, score: '75' }
  ], broadcasts: [{ names: ['ESPN'] }] }] });
const sportsAddon = { name: 'Sports test addon', base: 'https://sports.example.test/config', transportUrl: 'https://sports.example.test/config/manifest.json',
  manifest: { catalogs: [{ id: 'events', type: 'sports', name: 'Sports events', extra: [{ name: 'genre', options: ['Football', 'Basketball'] }, { name: 'skip' }] }], resources: ['stream'] } };
const tvAddon = { name: 'TV test addon', base: 'https://tv.example.test/config', transportUrl: 'https://tv.example.test/config/manifest.json',
  manifest: { catalogs: [{ id: 'channels', type: 'channel', name: 'US channels', extra: [] }], resources: ['stream'] } };
function harness(addons = [sportsAddon, tvAddon]) {
  const ctx = vm.createContext({ URL, location: { protocol: 'https:' }, setTimeout, clearTimeout });
  vm.runInContext(load('util.js'), ctx);
  const requests = [], state = { addons, dataDelay: 0, failCatalog: false };
  ctx.TV.store = { get: (_, fallback) => fallback, set() {} };
  ctx.TV.log = () => {};
  ctx.TV.prefs = { get: () => [] };
  ctx.TV.stremio = {
    addons: (cb) => queueMicrotask(() => cb(null, state.addons)),
    serves: () => true
  };
  ctx.TV.streams = { clean: s => s, playable: () => true, read: s => ({ url: s.url, height: 720, needsHeaders: false }) };
  ctx.TV.answers = (_, __, cb) => queueMicrotask(() => cb(200, 'application/vnd.apple.mpegurl'));
  ctx.TV.get = (url, cb) => {
    requests.push(url);
    const reply = () => {
      if (url.includes('site.api.espn.com')) return cb(null, { events: url.includes('basketball/nba/') ? [gameFixture()] : [] });
      if (state.failCatalog) return cb('no connection');
      if (url.includes('/catalog/sports/events/genre=Basketball.json')) return cb(null, { metas: [{ id: 'event-1', type: 'tv', name: 'Charlotte Hornets vs Miami Heat - NBA' }] });
      if (url.includes('/catalog/sports/events')) return cb(null, { metas: [] });
      if (url.includes('/catalog/channel/channels')) return cb(null, { metas: [{ id: 'espn', type: 'channel', name: 'US: ESPN HD' }] });
      if (url.includes('sports.example.test') && url.includes('/stream/tv/event-1')) return cb(null, { streams: [] });
      if (url.includes('sports.example.test') && url.includes('/stream/sports/event-1')) return cb(null, { streams: [{ url: 'https://media.example.test/live.m3u8', name: '720p H264' }] });
      if (url.includes('tv.example.test') && url.includes('/stream/channel/espn')) return cb(null, { streams: [{ url: 'https://media.example.test/espn.m3u8', name: '720p' }] });
      cb(null, { streams: [] });
    };
    if (url.includes('/catalog/') && state.dataDelay) setTimeout(reply, state.dataDelay);
    else queueMicrotask(reply);
  };
  vm.runInContext(load('sports.js'), ctx);
  const S = ctx.TV.sports;
  return { S, state, requests, channels: () => new Promise(res => S.channels((line, error) => res({ line, error }))),
    today: () => new Promise(res => { const updates = []; S.today(false, (list, status) => { updates.push({ list, status }); if (!status.pending) res(updates); }); }),
    links: g => new Promise(res => S.links(g, (list, error) => res({ list, error }))) };
}
test('scores appear before slow catalogs, then both default-style catalogs match the game', async () => {
  const h = harness(); h.state.dataDelay = 15;
  const updates = await h.today();
  assert.equal(updates.length, 2);
  assert.equal(updates[0].status.pending, true);
  assert.equal(updates[0].list[0].channels.length, 0);
  const game = updates[1].list[0];
  assert.equal(updates[1].status.pending, false);
  assert.deepEqual(json(game.channels.map(c => c.id)), ['event-1', 'espn']);
  assert.ok(h.requests.some(u => u.includes('genre=Basketball.json')));
  assert.ok(h.requests.some(u => u.includes('skip=1')));
});
test('uses the owning add-on and retries the catalog type when the meta type returns no streams', async () => {
  const h = harness(), updates = await h.today(), game = updates.at(-1).list[0];
  const { list, error } = await h.links(game);
  assert.equal(error, '');
  assert.deepEqual(json(list.map(o => o.url)).sort(), ['https://media.example.test/espn.m3u8', 'https://media.example.test/live.m3u8']);
  assert.ok(h.requests.some(u => u.includes('sports.example.test/config/stream/sports/event-1')));
  assert.ok(!h.requests.some(u => u.includes('tv.example.test/config/stream/tv/event-1')));
  assert.ok(!h.requests.some(u => u.includes('sports.example.test/config/stream/channel/espn')));
});
test('newly installed sources invalidate the lineup; separate providers with the same ID are not discarded', async () => {
  const h = harness([]);
  assert.equal((await h.channels()).line.count, 0);
  h.state.addons = [tvAddon]; h.S.invalidate();
  assert.equal((await h.channels()).line.count, 1);
  const sameID = h.S.sort([{ id: 'espn', type: 'channel', name: 'ESPN', base: 'https://one.example.test' }, { id: 'espn', type: 'channel', name: 'ESPN', base: 'https://two.example.test' }]);
  assert.equal(sameID.networks.espn.length, 2);
});
test('catalog failures still return scoreboard and a meaningful source error', async () => {
  const h = harness(); h.state.failCatalog = true;
  const updates = await h.today(), last = updates.at(-1);
  assert.equal(last.list.length, 1);
  assert.equal(last.list[0].channels.length, 0);
  assert.ok(last.status.channelError);
});
test('selecting a live game before sources have been matched refreshes and finds streams', async () => {
  const h = harness();
  const game = h.S.parse(h.S.leagues.find(l => l[0] === 'NBA'), gameFixture());
  game.channels = []; game.sourcePending = true;
  const { list } = await h.links(game);
  assert.equal(list.length, 2);
});
let Engine;
before(async () => {
  global.window = {};
  ({ Engine } = await import(pathToFileURL(path.join(__dirname, '../public/tv/js/engine.js')).href));
});
test('native-HLS capable browser chooses the native video element, not the JS HLS engine', async () => {
  window.Hls = class { static isSupported() { return true; } constructor() { throw Error('JS HLS must not be constructed'); } };
  const stages = [], v = { duration: Infinity, canPlayType: () => 'maybe', load() { queueMicrotask(() => this.onloadedmetadata()); } };
  const engine = new Engine(v, { stage: n => stages.push(n) });
  await engine.open('https://media.example.test/live.m3u8', { live: true });
  assert.equal(engine.mode, 'hls-native');
  assert.equal(v.src, 'https://media.example.test/live.m3u8');
  assert.deepEqual(stages, [1, 3]);
});
test('a browser without native HLS uses HLS.js and moves through the real connection stages', async () => {
  const stages = [];
  window.Hls = class {
    static isSupported() { return true; }
    static Events = { MANIFEST_PARSED: 'manifest', ERROR: 'error', FRAG_BUFFERED: 'frag' };
    constructor() { this.events = {}; }
    on(name, fn) { this.events[name] = fn; }
    loadSource() {}
    attachMedia(v) { queueMicrotask(() => { this.events.manifest(); v.onloadedmetadata(); }); }
  };
  const v = { duration: Infinity, canPlayType: () => '' };
  const engine = new Engine(v, { stage: n => stages.push(n) });
  await engine.open('https://media.example.test/live.m3u8', { live: true });
  assert.equal(engine.mode, 'hls');
  assert.deepEqual(stages, [1, 2, 3]);
});
test('Finder carries the real artwork/logo from catalog data', () => {
  const ctx = vm.createContext({});
  vm.runInContext(load('util.js'), ctx); vm.runInContext(load('finder.js'), ctx);
  const pick = ctx.TV.finder.pick({ id: 'tt1', name: 'Test movie', background: 'https://example.test/backdrop.jpg', logo: 'https://example.test/logo.png', genre: 'Action' }, 'movie');
  assert.equal(pick.background, 'https://example.test/backdrop.jpg');
  assert.equal(pick.logo, 'https://example.test/logo.png');
  assert.deepEqual(json(pick.genres), ['Action']);
});

test('sports skeleton contains matchup placeholders and is replaced by real cards', () => {
  const app = load('app.js'), code = app.slice(app.indexOf('function sportsGhosts'), app.indexOf('function gameCard'));
  const nodes = [], el = { hidden: true, setAttribute(k, v) { this[k] = v; } };
  const shelf = { el, strip: { replaceChildren(...children) { nodes.splice(0, nodes.length, ...children); } }, fill(cards) { this.strip.replaceChildren(...cards); } };
  const h = (tag, props, ...children) => ({ tag, props, children });
  const ctx = vm.createContext({ h, shelf });
  vm.runInContext(code + '\nsportsGhosts(shelf, 3)', ctx);
  assert.equal(el.hidden, false);
  assert.equal(el['aria-busy'], 'true');
  assert.equal(nodes.length, 3);
  assert.ok(nodes.every(n => n.tag.includes('game-ghost')));
  assert.ok(nodes[0].children[0].children[0].tag.includes('game-ghost-team'));
  vm.runInContext('sportsFill(shelf, ["real card"])', ctx);
  assert.equal(el['aria-busy'], 'false');
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0], 'real card');
});
test('Finder has segmented filters, era/taste menus, featured card, three-column poster data and working shuffle', async () => {
  class E {
    constructor(tag, props) { this.tag=tag; this.props=props||{}; this.children=[]; this.hidden=false; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children=children; }
    remove() {}
    setAttribute(k,v) { this.props[k]=v; }
    style={};
  }
  const h=(tag, props, ...kids)=>{ const el=new E(tag,props); for(const k of kids.flat(3)) if(k||k===0)el.append(k); return el; };
  const icon=name=>h('icon',{},name);
  const button=(name,label,onclick,cls='')=>h('button.pill'+cls,{onclick},label);
  const find=(node,pred)=>typeof node==='string'||typeof node==='number'?null:pred(node)?node:node.children.map(n=>find(n,pred)).find(Boolean);
  const txt=n=>typeof n==='string'||typeof n==='number'?String(n):n.children.map(txt).join(' ');
  const item=i=>({id:'tt'+i,name:'Pick '+i,type:'movie',poster:'https://test.invalid/poster',background:'https://test.invalid/art',rating:8,years:'2026',minutes:90,genres:['Drama'],description:'Sample description'});
  let calls=0, draws=0, lastAnswers;
  const F={ KINDS:[['movie','Movies'],['series','Shows'],['either','Either']],ERAS:[['any','Any time'],['new','Brand new']],TASTES:[['popular','Popular right now']],GENRES:['Drama'],
    load(answers,_,done){calls++;lastAnswers=answers;queueMicrotask(()=>done(null,{pool:[item(1)],note:''}));},
    draw(_,__,count){return Array.from({length:count},(_,i)=>item(i+draws++));}};
  const app=load('app.js'), code=app.slice(app.indexOf('function finder()'),app.indexOf('// ---- Settings ----'));
  const ctx=vm.createContext({ h,icon,button,TV:{finder:F,favorites:{contains:()=>false},length:()=> '1h 30m'},S:{watching:()=>[],poster:x=>x,background:()=> 'https://test.invalid/art'},
    enc:encodeURIComponent,web:x=>/^https:/.test(x||'')?x:'',picture:()=>h('div.art'),backdrop:()=>{},tint:()=>{},names:new Map(),getComputedStyle:()=>({gridTemplateColumns:Array(columns).fill('1px').join(' ')}),addEventListener:(n,f)=>{resize=f;},removeEventListener:()=>{},message:(...x)=>h('p',{},x) });
  let columns=3, resize;
  const made=vm.runInContext(code+'\nfinder()',ctx), page=made.el;
  made.show();
  const shuffle=find(page,n=>n.tag.includes('finder-shuffle')&&n.tag.startsWith('button'));
  assert.ok(shuffle.disabled);
  await new Promise(setImmediate);
  assert.ok(!shuffle.disabled);
  assert.ok(find(page,n=>n.tag.startsWith('div.finder-segment')));
  assert.ok(find(page,n=>n.tag==='select'&&n.props['aria-label']==='Release date'));
  assert.ok(find(page,n=>n.tag==='article.finder-hero'));
  assert.equal(find(page,n=>n.tag==='div.finder-grid').children.length,12);
  // Whole rows at any width, growing and shrinking with the window.
  const visible=()=>find(page,n=>n.tag==='div.finder-grid').children.filter(c=>!c.hidden).length;
  for (const [n,count] of [[7,14],[8,16],[5,15],[3,12]]) { columns=n; resize(); assert.equal(visible(),count); }
  const before=txt(find(page,n=>n.tag==='h2.finder-title'));
  shuffle.props.onclick();
  assert.notEqual(txt(find(page,n=>n.tag==='h2.finder-title')),before);
  const shows=find(page,n=>n.tag.startsWith('button')&&txt(n)==='Shows');
  shows.props.onclick();
  await new Promise(setImmediate);
  assert.equal(calls,2);
  assert.equal(lastAnswers.kind,'series');
});
