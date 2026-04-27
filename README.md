# Daily News Widget

A Windows widget that auto-starts when you log in, pulls in news from ~19 RSS feeds
across AI, developer tools, Claude Code, agents, web dev, and security, and summarizes
everything with Claude. Brief 2-3 sentence summaries, a "Learn more" button for any
item, and a weekly roundup of the most impactful news.

## What you get

- **All / AI / Dev / Claude / Agents / Security / Web** tabs with brief daily summaries
- **Learn more** button → Claude writes a deeper 6-10 sentence explanation on demand
- **Week** tab → top-5 highlights + a single-paragraph theme of the week
- **System tray icon** with Show / Refresh now / Quit
- **Auto-starts hidden** on Windows login (registered via `app.setLoginItemSettings`)
- **Always-on-top toggle** via the `⇧` button in the titlebar
- **Draggable & resizable** frameless widget; window size/position persists

## Requirements

- Windows 10+
- Node.js 18+ (just for installing the app — not needed after packaging)
- An Anthropic API key → https://console.anthropic.com/

## Install and run (dev mode)

```bash
# 1. Install dependencies
npm install

# 2. Create your .env from the template
cp .env.example .env
# then open .env and paste your ANTHROPIC_API_KEY

# 3. Start the widget
npm start
```

The first launch registers auto-start with Windows. On reboot, the widget launches
hidden to the system tray — click the tray icon to show it.

## Build a Windows installer

```bash
npm run build:win
```

Output: `dist/Daily News Widget Setup 0.1.0.exe`. Run that installer on any Windows
machine. It will:
- Install to `%LOCALAPPDATA%`
- Create a Desktop shortcut
- Register itself for auto-launch at login

## Where data lives

```
%APPDATA%\daily-news-widget\data\
  digest.json       the current day's curated items
  weekly.json       the current week's summary
  history.json      past 30 days of curated items (input for weekly summary)
  seen.json         items already curated (so the same story isn't re-summarized)
  settings.json     window position, pin state
```

Delete these to reset. No analytics, no telemetry.

## Schedule

- **Daily fetch**: 08:00 local time (via `node-cron`)
- **Weekly summary**: Sundays 19:00 local
- **On startup**: if cache is >6 hours stale, runs a fetch after 4 seconds
- **Manual**: click `↻` in the titlebar, or right-click the tray icon → Refresh now

## Sources

All RSS feeds — no scraping. See `src/fetcher.js` to add / remove.

Currently includes: Hacker News (main + Show HN), Anthropic News, OpenAI Blog, Simon
Willison, The Verge AI, VentureBeat AI, MIT Tech Review AI, Bleeping Computer, The
Hacker News, Krebs on Security, r/MachineLearning, r/LocalLLaMA, r/ClaudeAI,
r/ChatGPTCoding, r/webdev, DEV AI, DEV WebDev, GitHub Trending.

## How curation works

Each fetch sends up to 60 new items to Claude Opus 4.7 with a system prompt describing
your interests (AI, dev tools, Claude Code, agents, web dev, security). Claude filters
out irrelevant items, writes a 2-3 sentence summary each, assigns a category, and rates
impact 1-10. The system prompt is marked `cache_control: ephemeral`, so repeated
refreshes only pay for the varying input.

Weekly summaries use the last 7 days of curated items (not raw RSS) and ask Claude to
pick the 5 most impactful items across all categories plus one theme paragraph.

## Cost estimate

With Opus 4.7 (\$5 input / \$25 output per million tokens) and adaptive thinking:
- Daily fetch: ~\$0.05–\$0.15 depending on how many items are fresh
- Weekly summary: ~\$0.02
- Learn more: ~\$0.01 per click

A \$5 Anthropic credit typically covers 1–2 months of daily use.

## Tweaking

- **Categories / interests**: edit `CURATE_SYSTEM` in `src/summarizer.js`
- **Sources**: edit `SOURCES` in `src/fetcher.js`
- **Schedule**: edit the `cron.schedule(...)` lines at the bottom of `main.js`
- **Window size on first launch**: edit the defaults in `main.js` → `createWindow`
- **Disable auto-start**: set `setAutoStart(false)` in `main.js` and rebuild

## Assets (optional)

For a nicer packaged app, drop these into `assets/`:
- `icon.ico` — app icon used by the installer
- `tray.png` — 16x16 or 32x32 PNG for the system tray (fallback: 1x1 transparent pixel)

Without them the app still runs; the tray just shows a generic icon.

## Model

Uses `claude-opus-4-7` with `thinking: { type: 'adaptive' }` and prompt caching on the
curation system prompt. To downgrade for cost, change `MODEL` in `src/summarizer.js` to
`claude-sonnet-4-6` (about 5x cheaper, nearly as good for curation).

## License

MIT.
