# Contributing

AM Prayer is an open-source CLI. Keep changes local-first, tested, and honest about what leaves the machine.

## Setup

```bash
bun install
bun test
bun run typecheck
```

## Guidelines

- Use Bun for install, test, and typecheck.
- Add or update tests with behavior changes. The suite requires 100% line and function coverage.
- Do not commit personal agent session dumps. Use `demo/` or `test-data/` synthetic fixtures.
- New agent support belongs in `agent-configs.json` and the loader/parser path, with fixtures.

## Pull requests

Describe the user-facing change, the privacy impact if any, and the commands you ran.
