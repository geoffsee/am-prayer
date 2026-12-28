export type AgentId =
  | "junie"
  | "codex"
  | "claude"
  | "agy"
  | "grok"
  | "cursor"
  | "droid"
  | "hermes"
  | (string & {});

export const ALL_AGENTS: AgentId[] = [
  "claude",
  "codex",
  "cursor",
  "droid",
  "agy",
  "grok",
  "junie",
  "hermes",
];

export type TimeWindow = "12h" | "24h" | "48h" | "all";

export interface SessionRecord {
  id: string;
  agent: AgentId;
  projectPath: string;
  projectName: string;
  gitBranch?: string;
  title: string;
  startedAt: number;
  updatedAt: number;
  userTurns: number;
  assistantTurns: number;
  status: "completed" | "in_progress" | "unknown";
  firstPrompt: string;
  lastPrompt: string;
  lastAssistantMessage: string;
  nextStepHint?: string;
  sourcePath: string;
  filePath: string;
}

export interface ProjectGroup {
  projectPath: string;
  projectName: string;
  agents: AgentId[];
  sessions: SessionRecord[];
  latestAt: number;
  earliestAt: number;
  totalUserTurns: number;
  gitBranch?: string;
  latestSummary: string;
}
