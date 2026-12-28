import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export function bumpPatch(version: string): string {
  const match = version.trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) {
    throw new Error(`Cannot bump non-semver version: ${version}`);
  }
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}

export function nextPublishVersion(current: string, published: readonly string[]): string {
  const taken = new Set(published);
  let next = current;
  while (taken.has(next)) {
    next = bumpPatch(next);
  }
  return next;
}

export async function publishedVersions(
  name: string,
  fetchImpl: (input: string) => Promise<Response> = fetch
): Promise<string[]> {
  const response = await fetchImpl(`https://registry.npmjs.org/${name}`);
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new Error(`Could not read published versions for ${name}: ${response.status}`);
  }
  const body = (await response.json()) as { versions?: Record<string, unknown> };
  return Object.keys(body.versions ?? {});
}

export async function processField(pid: number, field: "command=" | "ppid="): Promise<string> {
  const proc = Bun.spawn(["ps", "-o", field, "-p", String(pid)], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, exitCode] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  if (exitCode !== 0) return "";
  return stdout.trim();
}

export async function ancestorCommands(startPid: number = process.ppid): Promise<string> {
  const commands: string[] = [];
  let pid = startPid;
  for (let depth = 0; depth < 8 && pid > 1; depth++) {
    const command = await processField(pid, "command=");
    if (!command) break;
    commands.push(command);
    const parent = Number(await processField(pid, "ppid="));
    if (!Number.isFinite(parent) || parent === pid) break;
    pid = parent;
  }
  return commands.join("\n");
}

export function isDryRunPublish(
  env: Record<string, string | undefined> = process.env,
  command = ""
): boolean {
  const flag = (env.npm_config_dry_run ?? env.npm_config_dryrun ?? "").trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  return /(?:^|\s)--dry-run(?:\s|$)/.test(command);
}

export async function bumpPackageVersion(options?: {
  packagePath?: string;
  fetchImpl?: (input: string) => Promise<Response>;
  dryRun?: boolean;
}): Promise<{ previous: string; next: string; bumped: boolean }> {
  const packagePath = options?.packagePath ?? join(import.meta.dir, "..", "package.json");
  const pkg = JSON.parse(await readFile(packagePath, "utf8")) as { name: string; version: string };
  const previous = pkg.version;

  if (options?.dryRun ?? isDryRunPublish(process.env, await ancestorCommands())) {
    return { previous, next: previous, bumped: false };
  }

  const next = nextPublishVersion(previous, await publishedVersions(pkg.name, options?.fetchImpl));
  if (next === previous) {
    return { previous, next, bumped: false };
  }

  pkg.version = next;
  await writeFile(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
  return { previous, next, bumped: true };
}

export function bumpMessage(result: { previous: string; next: string; bumped: boolean }): string {
  return result.bumped
    ? `Bumped ${result.previous} → ${result.next}`
    : `Keeping version ${result.next}`;
}
