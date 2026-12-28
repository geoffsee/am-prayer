import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadDemoSessions } from "./demo-dataset.ts";
import { filterByTimeWindow, groupByProject, loadSessions, loadSessionsFromMemory } from "./loader.ts";
import { cleanText, parseSession } from "./parsers.ts";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "mb-loader-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe("loader live discovery and edge cases", () => {
  test("throws when datasetDir has no manifest.json", async () => {
    const emptyDir = await makeTempDir();
    await expect(loadSessions({ datasetDir: emptyDir })).rejects.toThrow(
      "No manifest.json found"
    );

    // Manifest pointing at an unreadable/missing file skips it gracefully
    await writeFile(
      join(emptyDir, "manifest.json"),
      JSON.stringify({
        generatedAt: new Date().toISOString(),
        agents: {
          codex: [{ source: "/missing.jsonl", dest: "/nonexistent/missing.jsonl", size: 1, modifiedAt: new Date().toISOString() }],
        },
      })
    );
    expect(await loadSessions({ datasetDir: emptyDir })).toEqual([]);
  });

  test("resolves relative dataset dest paths against datasetDir", async () => {
    const datasetDir = await makeTempDir();
    await mkdir(join(datasetDir, "codex"), { recursive: true });
    await writeFile(
      join(datasetDir, "codex", "rollout.jsonl"),
      [
        JSON.stringify({
          type: "session_meta",
          timestamp: "2026-12-26T22:02:00.000Z",
          payload: { cwd: "/Users/demo/harbor" },
        }),
        JSON.stringify({
          type: "event_msg",
          timestamp: "2026-12-26T22:19:44.000Z",
          payload: { type: "user_message", message: "Keep the original idempotency key." },
        }),
      ].join("\n")
    );
    await writeFile(
      join(datasetDir, "manifest.json"),
      JSON.stringify({
        generatedAt: new Date().toISOString(),
        agents: {
          codex: [
            {
              source: "/Users/demo/.codex/sessions/rollout.jsonl",
              dest: "codex/rollout.jsonl",
              size: 1,
              modifiedAt: "2026-12-26T22:19:44.000Z",
            },
          ],
        },
      })
    );

    const sessions = await loadSessions({ datasetDir });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.projectName).toBe("harbor");
    expect(sessions[0]?.firstPrompt).toContain("idempotency key");
  });

  test("loads sessions from an in-memory dataset and skips missing files", async () => {
    const sessions = await loadSessionsFromMemory(
      {
        generatedAt: "2026-12-27T08:00:00.000Z",
        agents: {
          codex: [
            {
              source: "/Users/demo/.codex/sessions/rollout.jsonl",
              dest: "codex/rollout.jsonl",
              size: 1,
              modifiedAt: "2026-12-26T22:19:44.000Z",
            },
            {
              source: "/missing.jsonl",
              dest: "codex/missing.jsonl",
              size: 1,
              modifiedAt: "2026-12-26T22:19:44.000Z",
            },
          ],
        },
      },
      {
        "codex/rollout.jsonl": [
          JSON.stringify({
            type: "session_meta",
            timestamp: "2026-12-26T22:02:00.000Z",
            payload: { cwd: "/Users/demo/harbor" },
          }),
          JSON.stringify({
            type: "event_msg",
            timestamp: "2026-12-26T22:19:44.000Z",
            payload: { type: "user_message", message: "Keep the original idempotency key." },
          }),
        ].join("\n"),
      }
    );
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.firstPrompt).toContain("idempotency key");
  });

  test("loads the embedded synthetic demo dataset", async () => {
    const sessions = await loadDemoSessions();
    expect(sessions.length).toBeGreaterThanOrEqual(4);
    expect(sessions.some((session) => session.projectName === "harbor")).toBe(true);
  });

  test("scans all 7 live agent directories under homeDir and handles edge cases", async () => {
    const home = await makeTempDir();

    // 1. junie (2 sessions to exercise mtime sorting)
    const junieDir = join(home, ".junie/sessions/session-1");
    await mkdir(junieDir, { recursive: true });
    await writeFile(
      join(junieDir, "events.jsonl"),
      [
        "not valid json",
        JSON.stringify({
          kind: "UserPromptEvent",
          presentablePrompt: "Fix build in /Users/dev/proj-a",
          timestampMs: 1_700_000_000_000,
        }),
        JSON.stringify({
          kind: "SessionA2uxEvent",
          timestampMs: 1_700_000_005_000,
          event: {
            state: "COMPLETED",
            agentEvent: {
              kind: "NextPromptSuggestionEvent",
              suggestion: [{ text: "commit changes" }],
            },
          },
        }),
      ].join("\n")
    );
    const junieDir2 = join(home, ".junie/sessions/session-2");
    await mkdir(junieDir2, { recursive: true });
    await writeFile(
      join(junieDir2, "events.jsonl"),
      JSON.stringify({
        kind: "UserPromptEvent",
        presentablePrompt: "Second junie session",
        timestampMs: 1_700_000_010_000,
      })
    );

    // 2. codex (with user_message + task_complete)
    const codexDir = join(home, ".codex/sessions/2026/11/30");
    await mkdir(codexDir, { recursive: true });
    await writeFile(
      join(codexDir, "rollout-1.jsonl"),
      [
        JSON.stringify({
          timestamp: "2026-11-30T10:00:00Z",
          type: "session_meta",
          payload: { cwd: "/Users/dev/proj-a" },
        }),
        JSON.stringify({
          timestamp: "2026-11-30T10:01:00Z",
          type: "event_msg",
          payload: { type: "user_message", message: "Run tests" },
        }),
        JSON.stringify({
          timestamp: "2026-11-30T10:02:00Z",
          type: "event_msg",
          payload: { type: "task_complete", last_agent_message: "All green." },
        }),
      ].join("\n")
    );

    // 3. claude (non-dash slug fallback)
    const claudeDir = join(home, ".claude/projects/plain-slug");
    await mkdir(claudeDir, { recursive: true });
    await writeFile(
      join(claudeDir, "c1.jsonl"),
      [
        JSON.stringify({
          type: "user",
          timestamp: "2026-11-30T11:00:00Z",
          message: { content: "Check status" },
        }),
        JSON.stringify({
          type: "assistant",
          timestamp: "2026-11-30T11:01:00Z",
          message: { content: [{ type: "text", text: "Looks good." }] },
        }),
      ].join("\n")
    );

    // 4. agy
    const agyDir = join(home, ".gemini/antigravity-cli/brain/conv-1/.system_generated/logs");
    await mkdir(agyDir, { recursive: true });
    await writeFile(
      join(agyDir, "transcript.jsonl"),
      [
        JSON.stringify({
          type: "USER_INPUT",
          created_at: "2026-11-30T12:00:00Z",
          content: "<USER_REQUEST>Inspect /Users/dev/proj-b</USER_REQUEST>",
        }),
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          created_at: "2026-11-30T12:01:00Z",
          content: "Done inspecting.",
        }),
      ].join("\n")
    );

    // 5. grok (malformed URI-encoded dir name to cover decodeURIComponent catch)
    const grokDir = join(home, ".grok/sessions/%E0%A4%A/sess-1");
    await mkdir(grokDir, { recursive: true });
    await writeFile(
      join(grokDir, "chat_history.jsonl"),
      [
        JSON.stringify({
          type: "user",
          content: [{ type: "text", text: "<user_query>Summarize diff</user_query>" }],
        }),
        JSON.stringify({ type: "assistant", content: "Diff summarized." }),
      ].join("\n")
    );

    // 6. cursor
    const cursorDir = join(home, ".cursor/projects/Users-dev-proj-c/agent-transcripts/cur-1");
    await mkdir(cursorDir, { recursive: true });
    await writeFile(
      join(cursorDir, "cur-1.jsonl"),
      [
        JSON.stringify({
          role: "user",
          message: { content: [{ type: "text", text: "<user_query>Ship it</user_query>" }] },
        }),
        JSON.stringify({
          role: "assistant",
          message: { content: [{ type: "text", text: "Shipped." }] },
        }),
        JSON.stringify({ type: "turn_ended", status: "success" }),
      ].join("\n")
    );

    // 7. droid
    const droidDir = join(home, ".factory/sessions/ws-1");
    await mkdir(droidDir, { recursive: true });
    await writeFile(
      join(droidDir, "d1.jsonl"),
      [
        JSON.stringify({ type: "session_start", cwd: "/Users/dev/proj-d", title: "Droid task" }),
        JSON.stringify({
          type: "message",
          timestamp: "2026-11-30T13:00:00Z",
          message: { role: "user", content: [{ type: "text", text: "Hello droid" }] },
        }),
        JSON.stringify({
          type: "message",
          timestamp: "2026-11-30T13:01:00Z",
          message: { role: "assistant", content: [{ type: "text", text: "Hi there" }] },
        }),
      ].join("\n")
    );

    // 8. hermes (SQLite state.db with completed + in-progress sessions + subagent filtered out)
    const hermesDir = join(home, ".hermes");
    await mkdir(hermesDir, { recursive: true });
    const hdb = new Database(join(hermesDir, "state.db"));
    hdb.exec(`
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        parent_session_id TEXT,
        title TEXT,
        cwd TEXT,
        git_branch TEXT,
        git_repo_root TEXT,
        started_at REAL NOT NULL,
        ended_at REAL,
        last_activity_at REAL,
        last_activity_description TEXT
      );
      CREATE TABLE messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT
      );
    `);
    hdb.exec(`
      INSERT INTO sessions VALUES
        ('h1', NULL, 'Podman viewer rebuild', '/Users/dev/spec-ai', 'neuro', '/Users/dev/spec-ai', 1796023000, 1796023100, 1796023100, 'Rebuild viewer container'),
        ('h2', NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL),
        ('h-sub', 'h1', 'Subagent', '/Users/dev/spec-ai', NULL, NULL, 1796023050, 1796023060, 1796023060, NULL);
      INSERT INTO messages (session_id, role, content) VALUES
        ('h1', 'user', 'i use podman'),
        ('h1', 'assistant', 'Rebuild with podman compose up.'),
        ('h1', 'user', ''),
        ('h2', 'assistant', '');
    `);
    hdb.close();

    const sessions = await loadSessions({ homeDir: home, limitPerAgent: 5 });
    expect(sessions.length).toBe(10);
    expect(sessions.filter((s) => s.agent === "hermes").length).toBe(2);

    const groups = groupByProject(sessions);
    expect(groups.length).toBeGreaterThanOrEqual(5);

    expect(filterByTimeWindow(sessions, "all").length).toBe(10);
    expect(filterByTimeWindow(sessions, "12h").length).toBeGreaterThan(0);
    expect(filterByTimeWindow(sessions, "48h").length).toBeGreaterThan(0);
    expect(filterByTimeWindow([], "24h")).toEqual([]);

    // Empty home dir + unreadable/missing paths cover catch branches in scanners
    const emptyHome = await makeTempDir();
    await mkdir(join(emptyHome, ".junie/sessions/empty-sess"), { recursive: true });
    await mkdir(join(emptyHome, ".claude/projects/not-a-dir"), { recursive: true });
    const emptySessions = await loadSessions({ homeDir: emptyHome, limitPerAgent: 5 });
    expect(emptySessions).toEqual([]);
  });

  test("supports additional agent-configs.json agents and env var root overrides", async () => {
    const home = await makeTempDir();
    const customClaude = await makeTempDir();
    const customXdg = await makeTempDir();

    // Additional config-driven agent (pi_agent) using generic JSONL parser
    const piDir = join(home, ".pi/agent/sessions/ws-1");
    await mkdir(piDir, { recursive: true });
    await writeFile(
      join(piDir, "s1.jsonl"),
      [
        JSON.stringify({ role: "user", cwd: "/Users/dev/pi-proj", timestamp: "2026-11-30T14:00:00Z", content: "Check pi" }),
        JSON.stringify({ role: "assistant", timestamp: "2026-11-30T14:01:00Z", content: "Pi ready." }),
      ].join("\n")
    );

    // CLAUDE_CONFIG_DIR override
    const claudeProj = join(customClaude, "projects/custom-proj");
    await mkdir(claudeProj, { recursive: true });
    await writeFile(
      join(claudeProj, "env-sess.jsonl"),
      JSON.stringify({ type: "user", cwd: "/Users/dev/custom-proj", timestamp: "2026-11-30T15:00:00Z", message: { content: "Via env" } })
    );

    // XDG_DATA_HOME override (amp)
    const ampThreads = join(customXdg, "amp/threads");
    await mkdir(ampThreads, { recursive: true });
    await writeFile(
      join(ampThreads, "t1.json"),
      JSON.stringify({ role: "user", created_at: "2026-11-30T15:05:00Z", text: "Amp thread" })
    );

    const sessions = await loadSessions({
      homeDir: home,
      limitPerAgent: 5,
      env: { CLAUDE_CONFIG_DIR: customClaude, XDG_DATA_HOME: customXdg },
    });
    const agents = new Set(sessions.map((s) => s.agent));
    expect(agents.has("pi_agent")).toBe(true);
    expect(agents.has("claude")).toBe(true);
    expect(agents.has("amp")).toBe(true);
  });

  test("covers parser edge cases across claude, codex, agy, grok, and junie", () => {
    expect(cleanText("a".repeat(20), 10)).toBe("aaaaaaaaa…");
    const entry = (source: string) => ({
      source,
      dest: source,
      size: 100,
      modifiedAt: "2026-11-30T10:00:00Z",
    });

    const claude = parseSession(
      "claude",
      entry("/Users/dev/.claude/projects/-Users-dev-app/s1.jsonl"),
      [
        JSON.stringify({ type: "system", subtype: "away_summary", content: "Next: push PR" }),
        JSON.stringify({ type: "user", message: { content: ["hello"] } }),
        JSON.stringify({ type: "user", message: {} }),
      ].join("\n")
    );
    expect(claude.projectPath).toBe("/Users/dev/app");
    expect(claude.nextStepHint).toBe("Next: push PR");

    const codex = parseSession(
      "codex",
      entry("/Users/dev/.codex/sessions/2026/11/30/r.jsonl"),
      [
        JSON.stringify({ type: "response_item", payload: { role: "user", content: "Check diff" } }),
        JSON.stringify({ type: "response_item", payload: { role: "assistant", content: "Looks clean" } }),
      ].join("\n")
    );
    expect(codex.userTurns).toBe(1);
    expect(codex.assistantTurns).toBe(1);

    const agy = parseSession(
      "agy",
      entry("/Users/dev/.gemini/antigravity-cli/brain/id/.system_generated/logs/transcript.jsonl"),
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        tool_calls: [{ args: { Path: "/Users/dev/ws/a/b/c/d/file.ts" } }],
      })
    );
    expect(agy.projectPath).toBe("/Users/dev/ws/a/b");

    const grok = parseSession(
      "grok",
      entry("/tmp/other/chat_history.jsonl"),
      [
        JSON.stringify({ type: "user", synthetic_reason: "skills", content: "skip" }),
        JSON.stringify({ type: "user", content: "<user_info>Workspace Path: /Users/dev/grok-ws</user_info><user_query>Hi</user_query>" }),
      ].join("\n")
    );
    expect(grok.projectPath).toBe("/Users/dev/grok-ws");

    const junie = parseSession(
      "junie",
      entry("/Users/dev/.junie/sessions/s1/events.jsonl"),
      [
        JSON.stringify({ kind: "SessionA2uxEvent", event: { state: "IN_PROGRESS", agentEvent: { message: "Working" } } }),
        JSON.stringify({ kind: "SessionA2uxEvent", event: { state: "COMPLETED", agentEvent: { text: "Done" } } }),
      ].join("\n")
    );
    expect(junie.assistantTurns).toBe(2);
  });
});
