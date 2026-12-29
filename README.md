# am-prayer

Continuity, *undaunted*.

am-prayer is a local-first continuity CLI and terminal UI for people who code with many agents. It carries session histories and live `git status` forward, so the next sitting continues from the same thread.

The open-source product grew out of the `morning-briefing` prototype: OpenTUI, `@di-framework/ai`, and a registry of local agent session stores.

## Why it exists

Claude Code, Codex, Cursor, Factory Droid, Antigravity, Grok, Junie, and Hermes each keep their own history. am-prayer holds those sessions as one thread across projects, so the next sitting continues the same work.

- Session transcripts stay on your machine.
- The instant timeline needs no model call.
- AI briefings reuse a coding-agent subscription you already have, defaulting to `codex:subscription`.
- While a TUI briefing is running, am-prayer shows the prayer of the day from `PRAYER_API_URL` (`GET /api/prayer/today`, default `https://prayer.geoffsee.com`). If that request fails, the wait screen shows a spinner until the brief is ready.

## Install

```bash
bun install
bun run tui
```

Publish builds the CLI into a single file, `bin/am-prayer.js`, and bumps the patch version when the current version is already on npm. After the package is on npm:

```bash
bunx am-prayer
```

Or pack and install the CLI globally:

```bash
bun run pack:tgz
bun i -g ./am-prayer-*.tgz
```

## Usage

```bash
am-prayer                              # Launch the TUI with the welcome timeline
am-prayer --timeline                   # Print the instant local thread
am-prayer --demo                       # Explore the bundled synthetic continuity dataset
am-prayer --brief                      # Print a 24h continuity brief
am-prayer --brief --window 12h
am-prayer --brief --project harbor
am-prayer --provider claude
am-prayer --help
PRAYER_API_URL=http://localhost:5173 am-prayer
```

`morning-briefing` remains available as a command alias.

### TUI keys

- **Enter / Esc** — Dismiss the welcome timeline
- **t** — Re-open the timeline
- **b** — Brief every project
- **r** — Deep-dive the selected project
- **p** — Cycle subscription CLI (`codex` → `claude` → `agy` → `grok` → `junie`)
- **1–4** — Switch time window (`12h` / `24h` / `48h` / `All`)
- **a** — Cycle agent filter · **Tab** — Switch panes · **c** — Copy `cd <path>` · **y** — Copy briefing · **q** — Quit

## Website

The marketing site is a static GitHub Pages build. It has no application server and no waitlist database. Pricing and the team edition stay hidden until those product details are settled. Rebuild with `BUN_PUBLIC_SHOW_PRICING_AND_TEAM=true` to show them.

```bash
bun run build:site   # writes dist/pages
bun run site         # build, then preview on http://localhost:4173
```

On GitHub, set **Settings → Pages → Source** to **GitHub Actions**. The `pages.yml` workflow builds `dist/pages` and deploys it. Project sites are served from `/<repo>/`; the client router detects that base path.

## Development

```bash
bun test          # 100% line and function coverage
bun run typecheck
bun run tui
bun run build:cli # writes bin/am-prayer.js
bun run site
```

## Privacy

am-prayer reads local agent logs and git metadata. It does not run a hosted transcript store. See [PRIVACY.md](./PRIVACY.md) and [SECURITY.md](./SECURITY.md).

## License

MIT
