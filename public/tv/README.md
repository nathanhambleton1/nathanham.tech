# TV Home for the browser

The web version of TV Home, at [nathanham.tech/tv](https://nathanham.tech/tv/). Each browser signs in
to a Stremio account (on Stremio's own page), and that account's add-ons supply the videos. Nothing
of anyone's account is in this code; the sign-in is kept in the browser's local storage.

| File | What it does |
| --- | --- |
| `js/app.js` | The pages |
| `js/player.js` | The player's controls, picking versions, saving your place |
| `js/engine.js` | Getting a file to play: as it is, or taken apart and repacked with its sound turned into AAC |
| `js/cast.js` | Who's in a title, with photos: TVmaze for shows, Wikidata for movies |
| `js/dom.js`, `icons.js` | Building blocks |
| `util`, `watched`, `stremio`, `prefs`, `favorites`, `alldebrid`, `streams`, `sports`, `finder`, `trailer` | From the Samsung app (`samsung/app/js` in the tv_home repo), adjusted for browsers |
| `vendor/` | [Mediabunny](https://mediabunny.dev) 1.66.8 with its AC-3, DTS and AAC parts (MPL-2.0, with FFmpeg under LGPL-2.1), and [hls.js](https://github.com/video-dev/hls.js) (Apache-2.0) |

What a browser can't do: torrents, TrueHD sound, links that need special headers, and plain http
links that don't also answer https. If a server won't let a web page read its files, the browser
plays the bare link, and Dolby or DTS sound in it may be missing; the player notices and moves on.

`node scripts/tv-test.cjs` runs it locally. Give it a folder of clips to use a made-up account.
