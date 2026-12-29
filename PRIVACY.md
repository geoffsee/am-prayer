# Privacy

am-prayer is a local program. It reads coding-agent session files already stored on the machine and git metadata from the repositories those sessions name.

## What the CLI reads

- Local session stores listed in `agent-configs.json`
- Read-only `git status` and `git log` for discovered workspace paths

The instant `--timeline` path does not call a model.

## Prayer of the day

While a TUI briefing is running, am-prayer requests `GET /api/prayer/today` from `PRAYER_API_URL` (default `https://prayer.geoffsee.com`). That request asks only for the day's prayer. It does not send session transcripts, git metadata, or briefing text. If the prayer API is unreachable, the TUI shows a spinner instead.

## AI briefings

When you request an AI briefing, am-prayer uses the provider and authentication route you configured. The default is a local Codex subscription CLI through `@di-framework/ai`. That provider receives the briefing prompt and the tool results the recovery agent requests, including session excerpts and git status. Review that provider's terms the same way you do when you use the agent directly.

am-prayer does not operate a hosted transcript store.

## Marketing site

The public marketing site is a static GitHub Pages build. It serves a synthetic demo timeline and does not collect emails.
