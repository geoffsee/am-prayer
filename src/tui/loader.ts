import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import agentConfigsData from "../../agent-configs.json";
import { cleanText, normalizeProjectName, parseSession, type ManifestEntry } from "./parsers.ts";
import type { AgentId, ProjectGroup, SessionRecord, TimeWindow } from "./types.ts";

export interface AgentConfigEntry {
  id: string;
  name: string;
  format: "jsonl" | "json" | "sqlite" | "markdown";
  envVars: string[];
  paths: {
    default?: string[];
    macos?: string[];
    linux?: string[];
  };
  implementedInLoader: boolean;
}

export function getAgentConfigs(): readonly AgentConfigEntry[] {
  return agentConfigsData.agents as readonly AgentConfigEntry[];
}

export interface Manifest {
  generatedAt: string;
  agents: Record<string, ManifestEntry[]>;
}

interface DiscoveredFile {
  path: string;
  mtimeMs: number;
  size: number;
}

export interface LoadSessionsOptions {
  /** Explicit dataset directory containing manifest.json (uses live agent-configs.json dirs when omitted). */
  datasetDir?: string;
  /** Max most-recent sessions per agent when scanning live system directories (default 20). */
  limitPerAgent?: number;
  /** Override home directory (useful for tests). */
  homeDir?: string;
  /** Override environment variables for agent root resolution (defaults to process.env). */
  env?: Readonly<Record<string, string | undefined>>;
}

async function statNonEmpty(path: string): Promise<DiscoveredFile | null> {
  try {
    const s = await stat(path);
    return s.size > 0 && s.isFile() ? { path, mtimeMs: s.mtimeMs, size: s.size } : null;
  } catch {
    return null;
  }
}

async function listDirs(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries.filter((e) => e.isDirectory()).map((e) => join(dir, e.name));
}

interface HermesSessionRow {
  id: string;
  title: string | null;
  cwd: string | null;
  git_branch: string | null;
  git_repo_root: string | null;
  started_at: number;
  ended_at: number | null;
  last_activity_at: number | null;
  last_activity_description: string | null;
}

interface HermesMessageRow {
  role: string;
  content: string | null;
}

function toEpochMs(secOrMs: number | null | undefined, fallback: number): number {
  if (typeof secOrMs !== "number" || !Number.isFinite(secOrMs) || secOrMs <= 0) return fallback;
  return secOrMs < 10_000_000_000 ? Math.round(secOrMs * 1000) : Math.round(secOrMs);
}

function loadHermesSessionsFromDb(dbPath: string, limitPerAgent: number): SessionRecord[] {
  if (!existsSync(dbPath)) return [];
  const db = new Database(`file:${dbPath}?immutable=1`, { readonly: true });
  try {
    const rows = db
      .query(
        `SELECT id, title, cwd, git_branch, git_repo_root, started_at, ended_at, last_activity_at, last_activity_description
         FROM sessions
         WHERE parent_session_id IS NULL
         ORDER BY COALESCE(last_activity_at, ended_at, started_at) DESC
         LIMIT ?`
      )
      .all(limitPerAgent) as HermesSessionRow[];

    const msgStmt = db.query(
      `SELECT role, content FROM messages WHERE session_id = ? AND role IN ('user', 'assistant') ORDER BY id ASC`
    );

    return rows.map((row) => {
      const msgs = msgStmt.all(row.id) as HermesMessageRow[];
      let userTurns = 0;
      let assistantTurns = 0;
      let firstPrompt = "";
      let lastPrompt = "";
      let lastAssistantMessage = "";

      for (const m of msgs) {
        const cleaned = cleanText(m.content ?? "", m.role === "user" ? 600 : 800);
        if (!cleaned) continue;
        if (m.role === "user") {
          userTurns++;
          if (!firstPrompt) firstPrompt = cleaned;
          lastPrompt = cleaned;
        } else {
          assistantTurns++;
          lastAssistantMessage = cleaned;
        }
      }

      const now = Date.now();
      const startedAt = toEpochMs(row.started_at, now);
      const updatedAt = toEpochMs(row.last_activity_at ?? row.ended_at ?? row.started_at, startedAt);
      const projectPath = row.git_repo_root || row.cwd || "(unknown workspace)";
      const title =
        row.title?.trim() ||
        (firstPrompt ? firstPrompt.split("\n")[0]!.slice(0, 80) : row.id);

      return {
        id: `hermes:${row.id}`,
        agent: "hermes" as const,
        projectPath,
        projectName: normalizeProjectName(projectPath),
        gitBranch: row.git_branch || undefined,
        title,
        startedAt,
        updatedAt,
        userTurns,
        assistantTurns,
        status: row.ended_at ? "completed" : "in_progress",
        firstPrompt: firstPrompt || "(no user prompt captured)",
        lastPrompt: lastPrompt || firstPrompt || "(no user prompt captured)",
        lastAssistantMessage: lastAssistantMessage || "(no assistant summary captured)",
        nextStepHint: row.last_activity_description?.trim() || undefined,
        sourcePath: dbPath,
        filePath: dbPath,
      };
    });
  } finally {
    db.close();
  }
}

function resolvePatternRoot(
  pattern: string,
  home: string,
  envVars: readonly string[],
  env: Readonly<Record<string, string | undefined>>
): string | null {
  if (!pattern.startsWith("~/")) return null;
  for (const key of envVars) {
    const val = env[key]?.trim();
    if (!val) continue;
    if (key === "XDG_DATA_HOME" && pattern.startsWith("~/.local/share/")) {
      return join(val, pattern.slice("~/.local/share/".length));
    }
    const rest = pattern.slice(2);
    const firstSlash = rest.indexOf("/");
    return firstSlash === -1 ? val : join(val, rest.slice(firstSlash + 1));
  }
  return join(home, pattern.slice(2));
}

function isWildcardDirSegment(seg: string): boolean {
  return (
    seg === "*" ||
    seg === "YYYY" ||
    seg === "MM" ||
    seg === "DD" ||
    (seg.startsWith("<") && seg.endsWith(">"))
  );
}

async function expandFilePattern(resolvedPattern: string): Promise<DiscoveredFile[]> {
  const parts = resolvedPattern.split("/").filter(Boolean);
  if (parts.length === 0) return [];
  const fileSeg = parts[parts.length - 1]!;
  const dirSegs = parts.slice(0, -1);

  let dirs = ["/"];
  for (const seg of dirSegs) {
    if (isWildcardDirSegment(seg)) {
      dirs = (await Promise.all(dirs.map(listDirs))).flat();
    } else {
      dirs = dirs.map((d) => join(d, seg)).filter((d) => existsSync(d));
    }
    if (dirs.length === 0) return [];
  }

  if (fileSeg === "<session-id>.jsonl") {
    const files = await Promise.all(dirs.map((d) => statNonEmpty(join(d, `${basename(d)}.jsonl`))));
    return files.filter((x): x is DiscoveredFile => x !== null);
  }
  if (!fileSeg.includes("*")) {
    const files = await Promise.all(dirs.map((d) => statNonEmpty(join(d, fileSeg))));
    return files.filter((x): x is DiscoveredFile => x !== null);
  }

  const [prefix = "", suffix = ""] = fileSeg.split("*");
  const results = await Promise.all(
    dirs.map(async (d) => {
      const entries = await readdir(d, { withFileTypes: true });
      const stats = await Promise.all(
        entries
          .filter((e) => e.isFile() && e.name.startsWith(prefix) && e.name.endsWith(suffix))
          .map((e) => statNonEmpty(join(d, e.name)))
      );
      return stats.filter((x): x is DiscoveredFile => x !== null);
    })
  );
  return results.flat();
}

function patternsForPlatform(cfg: AgentConfigEntry): string[] {
  const out: string[] = [...(cfg.paths.default ?? [])];
  if (process.platform === "darwin" && cfg.paths.macos) out.push(...cfg.paths.macos);
  else if (process.platform === "linux" && cfg.paths.linux) out.push(...cfg.paths.linux);
  return out;
}

async function discoverFromConfigs(
  home: string,
  limitPerAgent: number,
  env: Readonly<Record<string, string | undefined>>
): Promise<{ entries: Record<string, ManifestEntry[]>; sqliteSessions: SessionRecord[] }> {
  const configs = getAgentConfigs();
  const entries: Record<string, ManifestEntry[]> = {};
  const sqliteSessions: SessionRecord[] = [];

  await Promise.all(
    configs.map(async (cfg) => {
      const patterns = patternsForPlatform(cfg);
      if (cfg.id === "hermes") {
        const dbPattern = patterns[0];
        const dbPath = dbPattern ? resolvePatternRoot(dbPattern, home, cfg.envVars, env) : null;
        if (dbPath) sqliteSessions.push(...loadHermesSessionsFromDb(dbPath, limitPerAgent));
        return;
      }
      if (cfg.format !== "jsonl" && cfg.format !== "json") return;

      const discovered: DiscoveredFile[] = [];
      for (const pat of patterns) {
        const resolved = resolvePatternRoot(pat, home, cfg.envVars, env);
        if (!resolved) continue;
        if (resolved.endsWith(".vscdb") || resolved.endsWith(".db")) continue;
        discovered.push(...(await expandFilePattern(resolved)));
      }
      if (discovered.length === 0) return;

      const unique = Array.from(new Map(discovered.map((f) => [f.path, f])).values())
        .sort((a, b) => b.mtimeMs - a.mtimeMs)
        .slice(0, limitPerAgent);

      entries[cfg.id] = unique.map((f) => ({
        source: f.path,
        dest: f.path,
        size: f.size,
        modifiedAt: new Date(f.mtimeMs).toISOString(),
      }));
    })
  );

  return { entries, sqliteSessions };
}

export async function loadSessions(
  optionsOrDir?: string | LoadSessionsOptions
): Promise<SessionRecord[]> {
  const opts: LoadSessionsOptions =
    typeof optionsOrDir === "string" ? { datasetDir: optionsOrDir } : (optionsOrDir ?? {});

  let agentEntries: Record<string, ManifestEntry[]>;
  let extraSessions: SessionRecord[] = [];

  if (opts.datasetDir) {
    const datasetDir = opts.datasetDir;
    const manifestPath = join(datasetDir, "manifest.json");
    if (!existsSync(manifestPath)) {
      throw new Error(`No manifest.json found in dataset directory: ${datasetDir}`);
    }
    const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Manifest;
    agentEntries = Object.fromEntries(
      Object.entries(manifest.agents).map(([agent, entries]) => [
        agent,
        entries.map((entry) => ({
          ...entry,
          dest: entry.dest.startsWith("/") ? entry.dest : join(datasetDir, entry.dest),
        })),
      ])
    );
  } else {
    const home = opts.homeDir ?? homedir();
    const limit = Math.max(1, opts.limitPerAgent ?? 20);
    const env = opts.env ?? (opts.homeDir ? {} : process.env);
    const discovered = await discoverFromConfigs(home, limit, env);
    agentEntries = discovered.entries;
    extraSessions = discovered.sqliteSessions;
  }

  const jobs: Promise<SessionRecord | null>[] = [];
  for (const [agentKey, entries] of Object.entries(agentEntries)) {
    const agent = agentKey as AgentId;
    for (const entry of entries) {
      jobs.push(
        readFile(entry.dest, "utf8")
          .then((text) => parseSession(agent, entry, text))
          .catch(() => null)
      );
    }
  }

  const loaded = [
    ...(await Promise.all(jobs)).filter((s): s is SessionRecord => s !== null),
    ...extraSessions,
  ];
  return loaded.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadSessionsFromMemory(
  manifest: Manifest,
  files: Record<string, string>
): Promise<SessionRecord[]> {
  const jobs: Promise<SessionRecord | null>[] = [];
  for (const [agentKey, entries] of Object.entries(manifest.agents)) {
    const agent = agentKey as AgentId;
    for (const entry of entries) {
      const text = files[entry.dest];
      jobs.push(
        Promise.resolve(text === undefined ? null : parseSession(agent, entry, text))
      );
    }
  }

  return (await Promise.all(jobs))
    .filter((session): session is SessionRecord => session !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function filterByTimeWindow(
  sessions: SessionRecord[],
  window: TimeWindow,
  nowMs?: number
): SessionRecord[] {
  if (window === "all" || sessions.length === 0) return sessions;
  const reference = nowMs ?? Math.max(...sessions.map((s) => s.updatedAt));
  const hours = window === "12h" ? 12 : window === "24h" ? 24 : 48;
  const cutoff = reference - hours * 3_600_000;
  return sessions.filter((s) => s.updatedAt >= cutoff);
}

export function groupByProject(sessions: SessionRecord[]): ProjectGroup[] {
  const map = new Map<string, SessionRecord[]>();
  for (const s of sessions) {
    const key = s.projectPath;
    const list = map.get(key);
    if (list) list.push(s);
    else map.set(key, [s]);
  }

  const groups: ProjectGroup[] = [];
  for (const [projectPath, list] of map.entries()) {
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    const latest = list[0]!;
    const agents = Array.from(new Set(list.map((s) => s.agent)));
    groups.push({
      projectPath,
      projectName: latest.projectName,
      agents,
      sessions: list,
      latestAt: Math.max(...list.map((s) => s.updatedAt)),
      earliestAt: Math.min(...list.map((s) => s.startedAt)),
      totalUserTurns: list.reduce((acc, s) => acc + s.userTurns, 0),
      gitBranch: list.find((s) => s.gitBranch)?.gitBranch,
      latestSummary: latest.nextStepHint || latest.lastAssistantMessage || latest.lastPrompt,
    });
  }

  return groups.sort((a, b) => b.latestAt - a.latestAt);
}
