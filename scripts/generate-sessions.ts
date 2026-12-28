#!/usr/bin/env bun
/** Generate clearly synthetic, adapter-shaped agent conversation fixtures. */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

type Agent = "junie" | "codex" | "claude" | "agy" | "grok" | "cursor" | "droid";
const agents: Agent[] = ["junie", "codex", "claude", "agy", "grok", "cursor", "droid"];
const args = Bun.argv.slice(2);
const value = (flag: string, fallback: string) => args.includes(flag) ? args[args.indexOf(flag) + 1] ?? fallback : fallback;
const count = Math.max(1, Math.min(1000, Number(value("--count", "5")) || 5));
const output = value("--out", "./test-data");
const selected = (value("--agents", agents.join(",")).split(",").map(x => x.trim().toLowerCase()).filter(x => agents.includes(x as Agent))) as Agent[];
const topics = ["add pagination to the projects endpoint", "fix timezone handling in date filters", "write tests for the cache invalidation path", "improve the settings page keyboard navigation", "trace the retry bug in the upload worker"];
const pick = <T,>(xs: T[], seed: number) => xs[seed % xs.length]!;
const id = () => crypto.randomUUID();

function conversation(agent: Agent, n: number) {
  const sessionId = id(), project = `/workspace/sample-${(n % 4) + 1}`, now = Date.now() - (count - n) * 3_600_000;
  const prompt = pick(topics, n + agents.indexOf(agent));
  const messages = [
    { role: "user", content: prompt, timestamp: now },
    { role: "assistant", content: `I’ll inspect the relevant code and make a focused change for: ${prompt}.`, timestamp: now + 1200 },
    { role: "assistant", content: "The behavior is covered by a small implementation update and a regression fixture. The generated conversation is synthetic test data.", timestamp: now + 4200 },
  ];
  // Keep a common envelope while retaining adapter-shaped agent metadata.
  const meta: Record<Agent, Record<string, unknown>> = {
    junie: { source: "junie", processId: 10000 + n }, codex: { source: "codex", threadName: prompt },
    claude: { source: "claude", project }, agy: { source: "antigravity", workspace: project },
    grok: { source: "grok", workspace: project }, cursor: { source: "cursor", workspace: project }, droid: { source: "droid", workspace: project },
  };
  return { synthetic: true, agent, sessionId, title: prompt, project, startedAt: new Date(now).toISOString(), updatedAt: new Date(now + 4200).toISOString(), metadata: meta[agent], messages };
}

await mkdir(output, { recursive: true });
for (const agent of selected) {
  const dir = join(output, `.${agent}`); await mkdir(dir, { recursive: true });
  for (let n = 1; n <= count; n++) await Bun.write(join(dir, `session-${String(n).padStart(4, "0")}.json`), JSON.stringify(conversation(agent, n), null, 2) + "\n");
}
console.log(`Wrote ${selected.length * count} synthetic sessions to ${output}`);
