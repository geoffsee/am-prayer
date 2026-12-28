import { existsSync } from "node:fs";
import {
  type ChatAgent,
  type ChatModel,
  type ChatModelAuth,
  type ChatModelProvider,
  type ToolCallback,
  createChatModel,
  functionToolCallback,
} from "@di-framework/ai";
import { SkillsAgent, agentSkill } from "@di-framework/ai-utils";
import type { ProjectGroup, SessionRecord, TimeWindow } from "./types.ts";

export const SUBSCRIPTION_PROVIDERS: readonly ChatModelProvider[] = [
  "codex",
  "claude",
  "agy",
  "grok",
  "junie",
];

export interface ResolvedModelConfig {
  provider: ChatModelProvider;
  auth: ChatModelAuth;
  model?: string;
}

export interface BriefingResult {
  scope: "all" | "project" | "timeline";
  targetLabel: string;
  provider: ChatModelProvider;
  auth: ChatModelAuth;
  model?: string;
  markdown: string;
  toolTrace: string[];
  generatedAt: number;
}

export interface BriefingProgress {
  step: string;
  toolTrace: string[];
}

const VALID_PROVIDERS = new Set<string>([
  "openai",
  "anthropic",
  "xai",
  "agy",
  "junie",
  "hermes",
  "codex",
  "claude",
  "grok",
]);

const SUBSCRIPTION_DEFAULT_PROVIDERS = new Set<string>([
  "codex",
  "claude",
  "grok",
  "agy",
  "junie",
  "hermes",
]);

/**
 * Resolve effective provider + auth route following @di-framework/ai rules:
 * - Explicit overrides win over PROVIDER / AUTH / MODEL env vars.
 * - Defaults to `codex` subscription access when PROVIDER is unset so users
 *   can reuse their existing CLI subscription instead of paying per-token API fees.
 */
export function resolveModelConfig(overrides?: {
  provider?: ChatModelProvider;
  auth?: ChatModelAuth;
  model?: string;
}): ResolvedModelConfig {
  const rawProvider = (overrides?.provider ?? process.env.PROVIDER ?? "codex").trim().toLowerCase();
  const provider = (
    VALID_PROVIDERS.has(rawProvider) ? rawProvider : "codex"
  ) as ChatModelProvider;

  const rawAuth = (overrides?.auth ?? process.env.AUTH ?? "").trim().toLowerCase();
  const auth: ChatModelAuth =
    rawAuth === "api" || rawAuth === "subscription"
      ? rawAuth
      : SUBSCRIPTION_DEFAULT_PROVIDERS.has(provider)
        ? "subscription"
        : "api";

  const model = (overrides?.model ?? process.env.MODEL ?? "").trim() || undefined;
  return { provider, auth, model };
}

export function formatRouteLabel(cfg: ResolvedModelConfig): string {
  const suffix = cfg.model ? `/${cfg.model}` : "";
  return `${cfg.provider}:${cfg.auth}${suffix}`;
}

export function createModelForConfig(
  resolved: ResolvedModelConfig,
  onBridgeToolUse?: (entry: string) => void,
  env?: Readonly<Record<string, string | undefined>>
): ChatModel {
  if (resolved.auth === "subscription") {
    return createChatModel({
      provider: resolved.provider,
      auth: "subscription",
      ...(resolved.model ? { model: resolved.model } : {}),
      ...(env ? { env } : {}),
      subscription: {
        timeoutMs: 180_000,
        maxCalls: 32,
        onEvent: (ev) => {
          if (ev.type === "tool_use") {
            const preview = Object.values(ev.input ?? {})
              .map((v) => String(v))
              .join(", ")
              .slice(0, 36);
            const entry = preview ? `${ev.name}(${preview})` : `${ev.name}()`;
            onBridgeToolUse?.(entry);
          }
        },
      },
    });
  }
  return createChatModel({
    provider: resolved.provider,
    auth: "api",
    ...(resolved.model ? { model: resolved.model } : {}),
    ...(env ? { env } : {}),
  });
}

async function runGitCommand(cwd: string, args: string[]): Promise<string | null> {
  if (!cwd || cwd === "(unknown workspace)" || !existsSync(cwd)) return null;
  const proc = Bun.spawn(["git", "-C", cwd, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    proc.exited,
  ]);
  if (exitCode !== 0) return null;
  return stdout.trim();
}

const MORNING_RECOVERY_SKILL = agentSkill({
  name: "morning-recovery",
  description:
    "Reconstruct multi-agent overnight sessions and live git status into a prioritized morning recovery plan with concrete next steps.",
  content: [
    "# Morning Recovery Procedure",
    "",
    "1. Call `list_recent_projects` to see every workspace touched across all agents in the active window.",
    "2. For the top 4-6 most recent or unfinished projects (or the single target project on a deep dive), call `get_project_sessions` and `inspect_workspace_git`.",
    "3. Cross-check what agents claimed against live `git status` (uncommitted edits, untracked files, unpushed branches).",
    "4. Only use jailed `Read` / `ListDirectory` / `Grep` tools if a specific file in the workspace needs confirmation.",
    "5. Produce a concise terminal-friendly report with exact headings: `SUMMARY:`, `PROJECT STATES:`, and `RECOMMENDED NEXT STEPS:`.",
  ].join("\n"),
});

export function buildBriefingTools(
  projects: ProjectGroup[],
  sessions: SessionRecord[],
  timeWindow: TimeWindow,
  onToolCall?: (label: string) => void
): ToolCallback[] {
  const listRecentProjects = functionToolCallback<{ limit?: number }>({
    name: "list_recent_projects",
    description:
      "List all projects touched in the active time window, sorted from most recently active to oldest, with agents used, session counts, git branch hints, and latest summary snippets.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 30,
          description: "Maximum number of projects to return (default 15).",
        },
      },
    },
    call: async ({ limit }) => {
      const cap = typeof limit === "number" && limit > 0 ? Math.min(30, limit) : 15;
      onToolCall?.(`list_recent_projects(limit=${cap})`);
      return {
        timeWindow,
        totalProjects: projects.length,
        totalSessions: sessions.length,
        projects: projects.slice(0, cap).map((p) => ({
          projectName: p.projectName,
          projectPath: p.projectPath,
          agents: p.agents,
          sessionCount: p.sessions.length,
          totalUserTurns: p.totalUserTurns,
          gitBranch: p.gitBranch ?? null,
          latestAt: new Date(p.latestAt).toISOString(),
          earliestAt: new Date(p.earliestAt).toISOString(),
          latestSummary: p.latestSummary.slice(0, 260),
        })),
      };
    },
  });

  const getProjectSessions = functionToolCallback<{ projectQuery: string }>({
    name: "get_project_sessions",
    description:
      "Retrieve the detailed multi-agent session timeline for a specific project (matched by projectPath or projectName), including first prompt, last prompt, last assistant state, and any away/next-step hints.",
    inputSchema: {
      type: "object",
      properties: {
        projectQuery: {
          type: "string",
          description: "Exact projectPath or projectName returned by list_recent_projects.",
        },
      },
      required: ["projectQuery"],
    },
    call: async ({ projectQuery }) => {
      onToolCall?.(`get_project_sessions(${projectQuery.slice(0, 36)})`);
      const q = projectQuery.toLowerCase();
      const match =
        projects.find((p) => p.projectPath.toLowerCase() === q) ??
        projects.find((p) => p.projectName.toLowerCase() === q) ??
        projects.find(
          (p) =>
            p.projectPath.toLowerCase().includes(q) || p.projectName.toLowerCase().includes(q)
        );

      if (!match) {
        return { found: false, error: `No project matched '${projectQuery}'.` };
      }

      return {
        found: true,
        projectName: match.projectName,
        projectPath: match.projectPath,
        agents: match.agents,
        sessions: match.sessions.slice(0, 10).map((s) => ({
          id: s.id,
          agent: s.agent,
          status: s.status,
          gitBranch: s.gitBranch ?? null,
          startedAt: new Date(s.startedAt).toISOString(),
          updatedAt: new Date(s.updatedAt).toISOString(),
          userTurns: s.userTurns,
          assistantTurns: s.assistantTurns,
          title: s.title,
          firstPrompt: s.firstPrompt.slice(0, 300),
          lastPrompt: s.lastPrompt.slice(0, 350),
          lastAssistantMessage: s.lastAssistantMessage.slice(0, 500),
          nextStepHint: s.nextStepHint ?? null,
        })),
      };
    },
  });

  const inspectWorkspaceGit = functionToolCallback<{ projectPath: string }>({
    name: "inspect_workspace_git",
    description:
      "Inspect live read-only git status (current branch, dirty/untracked files, ahead/behind) and the 3 most recent commits for a local workspace path so you can verify what is uncommitted or unpushed.",
    inputSchema: {
      type: "object",
      properties: {
        projectPath: {
          type: "string",
          description: "Absolute local filesystem path to the project directory.",
        },
      },
      required: ["projectPath"],
    },
    call: async ({ projectPath }) => {
      onToolCall?.(`inspect_workspace_git(${projectPath.slice(0, 36)})`);
      if (!projectPath || projectPath === "(unknown workspace)") {
        return { exists: false, isGitRepo: false, reason: "Unknown workspace path." };
      }
      if (!existsSync(projectPath)) {
        return { exists: false, isGitRepo: false, reason: "Path does not exist on disk." };
      }
      const status = await runGitCommand(projectPath, ["status", "--short", "--branch"]);
      if (status === null) {
        return { exists: true, isGitRepo: false, reason: "Not a git repository." };
      }
      const log = await runGitCommand(projectPath, ["log", "-n", "3", "--oneline"]);
      const lines = status.split("\n").filter(Boolean);
      const branchLine = lines[0] ?? "";
      const changedFiles = lines.slice(1, 25);
      return {
        exists: true,
        isGitRepo: true,
        branch: branchLine,
        dirtyFileCount: Math.max(0, lines.length - 1),
        changedFiles,
        recentCommits: log ? log.split("\n") : [],
      };
    },
  });

  return [listRecentProjects, getProjectSessions, inspectWorkspaceGit];
}

export function createBriefingAgent(params: {
  chatModel: ChatModel;
  projects: ProjectGroup[];
  sessions: SessionRecord[];
  timeWindow: TimeWindow;
  selectedProject?: ProjectGroup;
  onToolCall?: (label: string) => void;
}): ChatAgent {
  const { chatModel, projects, sessions, timeWindow, selectedProject, onToolCall } = params;
  const customTools = buildBriefingTools(projects, sessions, timeWindow, onToolCall);

  const workspaceDir =
    selectedProject?.projectPath &&
    selectedProject.projectPath !== "(unknown workspace)" &&
    existsSync(selectedProject.projectPath)
      ? selectedProject.projectPath
      : process.cwd();

  return SkillsAgent.builder()
    .chatModel(chatModel)
    .sourceMode("replace")
    .addSkill(MORNING_RECOVERY_SKILL)
    .workspace(workspaceDir)
    .instructionDiscovery(false)
    .todos(false)
    .extraTools(...customTools)
    .system(
      [
        "You are the user's Morning Recovery Briefing Agent.",
        "The user just woke up after an intense multi-hour all-nighter across many projects using multiple coding agents (Claude, Codex, Cursor, Droid, Antigravity/agy, Grok, Junie) and needs to instantly understand:",
        "1) What projects they touched and what state each one is ACTUALLY in right now (cross-checking session logs against live git status when available).",
        "2) Which projects have unfinished work, dirty working trees, unpushed commits, or explicit pending next steps.",
        "3) Concrete, prioritized RECOMMENDED NEXT STEPS so they can resume cleanly with zero mental overhead.",
        "",
        "Rules:",
        "- Always call your session and git tools first before answering. Never invent project state.",
        "- For an all-projects briefing: call list_recent_projects, then inspect the top 4-6 most active or seemingly unfinished projects using get_project_sessions and inspect_workspace_git.",
        "- For a single-project deep dive: call get_project_sessions AND inspect_workspace_git for that project.",
        "- Keep output crisp, plain-text / lightweight markdown suitable for a terminal UI (no giant tables; short bullets and clear section headings).",
        "- Use these exact headings:",
        "  SUMMARY: 2-3 tight sentences summarizing the session.",
        "  PROJECT STATES: Bullet per key project with status tag ([DIRTY/WIP], [READY], [DONE], [NEEDS REVIEW]), agents used, and exact state.",
        "  RECOMMENDED NEXT STEPS: Numbered 1..N action items ordered by urgency, each with the concrete command or resume action.",
      ].join("\n")
    )
    .build();
}

/**
 * Build an instant, deterministic short natural-language timeline + next steps
 * from loaded sessions so the startup modal has useful content on frame 0 while
 * @di-framework/ai runs in the background to synthesize a richer narrative.
 */
export function buildQuickTimelineFallback(
  projects: ProjectGroup[],
  sessions: SessionRecord[]
): string {
  if (projects.length === 0 || sessions.length === 0) {
    return [
      "TIMELINE:",
      "- No recent agent sessions found in the last 24 hours.",
      "",
      "WHAT'S NEXT:",
      "1. Press [4] in the explorer to widen the window to All sessions.",
    ].join("\n");
  }

  // Show up to 6 most-recently-active projects in chronological order (oldest -> newest)
  const recentProjects = [...projects.slice(0, 6)].sort((a, b) => a.latestAt - b.latestAt);

  const fmtTime = (ts: number) =>
    new Date(ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  const oneLine = (s: string, max: number) => {
    const clean = s.replace(/\s+/g, " ").trim();
    return clean.length <= max ? clean : clean.slice(0, max - 1).trimEnd() + "…";
  };

  const timelineLines = recentProjects.map((p) => {
    const latest = p.sessions[0]!;
    const rawTopic =
      latest.title && !latest.title.startsWith("rollout-") && !latest.title.startsWith("<pasted_content")
        ? latest.title
        : latest.lastAssistantMessage || latest.firstPrompt;
    const topic = oneLine(rawTopic, 72);
    const state = latest.status === "in_progress" ? "in progress" : "last turn complete";
    const agents = p.agents.join("/");
    return `- ${fmtTime(p.latestAt)} · ${p.projectName} (${agents}): ${topic} (${state}).`;
  });

  const nextSteps = projects.slice(0, 4).map((p, idx) => {
    const latest = p.sessions[0]!;
    const hint = latest.nextStepHint
      ? oneLine(latest.nextStepHint, 100)
      : `Resume ${p.projectName} — last state: ${oneLine(latest.lastAssistantMessage, 90)}`;
    return `${idx + 1}. ${p.projectName}: ${hint}`;
  });

  return [
    "TIMELINE:",
    ...timelineLines,
    "",
    "WHAT'S NEXT:",
    ...nextSteps,
  ].join("\n");
}

export async function runDiBriefing(params: {
  projects: ProjectGroup[];
  sessions: SessionRecord[];
  timeWindow: TimeWindow;
  selectedProject?: ProjectGroup;
  mode?: "full" | "timeline";
  provider?: ChatModelProvider;
  auth?: ChatModelAuth;
  model?: string;
  chatModelOverride?: ChatModel;
  onProgress?: (progress: BriefingProgress) => void;
}): Promise<BriefingResult> {
  const {
    projects,
    sessions,
    timeWindow,
    selectedProject,
    mode = "full",
    provider,
    auth,
    model,
    chatModelOverride,
    onProgress,
  } = params;

  const resolved = resolveModelConfig({ provider, auth, model });
  const toolTrace: string[] = [];
  const recordTool = (entry: string) => {
    toolTrace.push(entry);
    onProgress?.({ step: `Calling ${entry}…`, toolTrace: [...toolTrace] });
  };

  onProgress?.({
    step: `Starting @di-framework/ai (${formatRouteLabel(resolved)})…`,
    toolTrace: [],
  });

  const recordUniqueTool = (entry: string) => {
    if (!toolTrace.includes(entry)) recordTool(entry);
  };

  const chatModel = chatModelOverride ?? createModelForConfig(resolved, recordUniqueTool);

  const agent = createBriefingAgent({
    chatModel,
    projects,
    sessions,
    timeWindow,
    selectedProject,
    onToolCall: recordUniqueTool,
  });

  const prompt =
    mode === "timeline"
      ? [
          `Build a compact startup welcome modal briefing for the "${timeWindow}" window (${projects.length} projects, ${sessions.length} sessions).`,
          "Call list_recent_projects, then inspect the top 3-5 most recent/unfinished projects with get_project_sessions and inspect_workspace_git.",
          "Write in short, clear natural language (plain text, no markdown tables, max ~20 lines total) using EXACTLY these two sections:",
          "TIMELINE:",
          "- Chronological (oldest -> newest) bullets: `- HH:MM · <project>: <1 short natural-language sentence explaining what I was working on and where it ended>`.",
          "WHAT'S NEXT:",
          "1..4 numbered plain-English next steps ordered by urgency (mention uncommitted/dirty git changes or concrete next actions).",
        ].join("\n")
      : selectedProject
        ? `Deep-dive into the project "${selectedProject.projectName}" at "${selectedProject.projectPath}" (window: ${timeWindow}). Inspect all its recent agent sessions and live git status, reconcile what happened across agents, tell me the exact state I left it in, and give me the top 3-5 concrete recommended next steps to resume.`
        : `Give me my Morning Recovery Briefing for the "${timeWindow}" window (${projects.length} projects, ${sessions.length} sessions). Figure out what I was working on across all these agents, inspect the most active/recent projects' sessions and git status, tell me what state they are in, and give me a prioritized list of recommended next steps.`;

  const { content } = await agent.chat(prompt);
  const markdown = (content || "No briefing text returned by agent.").trim();

  return {
    scope: mode === "timeline" ? "timeline" : selectedProject ? "project" : "all",
    targetLabel:
      mode === "timeline"
        ? `Timeline (${timeWindow})`
        : selectedProject
          ? selectedProject.projectName
          : `All Projects (${timeWindow})`,
    provider: resolved.provider,
    auth: resolved.auth,
    model: resolved.model,
    markdown,
    toolTrace,
    generatedAt: Date.now(),
  };
}
