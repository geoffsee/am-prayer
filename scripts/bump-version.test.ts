import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ancestorCommands,
  bumpMessage,
  bumpPackageVersion,
  bumpPatch,
  isDryRunPublish,
  nextPublishVersion,
  processField,
  publishedVersions,
} from "./bump-version.ts";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop()!, { recursive: true, force: true });
  }
});

async function writePackage(version: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "am-prayer-bump-"));
  tempDirs.push(dir);
  const packagePath = join(dir, "package.json");
  await writeFile(
    packagePath,
    `${JSON.stringify({ name: "am-prayer", version }, null, 2)}\n`
  );
  return packagePath;
}

describe("automatic publish version bump", () => {
  test("bumps a plain semver patch", () => {
    expect(bumpPatch("0.1.0")).toBe("0.1.1");
    expect(() => bumpPatch("0.1.0-beta.1")).toThrow("non-semver");
  });

  test("keeps an unpublished version and skips versions already on the registry", () => {
    expect(nextPublishVersion("0.1.0", [])).toBe("0.1.0");
    expect(nextPublishVersion("0.1.0", ["0.1.0"])).toBe("0.1.1");
    expect(nextPublishVersion("0.1.0", ["0.1.0", "0.1.1"])).toBe("0.1.2");
  });

  test("reads published versions from the registry and treats 404 as unpublished", async () => {
    const unpublished = await publishedVersions("am-prayer", async () => new Response("missing", { status: 404 }));
    expect(unpublished).toEqual([]);

    const published = await publishedVersions(
      "am-prayer",
      async () => Response.json({ versions: { "0.1.0": {}, "0.1.1": {} } })
    );
    expect(published.sort()).toEqual(["0.1.0", "0.1.1"]);

    await expect(
      publishedVersions("am-prayer", async () => new Response("nope", { status: 503 }))
    ).rejects.toThrow("503");
  });

  test("detects dry-run publishes from env or the parent command", async () => {
    expect(isDryRunPublish({}, "bun publish --dry-run")).toBe(true);
    expect(isDryRunPublish({ npm_config_dry_run: "true" }, "bun publish")).toBe(true);
    expect(isDryRunPublish({ npm_config_dryrun: "1" }, "bun publish")).toBe(true);
    expect(isDryRunPublish({}, "bun publish")).toBe(false);
    expect(typeof isDryRunPublish()).toBe("boolean");
    expect((await processField(process.pid, "command=")).length).toBeGreaterThan(0);
    expect(await processField(999_999_999, "command=")).toBe("");
    expect((await ancestorCommands(process.ppid)).length).toBeGreaterThan(0);
    expect(await ancestorCommands()).toBe(await ancestorCommands(process.ppid));
    expect(await ancestorCommands(999_999_999)).toBe("");
    expect(bumpMessage({ previous: "0.1.0", next: "0.1.1", bumped: true })).toBe(
      "Bumped 0.1.0 → 0.1.1"
    );
    expect(bumpMessage({ previous: "0.1.0", next: "0.1.0", bumped: false })).toBe(
      "Keeping version 0.1.0"
    );
  });

  test("runs as the prepublishOnly entrypoint", async () => {
    const dir = await mkdtemp(join(tmpdir(), "am-prayer-bump-cli-"));
    tempDirs.push(dir);
    await writeFile(
      join(dir, "package.json"),
      `${JSON.stringify({ name: "am-prayer-unpublished-bump-fixture", version: "0.1.0" }, null, 2)}\n`
    );
    const scriptDir = join(dir, "scripts");
    await Bun.$`mkdir -p ${scriptDir}`;
    await writeFile(join(scriptDir, "bump-version.ts"), await readFile(join(import.meta.dir, "bump-version.ts"), "utf8"));
    await writeFile(
      join(scriptDir, "bump-version-cli.ts"),
      await readFile(join(import.meta.dir, "bump-version-cli.ts"), "utf8")
    );

    const proc = Bun.spawn(["bun", "scripts/bump-version-cli.ts"], {
      cwd: dir,
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    expect(exitCode).toBe(0);
    expect(stderr).toBe("");
    expect(stdout).toContain("Keeping version 0.1.0");
  });

  test("writes the next unused version unless the publish is a dry run", async () => {
    const packagePath = await writePackage("0.1.0");
    const kept = await bumpPackageVersion({
      packagePath,
      fetchImpl: async () => new Response("missing", { status: 404 }),
    });
    expect(kept).toEqual({ previous: "0.1.0", next: "0.1.0", bumped: false });

    const bumped = await bumpPackageVersion({
      packagePath,
      dryRun: false,
      fetchImpl: async () => Response.json({ versions: { "0.1.0": {} } }),
    });
    expect(bumped).toEqual({ previous: "0.1.0", next: "0.1.1", bumped: true });
    expect(JSON.parse(await readFile(packagePath, "utf8")).version).toBe("0.1.1");

    const dry = await bumpPackageVersion({
      packagePath,
      dryRun: true,
      fetchImpl: async () => Response.json({ versions: { "0.1.1": {} } }),
    });
    expect(dry).toEqual({ previous: "0.1.1", next: "0.1.1", bumped: false });
  });
});
