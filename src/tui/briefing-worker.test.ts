import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveBriefingWorkerScript, startIsolatedBriefing } from "./briefing-worker.ts";

const tempDirs: string[] = [];

async function makeMockWorker(code: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "mb-worker-test-"));
  tempDirs.push(dir);
  const file = join(dir, "worker.ts");
  await writeFile(file, code);
  return file;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const baseReq = {
  projects: [],
  sessions: [],
  timeWindow: "24h" as const,
};

describe("briefing-worker subprocess isolation", () => {
  test("resolves the worker entry for source and bundled CLIs", () => {
    expect(resolveBriefingWorkerScript("/tmp/custom-worker.ts")).toBe("/tmp/custom-worker.ts");
    expect(resolveBriefingWorkerScript(undefined, "file:///pkg/src/tui/briefing-worker.ts")).toBe(
      "/pkg/src/tui/index.tsx"
    );
    expect(resolveBriefingWorkerScript(undefined, "file:///pkg/src/tui/briefing-worker.js")).toBe(
      "/pkg/src/tui/index.tsx"
    );
    expect(resolveBriefingWorkerScript(undefined, "file:///pkg/bin/am-prayer.js")).toBe(
      "/pkg/bin/am-prayer.js"
    );
  });

  test("streams progress, isolates stderr, and resolves final result", async () => {
    const script = await makeMockWorker(`
      const raw = await new Response(Bun.stdin.stream()).text();
      const req = JSON.parse(raw);
      console.error("noisy cli stderr that must not hit TUI");
      console.log("non-json noise");
      console.log("{broken json");
      console.log(JSON.stringify({ type: "progress", progress: { step: "step-1", toolTrace: ["t1"] } }));
      console.log(JSON.stringify({
        type: "result",
        result: {
          scope: "all",
          targetLabel: req.timeWindow,
          provider: "codex",
          auth: "subscription",
          markdown: "SUMMARY: ok",
          toolTrace: ["t1"],
          generatedAt: 1,
        },
      }));
    `);

    const steps: string[] = [];
    const handle = startIsolatedBriefing(baseReq, (p) => steps.push(p.step), script);
    const result = await handle.promise;
    expect(steps).toEqual(["step-1"]);
    expect(result.markdown).toBe("SUMMARY: ok");
  });

  test("surfaces worker error messages and non-zero exits cleanly", async () => {
    const errScript = await makeMockWorker(`
      await new Response(Bun.stdin.stream()).text();
      console.log(JSON.stringify({ type: "error", message: "boom" }));
      process.exit(1);
    `);
    await expect(startIsolatedBriefing(baseReq, undefined, errScript).promise).rejects.toThrow("boom");

    const crashScript = await makeMockWorker(`
      await new Response(Bun.stdin.stream()).text();
      console.error("fatal stderr detail");
      process.exit(2);
    `);
    await expect(startIsolatedBriefing(baseReq, undefined, crashScript).promise).rejects.toThrow(
      "fatal stderr detail"
    );

    const silentCrash = await makeMockWorker(`
      await new Response(Bun.stdin.stream()).text();
      process.exit(3);
    `);
    await expect(startIsolatedBriefing(baseReq, undefined, silentCrash).promise).rejects.toThrow(
      "without returning a result"
    );
  });

  test("cancels in-flight worker cleanly", async () => {
    const hangScript = await makeMockWorker(`
      await new Response(Bun.stdin.stream()).text();
      await new Promise((r) => setTimeout(r, 10_000));
    `);
    const handle = startIsolatedBriefing(baseReq, undefined, hangScript);
    handle.cancel();
    handle.cancel(); // idempotent
    await expect(handle.promise).rejects.toThrow("Briefing cancelled");
  });
});
