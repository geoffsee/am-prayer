import { describe, expect, test } from "bun:test";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..");
const bundle = join(root, "bin", "am-prayer.js");

describe("published CLI bundle", () => {
  test("builds a single executable file that serves help and the demo timeline", async () => {
    const build = Bun.spawn(["bun", "scripts/build-cli.ts"], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });
    const [buildOut, buildErr, buildCode] = await Promise.all([
      new Response(build.stdout).text(),
      new Response(build.stderr).text(),
      build.exited,
    ]);
    expect(buildCode).toBe(0);
    expect(buildOut).toContain("bin/am-prayer.js");
    expect(buildErr).toBe("");

    const bundled = Bun.file(bundle);
    expect(await bundled.exists()).toBe(true);
    const source = await bundled.text();
    expect(source.startsWith("#!/usr/bin/env bun")).toBe(true);
    expect(source).not.toContain("src/tui/index.tsx --brief-worker");
    expect(source).not.toContain("// src/tui/index.tsx");
    expect(source.length).toBeLessThan(80_000);

    const help = Bun.spawn(["bun", bundle, "--help"], { stdout: "pipe", stderr: "pipe" });
    const [helpOut, helpCode] = await Promise.all([new Response(help.stdout).text(), help.exited]);
    expect(helpCode).toBe(0);
    expect(helpOut).toContain("am-prayer — Local-first morning recovery");

    const timeline = Bun.spawn(["bun", bundle, "--timeline", "--demo"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const [timelineOut, timelineErr, timelineCode] = await Promise.all([
      new Response(timeline.stdout).text(),
      new Response(timeline.stderr).text(),
      timeline.exited,
    ]);
    expect(timelineCode).toBe(0);
    expect(timelineErr).toBe("");
    expect(timelineOut).toContain("TIMELINE:");
    expect(timelineOut).toContain("harbor");
  });
});
