# nathanham.tech

Source for [nathanham.tech](https://nathanham.tech): a home screen that links
to several small sites, all in one React app.

| Route | Site |
| --- | --- |
| `/` | Home screen, generated from [`src/lib/sites.ts`](src/lib/sites.ts) |
| `/portfolio` | Portfolio: projects, experience and skills |
| `/travel` | Travel: trips, a map and the glass collection |
| `/games` | Games: Drunkopoly, blackjack, power hour and more (source in [`games/`](games)) |
| `/tv` | TV Home in the browser, signed in with your own Stremio account. Plain JavaScript in [`public/tv`](public/tv), no build; try it with `node scripts/tv-test.cjs` |
| `/finance` | Finance (password-gated): paychecks, bills, savings, taxes and PTO. See [FINANCE.md](FINANCE.md) |

Built with Vite, React, TypeScript, Tailwind and shadcn/ui. Data-backed pages
use [Supabase](https://supabase.com); table definitions and policies are in
[`supabase/`](supabase).

## Run locally

```bash
cp .env.example .env    # add the Supabase URL and anon key
npm install
npm run dev
```

## Deploy

`npm run build` writes the site to `docs/`, and GitHub Pages serves `docs/` on
`main` at the custom domain in `docs/CNAME`. The
[Deploy to GitHub Pages](.github/workflows/deploy.yml) workflow builds and
deploys on pushes that touch the site; it needs the `SUPABASE_URL` and
`SUPABASE_ANON_KEY` (the publishable key) repository secrets. A
[heartbeat workflow](.github/workflows/supabase-heartbeat.yml) pings Supabase
three times a day so the free project doesn't pause.

## Adding a site

Add its route in [`src/App.tsx`](src/App.tsx) and an entry in
[`src/lib/sites.ts`](src/lib/sites.ts); the home screen lists it if its
group is `main`. A plain HTML page in `public/`, like Remote, is listed in
[`src/pages/Home.tsx`](src/pages/Home.tsx) instead.

## The dog

The golden retriever on the home screen and the games page lives in [`src/mascot`](src/mascot):
`rig.ts` is his skeleton and gaits, `draw.ts` paints him, his clothes and his
toys, `turn.ts` paints him in 3D while he turns, `floor.ts` draws the glitching
floor and splashes, and `brain.ts` decides what he does. His coat, outfit, toy and habits
change with the month, along with the accent color and background; those are set
in [`src/lib/months.ts`](src/lib/months.ts). Add `?month=1` to `?month=12` to the
URL to preview a month.

The tab icon is `public/favicon.svg`, with PNG copies for browsers that need them.

## License

Code is [MIT](LICENSE). Photos, logos and personal content are not licensed for reuse.
