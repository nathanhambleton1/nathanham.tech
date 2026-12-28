# nathanham.tech

Source for [nathanham.tech](https://nathanham.tech): a home screen that links
to several small sites, all in one React app.

| Route | Site |
| --- | --- |
| `/` | Home screen, generated from [`src/lib/sites.ts`](src/lib/sites.ts) |
| `/portfolio` | Portfolio: projects, experience and skills |
| `/travel` | Our Travels: trips, a map and the glass collection |
| `/drunk` | Games: Drunkopoly, blackjack, beer pong, power hour and more (source in [`drunk/`](drunk)) |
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
[`src/lib/sites.ts`](src/lib/sites.ts); the home screen picks it up.

## License

Code is [MIT](LICENSE). Photos, logos and personal content are not licensed for reuse.
