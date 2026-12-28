import { fileURLToPath } from "node:url";
import type { ChatModelAuth, ChatModelProvider } from "@di-framework/ai";
import type { BriefingProgress, BriefingResult } from "./briefing-agent.ts";
import type { ProjectGroup, SessionRecord, TimeWindow } from "./types.ts";

export interface WorkerRequest {
  projects: ProjectGroup[];
  sessions: SessionRecord[];
  timeWindow: TimeWindow;
  selectedProject?: ProjectGroup;
  mode?: "full" | "timeline";
  provider?: ChatModelProvider;
  auth?: ChatModelAuth;
  model?: string;
}

export type WorkerMessage =
  | { type: "progress"; progress: BriefingProgress }
  | { type: "result"; result: BriefingResult }
  | { type: "error"; message: string };

export interface IsolatedBriefingHandle {
  promise: Promise<BriefingResult>;
  cancel: () => void;
}

export function resolveBriefingWorkerScript(
  entryScript?: string,
  moduleUrl: string = import.meta.url
): string {
  if (entryScript) return entryScript;
  const self = fileURLToPath(moduleUrl);
  if (self.endsWith("briefing-worker.ts") || self.endsWith("briefing-worker.js")) {
    return fileURLToPath(new URL("./index.tsx", moduleUrl));
  }
  return self;
}

/**
 * Runs @di-framework/ai's briefing agent inside an isolated child Bun process
 * with piped stdout/stderr.
 *
 * Why: @di-framework/ai's SubscriptionChatModel spawns native CLIs (codex,
 * claude, etc.) with `stderr: "inherit"`. Inside an OpenTUI full-screen app,
 * any inherited stderr output scrolls and corrupts the terminal buffer.
 * Piping the worker's stdio keeps the TUI screen 100% clean.
 */
export function startIsolatedBriefing(
  req: WorkerRequest,
  onProgress?: (progress: BriefingProgress) => void,
  entryScript?: string
): IsolatedBriefingHandle {
  const script = resolveBriefingWorkerScript(entryScript);

  const proc = Bun.spawn([process.execPath, script, "--brief-worker"], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });

  let cancelled = false;
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    proc.kill();
  };

  // Send JSON payload on stdin and close it.
  proc.stdin.write(JSON.stringify(req));
  proc.stdin.end();

  const promise = (async (): Promise<BriefingResult> => {
    // Drain stderr silently (keep tail for diagnostics if worker exits non-zero).
    const stderrPromise = new Response(proc.stderr).text();

    const reader = proc.stdout.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finalResult: BriefingResult | null = null;
    let workerError: string | null = null;

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nlIdx = buffer.indexOf("\n");
        while (nlIdx !== -1) {
          const line = buffer.slice(0, nlIdx).trim();
          buffer = buffer.slice(nlIdx + 1);
          if (line.startsWith("{")) {
            try {
              const msg = JSON.parse(line) as WorkerMessage;
              if (msg.type === "progress") {
                onProgress?.(msg.progress);
              } else if (msg.type === "result") {
                finalResult = msg.result;
              } else if (msg.type === "error") {
                workerError = msg.message;
              }
            } catch {
              // ignore non-protocol stdout lines
            }
          }
          nlIdx = buffer.indexOf("\n");
        }
      }
    } finally {
      reader.releaseLock();
    }

    const [exitCode, stderrText] = await Promise.all([proc.exited, stderrPromise]);
    if (cancelled) {
      throw new Error("Briefing cancelled");
    }
    if (workerError) {
      throw new Error(workerError);
    }
    if (finalResult) {
      return finalResult;
    }
    const tail = stderrText.trim().split("\n").slice(-3).join(" | ");
    throw new Error(
      tail
        ? `Briefing worker exited (${exitCode}): ${tail}`
        : `Briefing worker exited (${exitCode}) without returning a result.`
    );
  })();

  return { promise, cancel };
}
