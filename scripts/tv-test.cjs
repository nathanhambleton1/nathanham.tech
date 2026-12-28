// Runs /tv on this computer.
//   node scripts/tv-test.cjs                    the real thing: http://localhost:8768/tv/
//   node scripts/tv-test.cjs <folder of clips>  a made-up Stremio account at http://localhost:8769/tv/,
//                                               whose add-on lists the clips in that folder
// A clip with "blocked" in its name is served the way a server that shuts out web pages would.
const http = require('http'), fs = require('fs'), path = require('path');
const clips = process.argv[2], PORT = clips ? 8769 : 8768, me = `http://localhost:${PORT}`, site = path.join(__dirname, '../public');
const ago = h => new Date(Date.now() - h * 3600e3).toISOString();
const item = (_id, type, name, state) => [_id, { _id, type, name, removed: false, temp: false, state: { overallTimeWatched: 0, timesWatched: 0, watched: '', ...state } }];
const library = new Map([
  item('tt15239678', 'movie', 'Dune: Part Two', { timeOffset: 20000, duration: 60000, video_id: 'tt15239678', lastWatched: ago(2) }),
  item('tt0903747', 'series', 'Breaking Bad', { timeOffset: 0, duration: 60000, video_id: 'tt0903747:1:6', timesWatched: 1, lastWatched: ago(1) }),
]);
const fake = { transportUrl: me + '/addon/manifest.json', manifest: { id: 'fake', name: 'Fake', types: ['movie', 'series', 'tv'], idPrefixes: ['tt', 'ch'], resources: ['stream', 'subtitles'], catalogs: [{ type: 'tv', id: 'live', name: 'Live' }] } };
// NEW=1 starts with what a brand-new Stremio account has.
const starter = ['https://v3-cinemeta.strem.io/manifest.json', 'https://watchhub.strem.io/manifest.json', 'https://opensubtitles-v3.strem.io/manifest.json'];
let approved = false, addons = [fake];
if (process.env.NEW) Promise.all(starter.map(async (transportUrl, i) => ({ transportUrl, transportName: 'http', manifest: await (await fetch(transportUrl)).json(), flags: { official: true, protected: !i } }))).then(list => { addons = list; });
const shim = `<script>(function () { var open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { open.call(this, m, u.replace(/^https:\\/\\/(api\\.strem\\.io|link\\.stremio\\.com)/, '${me}')); }; })();</script>`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp4': 'video/mp4', '.mkv': 'video/x-matroska', '.m3u8': 'application/vnd.apple.mpegurl', '.ts': 'video/mp2t' };
http.createServer((req, res) => {
  let body = '';
  req.on('data', d => body += d).on('end', () => {
    const url = decodeURIComponent(req.url.split('?')[0]), json = v => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(v)); };
    res.setHeader('Cache-Control', 'no-store');
    if (url === '/' || url === '/tv') { res.writeHead(301, { Location: '/tv/' }); return res.end(); }
    let file = path.join(site, path.normalize(url.endsWith('/') ? url + 'index.html' : url));
    if (clips) {
      const names = fs.readdirSync(clips).filter(n => /\.(mkv|mp4)$/.test(n)).sort();
      if (url === '/approve') { approved = true; return res.end('ok'); }
      if (url === '/library') return json([...library.values()]);
      if (url === '/api/create') return json({ result: { code: 'TEST' } });
      if (url === '/api/read') return json({ result: approved ? { authKey: 'fake' } : {} });
      if (url === '/api/datastoreGet') { const q = JSON.parse(body); return json({ result: q.all ? [...library.values()] : q.ids.map(i => library.get(i)).filter(Boolean) }); }
      if (url === '/api/datastorePut') { JSON.parse(body).changes.forEach(c => library.set(c._id, c)); return json({ result: { success: true } }); }
      if (url === '/api/addonCollectionGet') return json({ result: { addons } });
      if (url === '/api/addonCollectionSet') { addons = JSON.parse(body).addons; return json({ result: { success: true } }); }
      if (url === '/addon/manifest.json') { res.setHeader('Access-Control-Allow-Origin', '*'); return json(fake.manifest); }
      if (url.startsWith('/addon/subtitles/')) return json({ subtitles: [{ id: '1', lang: 'eng', url: me + '/subs.srt' }] });
      if (url === '/subs.srt') return res.end([...Array(60)].map((_, i) => `${i}\n00:${String(i * 2 / 60 | 0).padStart(2, 0)}:${String(i * 2 % 60).padStart(2, 0)},000 --> 00:${String(i * 2 / 60 | 0).padStart(2, 0)}:${String(i * 2 % 60 + 1).padStart(2, 0)},900\n<i>Line</i> ${i}\n`).join('\n'));
      if (url.startsWith('/addon/catalog/tv/')) return json({ metas: ['ESPN HD', 'ABC', 'FOX', 'NBA TV', 'NFL Network', 'ESPN2', 'NBC', 'CBS'].map((name, i) => ({ id: 'ch' + i, type: 'tv', name })) });
      if (url.startsWith('/addon/stream/tv/')) return json({ streams: [{ name: 'Down', url: me + '/clips/none.m3u8' }, { name: 'HD 720p', url: me + '/clips/live.m3u8' }] });
      if (url.startsWith('/addon/stream/')) return json({ streams: names.map(n => ({ name: '[AD+] Fake\n1080p', title: n + '\n7 GB', url: `${me}/clips/${encodeURIComponent(n)}`, behaviorHints: { filename: n } })) });
      if (url.startsWith('/clips/')) { file = path.join(clips, path.basename(url)); if (!/blocked/.test(url)) res.setHeader('Access-Control-Allow-Origin', '*'); }
    }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    if (clips && file.endsWith('tv/index.html')) { res.setHeader('Content-Type', 'text/html'); return res.end(fs.readFileSync(file, 'utf8').replace('<script src', shim + '\n<script src')); }
    const size = fs.statSync(file).size, m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ''), from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (from >= size && size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    res.writeHead(m ? 206 : 200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1, ...(m && { 'Content-Range': `bytes ${from}-${to}/${size}` }) });
    const stream = fs.createReadStream(file, { start: from, end: to });
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
}).listen(PORT, 'localhost', () => console.log(`${me}/tv/`));
