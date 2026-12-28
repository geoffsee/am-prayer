import { basename } from "node:path";
import type { AgentId, SessionRecord } from "./types.ts";

export interface ManifestEntry {
  source: string;
  dest: string;
  size: number;
  modifiedAt: string;
}

export function cleanText(raw: string, maxLen = 400): string {
  const s = raw
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, "")
    .replace(/<user_info>[\s\S]*?<\/user_info>/gi, "")
    .replace(/<timestamp>[\s\S]*?<\/timestamp>/gi, "")
    .replace(/<\/?(?:USER_REQUEST|user_query)>/gi, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen - 1).trimEnd() + "…";
}

export function normalizeProjectName(projectPath: string): string {
  if (!projectPath || projectPath === "(unknown workspace)") return "(unknown workspace)";
  const cleaned = projectPath.replace(/\/+$/, "");
  const base = basename(cleaned);
  return base || cleaned;
}

function extractTag(raw: string, tag: string): string | undefined {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i");
  const m = raw.match(re);
  return m?.[1]?.trim();
}

function extractContentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const item of content) {
      if (typeof item === "string") parts.push(item);
      else if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        if (rec.type === "text" && typeof rec.text === "string") {
          parts.push(rec.text);
        }
      }
    }
    return parts.join("\n");
  }
  return "";
}

function decodeClaudeProjectFromSource(source: string): string | undefined {
  const m = source.match(/\/\.claude\/projects\/([^/]+)\//);
  if (!m?.[1]) return undefined;
  const slug = m[1];
  if (slug.startsWith("-")) {
    return "/" + slug.slice(1).replace(/-/g, "/");
  }
  return slug;
}

function decodeCursorProjectFromSource(source: string): string | undefined {
  const m = source.match(/\/\.cursor\/projects\/([^/]+)\//);
  if (!m?.[1]) return undefined;
  return "/" + m[1].replace(/-/g, "/");
}

function decodeGrokProjectFromSource(source: string): string | undefined {
  const m = source.match(/\/\.grok\/sessions\/([^/]+)\//);
  if (!m?.[1]) return undefined;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

function extractWorkspacePathFromText(text: string): string | undefined {
  const wsLine = text.match(/Workspace Path:\s*([^\n<]+)/i);
  if (wsLine?.[1]) return wsLine[1].trim();
  const volMatch = text.match(/(\/(?:Volumes|Users)\/[A-Za-z0-9._/-]{4,})/);
  if (volMatch?.[1]) {
    const parts = volMatch[1].split("/");
    if (parts.length > 6) return parts.slice(0, 6).join("/");
    return volMatch[1];
  }
  return undefined;
}

function parseJsonLines(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === "object") out.push(parsed as Record<string, unknown>);
    } catch {
      // skip malformed line
    }
  }
  return out;
}

export function parseSession(agent: AgentId, entry: ManifestEntry, text: string): SessionRecord {
  const rows = parseJsonLines(text);
  const fallbackTime = Date.parse(entry.modifiedAt) || Date.now();

  let projectPath = "";
  let gitBranch: string | undefined;
  let title = "";
  let startedAt = fallbackTime;
  let updatedAt = fallbackTime;
  let userTurns = 0;
  let assistantTurns = 0;
  let status: SessionRecord["status"] = "unknown";
  let firstPrompt = "";
  let lastPrompt = "";
  let lastAssistantMessage = "";
  let nextStepHint: string | undefined;

  const timestamps: number[] = [];
  const pushTs = (val: unknown) => {
    if (typeof val === "number" && val > 1_000_000_000_000) timestamps.push(val);
    else if (typeof val === "string") {
      const t = Date.parse(val);
      if (!Number.isNaN(t)) timestamps.push(t);
    }
  };

  const recordUser = (raw: string) => {
    const cleaned = cleanText(raw, 600);
    if (!cleaned) return;
    userTurns++;
    if (!firstPrompt) firstPrompt = cleaned;
    lastPrompt = cleaned;
  };

  const recordAssistant = (raw: string) => {
    const cleaned = cleanText(raw, 800);
    if (!cleaned) return;
    assistantTurns++;
    lastAssistantMessage = cleaned;
  };

  if (agent === "claude") {
    projectPath = decodeClaudeProjectFromSource(entry.source) ?? "";
    for (const r of rows) {
      pushTs(r.timestamp);
      if (typeof r.cwd === "string" && r.cwd) projectPath = r.cwd;
      if (typeof r.gitBranch === "string" && r.gitBranch) gitBranch = r.gitBranch;
      if (r.type === "system" && r.subtype === "away_summary" && typeof r.content === "string") {
        nextStepHint = cleanText(r.content, 500);
      }
      if (r.type === "user" && !r.isMeta) {
        const msg = r.message as Record<string, unknown> | undefined;
        const txt = extractContentText(msg?.content ?? r.content);
        if (txt && !txt.startsWith("<local-command-")) recordUser(txt);
      } else if (r.type === "assistant") {
        const msg = r.message as Record<string, unknown> | undefined;
        const txt = extractContentText(msg?.content ?? r.content);
        if (txt) recordAssistant(txt);
      }
    }
  } else if (agent === "codex") {
    for (const r of rows) {
      pushTs(r.timestamp);
      const payload = (r.payload ?? {}) as Record<string, unknown>;
      if (r.type === "session_meta") {
        if (typeof payload.cwd === "string" && payload.cwd) projectPath = payload.cwd;
      } else if (r.type === "event_msg") {
        if (payload.type === "task_complete") {
          status = "completed";
          if (typeof payload.last_agent_message === "string") {
            recordAssistant(payload.last_agent_message);
          }
        } else if (payload.type === "user_message" && typeof payload.message === "string") {
          recordUser(payload.message);
        }
      } else if (r.type === "response_item") {
        const role = payload.role;
        const txt = extractContentText(payload.content);
        if (role === "user" && txt && !txt.includes("<environment_context>")) recordUser(txt);
        if (role === "assistant" && txt) recordAssistant(txt);
      }
    }
  } else if (agent === "droid") {
    for (const r of rows) {
      pushTs(r.timestamp);
      if (r.type === "session_start") {
        if (typeof r.cwd === "string" && r.cwd) projectPath = r.cwd;
        if (typeof r.title === "string" && r.title) title = r.title;
      } else if (r.type === "message") {
        const msg = (r.message ?? {}) as Record<string, unknown>;
        const txt = extractContentText(msg.content);
        if (msg.role === "user" && txt && !txt.trim().startsWith("<system-reminder>")) {
          recordUser(txt);
        } else if (msg.role === "assistant" && txt) {
          recordAssistant(txt);
        }
      }
    }
  } else if (agent === "agy") {
    for (const r of rows) {
      pushTs(r.created_at);
      if (r.type === "USER_INPUT" && typeof r.content === "string") {
        const req = extractTag(r.content, "USER_REQUEST") ?? r.content;
        recordUser(req);
        if (!projectPath) projectPath = extractWorkspacePathFromText(r.content) ?? "";
      } else if (r.type === "PLANNER_RESPONSE") {
        if (typeof r.content === "string" && r.content.trim()) {
          recordAssistant(r.content);
        }
        if (!projectPath && Array.isArray(r.tool_calls)) {
          const found = extractWorkspacePathFromText(JSON.stringify(r.tool_calls));
          if (found) projectPath = found;
        }
      }
    }
    status = rows[rows.length - 1]?.status === "DONE" ? "completed" : "in_progress";
  } else if (agent === "grok") {
    projectPath = decodeGrokProjectFromSource(entry.source) ?? "";
    for (const r of rows) {
      if (r.synthetic_reason) continue;
      if (r.type === "user") {
        const raw = extractContentText(r.content);
        if (!projectPath) projectPath = extractWorkspacePathFromText(raw) ?? "";
        const q = extractTag(raw, "user_query") ?? raw;
        recordUser(q);
      } else if (r.type === "assistant") {
        const raw = extractContentText(r.content);
        if (raw) recordAssistant(raw);
      }
    }
  } else if (agent === "cursor") {
    projectPath = decodeCursorProjectFromSource(entry.source) ?? "";
    for (const r of rows) {
      if (r.type === "turn_ended") {
        status = r.status === "success" ? "completed" : "in_progress";
        continue;
      }
      const msg = (r.message ?? {}) as Record<string, unknown>;
      const raw = extractContentText(msg.content);
      if (r.role === "user") {
        const q = extractTag(raw, "user_query") ?? raw;
        recordUser(q);
      } else if (r.role === "assistant" && raw) {
        recordAssistant(raw);
      }
    }
  } else if (agent === "junie") {
    for (const r of rows) {
      pushTs(r.timestampMs);
      if (r.kind === "UserPromptEvent") {
        const p = (r.presentablePrompt ?? r.prompt) as string | undefined;
        if (p) recordUser(p);
      } else if (r.kind === "SessionA2uxEvent") {
        const ev = (r.event ?? {}) as Record<string, unknown>;
        if (ev.state === "COMPLETED") status = "completed";
        else if (ev.state === "IN_PROGRESS") status = "in_progress";
        const ae = (ev.agentEvent ?? {}) as Record<string, unknown>;
        if (ae.kind === "NextPromptSuggestionEvent" && Array.isArray(ae.suggestion)) {
          const texts = ae.suggestion
            .map((s: unknown) => (s && typeof s === "object" ? (s as Record<string, unknown>).text : ""))
            .filter((t): t is string => typeof t === "string" && t.length > 0);
          if (texts.length > 0) nextStepHint = `Suggested next: ${texts.join(" | ")}`;
        } else if (typeof ae.message === "string" && ae.message.trim()) {
          recordAssistant(ae.message);
        } else if (typeof ae.text === "string" && ae.text.trim()) {
          recordAssistant(ae.text);
        }
      }
    }
    if (!projectPath) {
      const sample = text.slice(0, 12000);
      projectPath = extractWorkspacePathFromText(sample) ?? "";
    }
  } else {
    for (const r of rows) {
      pushTs(r.timestamp ?? r.created_at ?? r.createdAt);
      if (typeof r.cwd === "string" && r.cwd) projectPath = r.cwd;
      const role = typeof r.role === "string" ? r.role : typeof r.type === "string" ? r.type : "";
      const msg = (r.message ?? r) as Record<string, unknown>;
      const txt = extractContentText(msg.content ?? r.text);
      if (role === "user" && txt) recordUser(txt);
      else if (role === "assistant" && txt) recordAssistant(txt);
    }
  }

  if (timestamps.length > 0) {
    startedAt = Math.min(...timestamps);
    updatedAt = Math.max(...timestamps);
  }

  const finalPath = projectPath || "(unknown workspace)";
  const finalTitle = title || (firstPrompt ? firstPrompt.split("\n")[0]!.slice(0, 80) : basename(entry.dest));

  return {
    id: `${agent}:${basename(entry.dest, ".jsonl")}:${entry.source.slice(-24)}`,
    agent,
    projectPath: finalPath,
    projectName: normalizeProjectName(finalPath),
    gitBranch,
    title: finalTitle,
    startedAt,
    updatedAt,
    userTurns,
    assistantTurns,
    status,
    firstPrompt: firstPrompt || "(no user prompt captured)",
    lastPrompt: lastPrompt || firstPrompt || "(no user prompt captured)",
    lastAssistantMessage: lastAssistantMessage || "(no assistant summary captured)",
    nextStepHint,
    sourcePath: entry.source,
    filePath: entry.dest,
  };
}
