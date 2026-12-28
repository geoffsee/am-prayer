import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ScriptedChatModel,
  SubscriptionChatModel,
  createChatModel,
  toolCall,
  toolCallResponse,
} from "@di-framework/ai";
import {
  buildBriefingTools,
  buildQuickTimelineFallback,
  createModelForConfig,
  formatRouteLabel,
  resolveModelConfig,
  runDiBriefing,
} from "./briefing-agent.ts";
import { groupByProject } from "./loader.ts";
import type { SessionRecord } from "./types.ts";

const tempDirs: string[] = [];

async function makeTempGitRepo(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "mb-git-test-"));
  tempDirs.push(dir);
  const init = Bun.spawn(["git", "init", "-q", dir], { stdout: "ignore", stderr: "ignore" });
  await init.exited;
  await writeFile(join(dir, "README.md"), "# temp repo\n");
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function makeFixtureSessions(repoPath: string): SessionRecord[] {
  const now = Date.now();
  return [
    {
      id: "droid:s1",
      agent: "droid",
      projectPath: repoPath,
      projectName: "demo-repo",
      gitBranch: "main",
      title: "Investigate voice backend",
      startedAt: now - 3_600_000,
      updatedAt: now - 600_000,
      userTurns: 3,
      assistantTurns: 3,
      status: "in_progress",
      firstPrompt: "Investigate voice backend",
      lastPrompt: "Make it self-contained",
      lastAssistantMessage: "Reusing local backend with uncommitted edits.",
      nextStepHint: "Review dirty files and commit.",
      sourcePath: join(repoPath, "s1.jsonl"),
      filePath: join(repoPath, "s1.jsonl"),
    },
    {
      id: "codex:s2",
      agent: "codex",
      projectPath: "/tmp/other-proj",
      projectName: "other-proj",
      title: "rollout-2026-11-30.jsonl",
      startedAt: now - 7_200_000,
      updatedAt: now - 1_800_000,
      userTurns: 1,
      assistantTurns: 1,
      status: "completed",
      firstPrompt: "Verify release",
      lastPrompt: "Verify release",
      lastAssistantMessage: "Verified release workflow end to end.",
      sourcePath: "/tmp/other-proj/rollout.jsonl",
      filePath: "/tmp/other-proj/rollout.jsonl",
    },
  ];
}

describe("@di-framework/ai briefing agent", () => {
  test("defaults to codex subscription access when unset and respects overrides", () => {
    const prevProvider = process.env.PROVIDER;
    const prevAuth = process.env.AUTH;
    const prevModel = process.env.MODEL;
    delete process.env.PROVIDER;
    delete process.env.AUTH;
    delete process.env.MODEL;
    try {
      expect(resolveModelConfig()).toEqual({
        provider: "codex",
        auth: "subscription",
        model: undefined,
      });
    } finally {
      if (prevProvider !== undefined) process.env.PROVIDER = prevProvider;
      if (prevAuth !== undefined) process.env.AUTH = prevAuth;
      if (prevModel !== undefined) process.env.MODEL = prevModel;
    }

    expect(resolveModelConfig({ provider: "claude" })).toEqual({
      provider: "claude",
      auth: "subscription",
      model: undefined,
    });
    expect(resolveModelConfig({ provider: "openai", auth: "subscription" })).toEqual({
      provider: "openai",
      auth: "subscription",
      model: undefined,
    });
    expect(resolveModelConfig({ provider: "openai", auth: "api", model: "gpt-4o-mini" })).toEqual({
      provider: "openai",
      auth: "api",
      model: "gpt-4o-mini",
    });

    const subModel = createChatModel({ provider: "codex", auth: "subscription", env: {} });
    expect(subModel).toBeInstanceOf(SubscriptionChatModel);
  });

  test("executes SkillsAgent tool loop across session logs and live git status", async () => {
    const repoPath = await makeTempGitRepo();
    const sessions = makeFixtureSessions(repoPath);
    const projects = groupByProject(sessions);

    const scripted = new ScriptedChatModel([
      { respond: toolCallResponse([toolCall("c1", "list_recent_projects", { limit: 5 })]) },
      {
        respond: toolCallResponse([
          toolCall("c2", "get_project_sessions", { projectQuery: "demo-repo" }),
          toolCall("c3", "inspect_workspace_git", { projectPath: repoPath }),
        ]),
      },
      {
        respond: [
          "SUMMARY: You worked across multiple repositories overnight.",
          "PROJECT STATES:",
          "- [DIRTY/WIP] demo-repo (droid): Active changes on current branch.",
          "RECOMMENDED NEXT STEPS:",
          `1. cd ${repoPath} && git status`,
        ].join("\n"),
      },
    ]);

    const seenProgress: string[] = [];
    const result = await runDiBriefing({
      projects,
      sessions,
      timeWindow: "24h",
      provider: "claude",
      auth: "subscription",
      chatModelOverride: scripted,
      onProgress: (p) => seenProgress.push(p.step),
    });

    expect(result.scope).toBe("all");
    expect(result.provider).toBe("claude");
    expect(result.auth).toBe("subscription");
    expect(result.toolTrace.some((t) => t.startsWith("list_recent_projects"))).toBe(true);
    expect(result.toolTrace.some((t) => t.startsWith("get_project_sessions"))).toBe(true);
    expect(result.toolTrace.some((t) => t.startsWith("inspect_workspace_git"))).toBe(true);
    expect(result.markdown).toContain("RECOMMENDED NEXT STEPS:");
    expect(seenProgress.length).toBeGreaterThanOrEqual(4);
  });

  test("generates startup modal timeline both instantly and via AI timeline mode", async () => {
    const repoPath = await makeTempGitRepo();
    const sessions = makeFixtureSessions(repoPath);
    const projects = groupByProject(sessions);

    const instant = buildQuickTimelineFallback(projects, sessions);
    expect(instant).toContain("TIMELINE:");
    expect(instant).toContain("WHAT'S NEXT:");

    const scripted = new ScriptedChatModel([
      { respond: toolCallResponse([toolCall("t1", "list_recent_projects", { limit: 5 })]) },
      {
        respond: [
          "TIMELINE:",
          "- 17:42 · demo-repo: Investigated voice backend; uncommitted changes remain.",
          "",
          "WHAT'S NEXT:",
          "1. Review and commit dirty files in demo-repo.",
        ].join("\n"),
      },
    ]);

    const result = await runDiBriefing({
      projects,
      sessions,
      timeWindow: "24h",
      mode: "timeline",
      chatModelOverride: scripted,
    });

    expect(result.scope).toBe("timeline");
    expect(result.markdown).toContain("TIMELINE:");
    expect(result.markdown).toContain("WHAT'S NEXT:");
  });

  test("covers route labels, createModelForConfig (sub + api), tool edge cases, and project deep-dive", async () => {
    expect(formatRouteLabel({ provider: "codex", auth: "subscription", model: "gpt-5" })).toBe(
      "codex:subscription/gpt-5"
    );

    const seenBridge: string[] = [];
    const sub = createModelForConfig(
      { provider: "codex", auth: "subscription", model: "gpt-5" },
      (e) => seenBridge.push(e),
      {}
    ) as SubscriptionChatModel;
    expect(sub).toBeInstanceOf(SubscriptionChatModel);
    sub.config.onEvent?.({ type: "tool_use", id: "1", name: "list_recent_projects", input: { limit: 5 } });
    sub.config.onEvent?.({ type: "tool_use", id: "2", name: "ping", input: {} });
    expect(seenBridge).toEqual(["list_recent_projects(5)", "ping()"]);

    const apiModel = createModelForConfig(
      { provider: "openai", auth: "api", model: "gpt-4o-mini" },
      undefined,
      { OPENAI_API_KEY: "test-key" }
    );
    expect(apiModel).toBeDefined();

    const emptyFallback = buildQuickTimelineFallback([], []);
    expect(emptyFallback).toContain("No recent agent sessions found");

    const repoPath = await makeTempGitRepo();
    const sessions = makeFixtureSessions(repoPath);
    const projects = groupByProject(sessions);
    const [, getSessionsTool, gitTool] = buildBriefingTools(projects, sessions, "24h");

    const notFound = JSON.parse(await getSessionsTool!.call(JSON.stringify({ projectQuery: "does-not-exist-xyz" })));
    expect(notFound.found).toBe(false);

    const bySubstr = JSON.parse(await getSessionsTool!.call(JSON.stringify({ projectQuery: "demo-" })));
    expect(bySubstr.found).toBe(true);

    const unknownGit = JSON.parse(await gitTool!.call(JSON.stringify({ projectPath: "(unknown workspace)" })));
    expect(unknownGit.exists).toBe(false);

    const missingGit = JSON.parse(await gitTool!.call(JSON.stringify({ projectPath: "/nonexistent/path/xyz" })));
    expect(missingGit.exists).toBe(false);

    const nonGit = JSON.parse(await gitTool!.call(JSON.stringify({ projectPath: "/tmp" })));
    expect(nonGit.isGitRepo).toBe(false);

    const target = projects[0]!;
    const scripted = new ScriptedChatModel([{ respond: "Deep dive complete." }]);
    const deepDive = await runDiBriefing({
      projects,
      sessions,
      timeWindow: "24h",
      selectedProject: target,
      chatModelOverride: scripted,
    });
    expect(deepDive.scope).toBe("project");
    expect(deepDive.targetLabel).toBe(target.projectName);

    expect(resolveModelConfig({ provider: "unknown-provider" as any }).provider).toBe("codex");
    expect(resolveModelConfig({ provider: "openai" })).toEqual({
      provider: "openai",
      auth: "api",
      model: undefined,
    });

    const prevOpenAi = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    try {
      await expect(
        runDiBriefing({
          projects,
          sessions,
          timeWindow: "24h",
          provider: "openai",
          auth: "api",
        })
      ).rejects.toThrow("OPENAI_API_KEY");
    } finally {
      if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi;
    }
  });
});
