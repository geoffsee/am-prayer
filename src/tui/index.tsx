#!/usr/bin/env bun
/** @jsxImportSource @opentui/react */
import React from "react";
import type { ChatModelAuth, ChatModelProvider } from "@di-framework/ai";
import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { buildQuickTimelineFallback, formatRouteLabel, runDiBriefing } from "./briefing-agent.ts";
import type { WorkerMessage, WorkerRequest } from "./briefing-worker.ts";
import { loadDemoSessions } from "./demo-dataset.ts";
import { filterByTimeWindow, groupByProject, loadSessions } from "./loader.ts";
import { MorningBriefingApp } from "./App.tsx";
import type { TimeWindow } from "./types.ts";

const args = Bun.argv.slice(2);

// Isolated subprocess worker mode used by the TUI so subscription CLI stderr
// (e.g. Codex/Claude progress logs) is captured via pipes and never corrupts the TTY.
if (args.includes("--brief-worker")) {
  const emit = (msg: WorkerMessage) => {
    process.stdout.write(JSON.stringify(msg) + "\n");
  };
  try {
    const raw = await new Response(Bun.stdin.stream()).text();
    const req = JSON.parse(raw) as WorkerRequest;
    const result = await runDiBriefing({
      projects: req.projects,
      sessions: req.sessions,
      timeWindow: req.timeWindow,
      selectedProject: req.selectedProject,
      mode: req.mode,
      provider: req.provider,
      auth: req.auth,
      model: req.model,
      onProgress: (progress) => emit({ type: "progress", progress }),
    });
    emit({ type: "result", result });
    process.exit(0);
  } catch (err) {
    emit({ type: "error", message: err instanceof Error ? err.message : String(err) });
    process.exit(1);
  }
}

const valueOf = (flag: string): string | undefined => {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : undefined;
};

if (args.includes("--help") || args.includes("-h")) {
  console.log(`am-prayer — Local-first morning recovery for multi-agent coding

Usage:
  am-prayer [options]

Options:
  --brief               Print an AI recovery briefing to stdout (no TUI)
  --timeline            Print the instant local timeline (no AI, no network)
  --demo                Load the bundled synthetic demo dataset
  --window <w>          Time window: 12h | 24h | 48h | all (default: 24h)
  --project <name>      Deep-dive a single project in --brief mode
  --provider <p>        AI provider: codex | claude | agy | grok | junie | openai | anthropic | xai
                        (default: PROVIDER env or codex)
  --auth <mode>         Auth route: subscription | api (default: AUTH env or subscription for CLIs)
  --model <name>        Optional model override (default: MODEL env)
  --limit <n>           Max recent sessions scanned per agent from ~/ (default: 20)
  --data <dir>          Load from an exported dataset dir (manifest.json) instead of live ~/ dirs
  -h, --help            Show this help message

Environment:
  PRAYER_API_URL        Base URL for GET /api/prayer/today (default: https://prayer.geoffsee.com)
                        Shown in the TUI while a briefing is running. If the request fails,
                        the wait screen shows a spinner instead.

Examples:
  am-prayer                              # Launch TUI with startup timeline modal
  am-prayer --timeline                   # Instant local recap, no model call
  am-prayer --demo                       # Explore the bundled overnight demo
  am-prayer --brief                      # Print 24h recovery plan via codex subscription
  am-prayer --brief --provider claude    # Use claude subscription CLI
  am-prayer --brief --project spec-ai    # Deep-dive one project + live git status
`);
  process.exit(0);
}

const datasetDir = valueOf("--data");
const limitRaw = valueOf("--limit");
const limitPerAgent = limitRaw ? Math.max(1, Number(limitRaw) || 20) : 20;
const provider = valueOf("--provider") as ChatModelProvider | undefined;
const auth = valueOf("--auth") as ChatModelAuth | undefined;
const model = valueOf("--model");

const sessions = args.includes("--demo")
  ? await loadDemoSessions()
  : await loadSessions(datasetDir ? { datasetDir } : { limitPerAgent });

if (args.includes("--timeline")) {
  const rawWindow = valueOf("--window") ?? "24h";
  const timeWindow: TimeWindow =
    rawWindow === "12h" || rawWindow === "24h" || rawWindow === "48h" || rawWindow === "all"
      ? rawWindow
      : "24h";
  const filtered = filterByTimeWindow(sessions, timeWindow);
  const projects = groupByProject(filtered);
  console.log(buildQuickTimelineFallback(projects, filtered));
  process.exit(0);
}

if (args.includes("--brief")) {
  const rawWindow = valueOf("--window") ?? "24h";
  const timeWindow: TimeWindow =
    rawWindow === "12h" || rawWindow === "24h" || rawWindow === "48h" || rawWindow === "all"
      ? rawWindow
      : "24h";
  const projectFilter = valueOf("--project") ?? "";
  const filtered = filterByTimeWindow(sessions, timeWindow);
  const projects = groupByProject(filtered);
  const selectedProject = projectFilter
    ? projects.find(
        (p) =>
          p.projectName.toLowerCase().includes(projectFilter.toLowerCase()) ||
          p.projectPath.toLowerCase().includes(projectFilter.toLowerCase())
      )
    : undefined;

  const result = await runDiBriefing({
    projects,
    sessions: filtered,
    timeWindow,
    selectedProject,
    provider,
    auth,
    model,
    onProgress: (p) => console.error(`[DI-AI] ${p.step}`),
  });
  const route = formatRouteLabel({
    provider: result.provider,
    auth: result.auth,
    model: result.model,
  });
  console.log(`\n=== am-prayer (${result.targetLabel}) via ${route} ===\n`);
  console.log(result.markdown);
  process.exit(0);
}

const renderer = await createCliRenderer({ exitOnCtrlC: true });
createRoot(renderer).render(
  <MorningBriefingApp
    sessions={sessions}
    initialProvider={provider}
    initialAuth={auth}
    initialModel={model}
  />
);
