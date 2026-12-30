const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const code = name => fs.readFileSync(path.join(__dirname, '../public/tv/js', name), 'utf8');
const clean = value => JSON.parse(JSON.stringify(value));
const initial = { transportUrl: 'https://example.test/manifest.json', manifest: { id: 'starter', name: 'Starter' }, flags: { protected: true } };
function harness(start = [initial]) {
  let account = 'test-account', collection = clean(start), writes = 0, reads = 0;
  const requested = [], failures = new Set(), overrides = new Map();
  const hooks = { beforeManifest: null, failRead: false, failWrite: false };
  const ctx = vm.createContext({ URL });
  vm.runInContext(code('util.js'), ctx);
  ctx.TV.store = { get: () => account, set: (_, key) => { account = key; }, remove: () => { account = null; } };
  ctx.TV.post = (url, data, done) => queueMicrotask(() => {
    assert.equal(data.authKey, 'test-account');
    if (url.endsWith('addonCollectionGet')) {
      reads++;
      return hooks.failRead ? done('unreachable') : done(null, { result: { addons: clean(collection) } });
    }
    assert.ok(url.endsWith('addonCollectionSet'));
    writes++;
    if (hooks.failWrite) return done('unreachable');
    collection = clean(data.addons);
    done(null, { result: { success: true } });
  });
  ctx.TV.get = (url, done) => queueMicrotask(() => {
    requested.push(url);
    if (hooks.beforeManifest) hooks.beforeManifest(url);
    if (failures.has(url)) return done('unreachable');
    done(null, overrides.get(url) || { id: new URL(url).hostname, name: new URL(url).hostname });
  });
  vm.runInContext(code('stremio.js'), ctx);
  const S = ctx.TV.stremio, suggestions = clean(S.missingSuggested([]));
  const install = ids => new Promise(resolve => S.installSuggested(ids, (error, result) => resolve({ error, result: result && clean(result) })));
  return { S, suggestions, install, requested, failures, overrides, hooks,
    get collection() { return collection; }, set collection(v) { collection = clean(v); },
    get writes() { return writes; }, get reads() { return reads; },
    refresh: () => new Promise(resolve => S.addons((error, result) => resolve({ error, result: result && clean(result) }), true)) };
}

test('suggestions are a static list with no personal Debrid credentials or torrent-only source', () => {
  const h = harness(), items = h.suggestions;
  assert.deepEqual(items.map(s => s.id), ['free', 'free2', 'sports', 'tv']);
  for (const item of items) {
    const url = new URL(item.transportUrl);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.username + url.password + url.search, '');
    assert.ok(!/torrentio|debrid|apikey|token/i.test(item.transportUrl));
  }
  const encoded = new URL(items[1].transportUrl).pathname.split('/')[1];
  assert.equal(JSON.parse(Buffer.from(encoded, 'base64url').toString()).torbox, 'unset');
});

test('adds all missing entries in one save and preserves protected/existing configured entries', async () => {
  const h = harness();
  const existing = { transportUrl: 'https://hd.plavio.site/custom-user-settings/manifest.json', manifest: { id: 'custom', name: 'Configured' }, flags: { protected: false } };
  h.collection = [initial, existing];
  assert.equal(h.S.missingSuggested(h.collection).length, 3);
  const { error, result } = await h.install(h.suggestions.map(s => s.id));
  assert.equal(error, null);
  assert.equal(result.added.length, 3);
  assert.deepEqual(result.skipped, ['Free Movies & TV']);
  assert.equal(h.writes, 1);
  assert.deepEqual(h.collection.slice(0, 2), [initial, existing]);
  assert.equal(h.collection.length, 5);
  assert.equal(h.S.missingSuggested(h.collection).length, 0);
  const again = await h.install(h.suggestions.map(s => s.id));
  assert.equal(again.result.added.length, 0);
  assert.equal(h.writes, 1);
  assert.equal(h.requested.length, 3);
});

test('single button adds only that selection, supports empty account and refreshes installed cache', async () => {
  const h = harness([]);
  await h.refresh();
  const { error, result } = await h.install(['sports', 'not-in-allowlist']);
  assert.equal(error, null);
  assert.deepEqual(result.added, ['Live Sports']);
  assert.equal(h.collection.length, 1);
  assert.equal(h.requested.length, 1);
  assert.equal(h.writes, 1);
  assert.equal((await h.refresh()).result.length, 1);
  assert.equal(h.S.missingSuggested(h.collection).length, 3);
});

test('partial failure preserves successful additions and does not write invalid manifests', async () => {
  const h = harness();
  h.failures.add(h.suggestions[0].transportUrl);
  h.overrides.set(h.suggestions[1].transportUrl, { id: 'requires-settings', name: 'Setup', behaviorHints: { configurationRequired: true } });
  const { error, result } = await h.install(h.suggestions.map(s => s.id));
  assert.equal(error, null);
  assert.equal(result.added.length, 2);
  assert.equal(result.failed.length, 2);
  assert.equal(h.writes, 1);
  assert.equal(h.S.missingSuggested(h.collection).length, 2);
});

test('rechecks collection and manifest ID on save without replacing anything', async () => {
  const h = harness();
  const existing = { transportUrl: 'https://other.example.test/manifest.json', manifest: { id: 'nuviosports.xyz', name: 'Already Added' }, flags: { protected: false } };
  h.hooks.beforeManifest = () => { h.collection = [initial, existing]; };
  const { error, result } = await h.install(['sports']);
  assert.equal(error, null);
  assert.equal(result.added.length, 0);
  assert.deepEqual(result.skipped, ['Live Sports']);
  assert.equal(h.writes, 0);
  assert.deepEqual(h.collection, [initial, existing]);
});

test('does not save from failed reads or after account changes; reports failed writes', async () => {
  const h = harness();
  h.hooks.failRead = true;
  assert.ok((await h.install(['tv'])).error);
  assert.equal(h.writes, 0);
  h.hooks.failRead = false;
  h.hooks.failWrite = true;
  assert.ok((await h.install(['tv'])).error);
  assert.equal(h.writes, 1);
  assert.deepEqual(h.collection, [initial]);
  h.hooks.failWrite = false;
  h.hooks.beforeManifest = () => h.S.signOut();
  assert.ok((await h.install(['tv'])).error);
  assert.equal(h.writes, 1);
});

test('settings shows only missing suggestions, adds from button, and removes the section when complete', async () => {
  const h = harness([initial]);
  // Use the real settings function with a minimal in-memory DOM and the mocked account.
  class Element {
    constructor(tag, props) { this.tag = tag; this.props = props || {}; this.children = []; this.disabled = false; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(key, value) { this.props[key] = value; }
    get lastChild() { return this.children.at(-1); }
  }
  const add = (el, kids) => { for (const child of [kids].flat(3)) if (child || child === 0) el.append(child); return el; };
  const element = (tag, props, ...children) => add(new Element(tag, props), children);
  const button = (_, label, click) => element('button', { onclick: click }, element('span', null, label));
  const text = node => typeof node === 'string' ? node : node.children.map(text).join(' ');
  const find = (node, predicate) => typeof node === 'string' ? null : predicate(node) ? node : node.children.map(c => find(c, predicate)).find(Boolean);
  const click = node => { assert.ok(node); assert.equal(node.disabled, false); node.props.onclick(); };
  const wait = () => new Promise(resolve => setImmediate(resolve));
  const file = code('app.js');
  const settings = file.slice(file.indexOf('function settings()'), file.indexOf('// ---- The bar at the top'));
  const page = vm.runInNewContext(settings + '\nsettings()', {
    TV: { prefs: { languages: [], get: () => false }, streams: { clean: s => s } },
    S: h.S, h: element, add, button, spinner: () => element('span'), icon: () => element('span'), toast: () => {}, backdrop: () => {}, forget: () => {}, home: null
  }).el;
  assert.ok(!text(page).includes('Suggested add-ons'));
  await wait();
  assert.ok(text(page).includes('Suggested add-ons'));
  click(find(page, n => n.props['aria-label'] === 'Add Live Sports'));
  await wait();
  assert.ok(!find(page, n => n.props['aria-label'] === 'Add Live Sports'));
  assert.ok(find(page, n => n.props['aria-label'] === 'Add Live TV'));
  click(find(page, n => n.tag === 'button' && text(n) === 'Add all missing'));
  await wait();
  assert.ok(!text(page).includes('Suggested add-ons'));
  assert.equal(h.collection.length, 5);
});
