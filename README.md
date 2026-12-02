# twobytwo

**Put everyone in their place.** Make the viral 2×2 charts: X poster types (shitposter / ships / teaches / idiot), aura charts, alignment charts, "how cooked is your job", AI-tool tier maps. Drop in X profiles, logos, emoji or images, drag them where they belong, and post it.

Your agents can make them too: remote MCP, local MCP, CLI, REST and plain URLs.

<p>
  <img src="docs/example-ai-tools.png" width="32%" alt="AI tools 2x2 chart" />
  <img src="docs/example-alignment.png" width="32%" alt="3x3 alignment chart" />
  <img src="docs/example-snacks.png" width="32%" alt="Snack chart" />
</p>

MIT licensed. No accounts, no tracking. Charts live in your browser and in their share links.

## Features

- **Any profile, instantly.** `@handle` pulls the X avatar. Also `github:`, `bsky:`, `yt:`, `ig:`, `tiktok:`, `reddit:`, `twitch:`, `threads:`, any website logo (`openai.com`), emoji (`🔥 Hot takes`), text stickers (`"Reply guys"`), image URLs, or uploaded/pasted/dropped images. Paste fifty at once.
- **23 templates** for X, AI, tech, careers, culture and fun, plus blank 2×2 and 3×3. Grids from 1×1 to 5×5 with cell labels (alignment charts).
- **Make your own templates.** Save any chart as a template, remix a built-in one, or start from scratch. Templates are links (`/t#t=…`): anyone who opens one can make a chart from it or remix it into their own.
- **Dense layout for big crowds.** 50 to 150 people with small avatars, names placed beside them (leader lines when it's tight), and a numbered key for any name that can't fit. Built for the "which AI creator to follow" kind of chart.
- **10 themes** (Midnight, Paper, Sunset, Ink, Notebook, Blueprint, Terminal, Bubblegum, Quadrant, Newsprint), 5 aspect ratios (1:1, 4:5, 5:4, 16:9, 9:16), axis tags outside or inside the plot, tag or coloured-text axis labels, guide lines, avatar shapes and sizes, ring colours, serif/sans/mono titles.
- **A real editor**: drag (Alt to snap), multi-select, arrow-key nudge, undo/redo, duplicate, tidy overlaps, `⌘K` command palette, zoom (`+`/`-`, pinch, ctrl+scroll), drop profile links or images onto the chart, paste anywhere, dark mode. On phones the chart stays big and the controls live in a bottom sheet.
- **Smart layout.** Names, stickers, axis tags and cell labels never collide. Items get nudged slightly for readability but never leave their cell.
- **Share.** The whole chart lives in the link (`/c#c=…`). Optional short links (`/c/AbC123`) with OG preview images for X cards. Post-to-X button, copy image to clipboard.
- **Export.** 2400px PNG, SVG, JSON. Fonts and avatars are embedded.
- **Library.** Every chart autosaves to your browser.

## For agents

```bash
# remote MCP (streamable HTTP, stateless)
claude mcp add --transport http twobytwo https://YOUR-DOMAIN/mcp

# or local MCP over stdio (renders PNGs on your machine)
claude mcp add twobytwo -- npx -y twobytwo mcp
```

Tools: `list_templates`, `create_chart`, `add_items`, `move_item`, `render_chart`, `describe_chart`, `share_chart`, `make_template`, `get_schema`.

Coordinates run 0–100. `x=100` is the right label (`axes.x.max`) and `y=100` is the top (`axes.y.max`). Item shorthand: `"@karpathy:90,85; github:torvalds; openai.com:70,20; 🔥 Fire:20,20"`.

Also served: `/llms.txt`, `/schema.json`, `/openapi.json`.

### URL API

```
/api/render.png?template=x-aura&title=Aura+check&items=@you:90,90;@them:10,10
/api/render.svg?c=<encoded chart>
/new?title=Who+ships&x=Talks,Ships&y=Bait,Teaches&items=@a:20,80;@b:85,15
/new?template=ai-creators&items=@karpathy:90,90;@swyx:70,80   # dense layout
/new?tpl=<template code>                                      # start from a shared template
```

Params: `title`, `subtitle`, `x=min,max`, `y=min,max`, `items`, `template`, `tpl`, `theme`, `grid=3x3`, `cells=a|b|c|d`, `aspect`, `density=dense`, `axisStyle=text`, `axisLabels=inside`, `guides=1`, `credit`, `c`.

### REST

```bash
curl -X POST https://YOUR-DOMAIN/api/render?format=png -H 'content-type: application/json' -d @chart.json > chart.png
curl -X POST https://YOUR-DOMAIN/api/charts -d @chart.json   # → { id, url, image }
```

### CLI

```bash
npx twobytwo new --template x-poster-types --items "@a:88,90; @b:12,20" > chart.json
npx twobytwo add chart.json "🔥 Hot takes:20,30"
npx twobytwo render chart.json -o chart.png      # --offline skips avatar fetches
npx twobytwo url chart.json                      # editor link
npx twobytwo describe chart.json
npx twobytwo templates | themes | schema | mcp
```

Set `TWOBYTWO_URL` to point links at your own deployment.

## Run it

```bash
git clone https://github.com/AatmanAJ/twobytwo && cd twobytwo
npm install
npm run dev          # http://localhost:5173, API and MCP included
npm test             # unit tests (core, worker, CLI, MCP)
npm run e2e          # Playwright end-to-end tests
```

## Deploy to Cloudflare

Everything runs on one Worker: the static app, the API, MCP and PNG rendering (resvg-wasm, about 1.5 MB gzipped, so it fits the free plan).

```bash
npx wrangler kv namespace create CHARTS   # for short links; paste the id into wrangler.toml
npm run deploy
```

Without the KV namespace, everything works except short links.

If you deploy a fork, point the landing page's star buttons at it (it shows that repo's live star count, cached at the edge through `/api/stars`):

```bash
VITE_REPO=https://github.com/you/twobytwo npm run deploy
```

The social card (`public/og.png`) is rendered from the landing page's isometric board. Re-render it after changing the hero: start `npx vite --port 4318`, then run `node scripts/og.mjs`.

## Layout

```
src/core     chart model, shorthand parser, SVG renderer, templates, themes, agent tools  (no DOM, runs anywhere)
src/app      React editor, landing page, viewer, agent docs
worker       Cloudflare Worker: API, MCP, share pages, avatar proxy
cli          CLI and stdio MCP server
tests        unit (vitest) and e2e (Playwright)
```

## Credits

Avatars and logos are looked up through a chain of sources, so one rate-limited service can't blank a chart: X via FixTweet / vxTwitter, GitHub and Bluesky directly, website logos via Google's favicon service, and [unavatar.io](https://unavatar.io) as the fallback for everything else (see `src/core/avatars.ts`). Emoji via [Twemoji](https://github.com/jdecked/twemoji) (CC-BY 4.0). Platform marks from [Simple Icons](https://simpleicons.org) (CC0); the trademarks belong to their owners.

Fonts bundled in this repo are all SIL OFL: Newsreader (landing page headings), Inter, Geist, Geist Mono, Instrument Serif, Inter Tight, JetBrains Mono. The editor's headings use Satoshi, which is loaded from the Fontshare CDN and not bundled, because its licence doesn't allow redistribution; without it they fall back to Geist. Not affiliated with X.

## License

MIT
