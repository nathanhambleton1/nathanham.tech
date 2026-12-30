// Who's in a movie or show, with photos. As on the iPhone, a show's cast comes from TVmaze. IMDb,
// where the iPhone gets movie actors' photos, doesn't answer web pages, so those are Wikidata's.
// Only the title's public IMDb id is ever sent.
const kept = new Map(); // id -> promise of [{ name, role, photo }]

async function json(url) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 10000);
  try {
    const r = await fetch(url, { signal: stop.signal, headers: { Accept: 'application/json' } });
    return r.ok ? await r.json() : null;
  } catch (e) { return null; } finally { clearTimeout(timer); }
}
const same = name => (name || '').normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();

async function show(id) {
  const found = await json('https://api.tvmaze.com/lookup/shows?imdb=' + encodeURIComponent(id));
  const list = found && found.id && await json(`https://api.tvmaze.com/shows/${found.id}/cast`), seen = new Set();
  return (Array.isArray(list) ? list : []).map(x => ({ name: x.person && x.person.name, role: (x.character && x.character.name) || '', photo: (x.person && x.person.image && x.person.image.medium) || '' }))
    .filter(p => p.name && !seen.has(p.name) && seen.add(p.name)).slice(0, 20);
}

// Wikidata's rows (one per person, part and photo) as people: the names the title lists come
// first, in their order, then the best known. Exported for the tests.
export function people(rows, meta) {
  const all = new Map(), text = (r, k) => (r[k] && r[k].value) || '', listed = [meta.cast || []].flat().map(same);
  for (const r of rows) {
    const name = text(r, 'pLabel'), director = /P57$/.test(text(r, 'kind')), key = text(r, 'p') + director;
    if (!name || /^Q\d+$/.test(name)) continue;
    const part = text(r, 'cLabel'), p = all.get(key) || { name, role: director ? 'Director' : /^Q\d+$/.test(part) ? '' : part, photo: '', known: Number(text(r, 'links')) || 0, director };
    const pic = text(r, 'pic');
    if (!p.photo && pic) p.photo = pic.replace(/^http:/, 'https:') + '?width=250';
    all.set(key, p);
  }
  const place = p => { const i = listed.indexOf(same(p.name)); return i < 0 ? 99 : i; }, list = [...all.values()];
  const actors = list.filter(p => !p.director).sort((a, b) => place(a) - place(b) || !a.photo - !b.photo || b.known - a.known);
  for (const [i, name] of [meta.cast || []].flat().entries()) if (!actors.some(a => same(a.name) === same(name))) actors.splice(i, 0, { name, role: '', photo: '' });
  const directors = list.filter(p => p.director);
  for (const name of [meta.director || []].flat()) if (!directors.some(d => same(d.name) === same(name))) directors.push({ name, role: 'Director', photo: '' });
  return [...actors.slice(0, 16), ...directors.slice(0, 3)].map(({ name, role, photo }) => ({ name, role, photo }));
}
async function film(id, meta) {
  const query = `SELECT ?p ?pLabel ?pic ?kind ?cLabel ?links WHERE { ?m wdt:P345 "${id}"; ?kind ?s. VALUES (?kind ?v) { (p:P161 ps:P161) (p:P725 ps:P725) (p:P57 ps:P57) } ?s ?v ?p. ?p wikibase:sitelinks ?links. OPTIONAL { ?p wdt:P18 ?pic } OPTIONAL { ?s pq:P453 ?c } SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". } } LIMIT 200`;
  const r = await json('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query));
  return people((r && r.results && r.results.bindings) || [], meta);
}
export function cast(type, id, meta) {
  if (!/^tt\d+$/.test(id)) return Promise.resolve([]);
  if (!kept.has(id)) kept.set(id, (async () => {
    const list = type === 'series' ? await show(id) : [];
    return list.length ? list : film(id, meta);
  })().then(list => { if (!list.some(p => p.photo)) kept.delete(id); return list; })); // ask again next time
  return kept.get(id);
}
