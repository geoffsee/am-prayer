import atlasAuth from "../../demo/droid/atlas-auth.jsonl" with { type: "text" };
import harborCheckout from "../../demo/claude/harbor-checkout.jsonl" with { type: "text" };
import ledgerClose from "../../demo/cursor/ledger-close.jsonl" with { type: "text" };
import notesSearch from "../../demo/grok/notes-search.jsonl" with { type: "text" };
import rolloutHarbor from "../../demo/codex/rollout-harbor.jsonl" with { type: "text" };
import manifest from "../../demo/manifest.json";
import { loadSessionsFromMemory } from "./loader.ts";
import type { SessionRecord } from "./types.ts";

export const DEMO_FILES: Record<string, string> = {
  "claude/harbor-checkout.jsonl": harborCheckout,
  "codex/rollout-harbor.jsonl": rolloutHarbor,
  "cursor/ledger-close.jsonl": ledgerClose,
  "droid/atlas-auth.jsonl": atlasAuth,
  "grok/notes-search.jsonl": notesSearch,
};

export async function loadDemoSessions(): Promise<SessionRecord[]> {
  return loadSessionsFromMemory(manifest, DEMO_FILES);
}
