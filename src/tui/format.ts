import type { AgentId } from "./types.ts";

export const AGENT_COLORS: Record<string, string> = {
  claude: "#E59866",
  codex: "#58D68D",
  cursor: "#5DADE2",
  droid: "#AF7AC5",
  agy: "#F4D03F",
  grok: "#EC7063",
  junie: "#48C9B0",
  hermes: "#FF9F43",
};

export function agentColor(agent: AgentId): string {
  return AGENT_COLORS[agent] ?? "#8B949E";
}

export function formatRelative(ts: number, now: number): string {
  const diffMin = Math.max(0, Math.round((now - ts) / 60_000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h}h ${diffMin % 60}m ago`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h ago`;
}

export function formatClock(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function truncate(s: string, max: number): string {
  const oneLine = s.replace(/\s+/g, " ").trim();
  if (oneLine.length <= max) return oneLine;
  return oneLine.slice(0, Math.max(1, max - 1)) + "…";
}

export function wrapLines(text: string, maxWidth: number): string[] {
  const safeWidth = Math.max(24, maxWidth);
  const out: string[] = [];
  for (const rawLine of text.split("\n")) {
    if (rawLine.length <= safeWidth) {
      out.push(rawLine);
      continue;
    }
    const indentMatch = rawLine.match(/^(\s*(?:[-*]|\d+\.)\s+)/);
    const contIndent = indentMatch ? " ".repeat(Math.min(6, indentMatch[1]!.length)) : "";
    const words = rawLine.split(/\s+/);
    let current = "";
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= safeWidth) {
        current += " " + word;
      } else {
        out.push(current);
        current = contIndent + word;
      }
    }
    if (current) out.push(current);
  }
  return out;
}

export function lineColor(line: string): string {
  const trimmed = line.trim();
  if (/^(#{1,3}\s*)?(TIMELINE|SUMMARY|PROJECT STATES)\b/i.test(trimmed)) {
    return "#58A6FF";
  }
  if (/^(#{1,3}\s*)?(WHAT'S NEXT|RECOMMENDED NEXT STEPS)\b/i.test(trimmed)) {
    return "#58D68D";
  }
  if (/\[DIRTY\/WIP\]|\[NEEDS REVIEW\]/i.test(trimmed)) return "#F4D03F";
  if (/\[READY\]|\[DONE\]/i.test(trimmed)) return "#58D68D";
  if (/^\d+\.\s/.test(trimmed)) return "#F0F6FC";
  return "#C9D1D9";
}

export function copyToClipboard(text: string, cmd = "pbcopy"): boolean {
  try {
    const proc = Bun.spawn([cmd], { stdin: "pipe" });
    proc.stdin.write(text);
    proc.stdin.end();
    return true;
  } catch {
    return false;
  }
}
