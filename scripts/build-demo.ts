import { join } from "node:path";
import { filterByTimeWindow, groupByProject, loadSessions } from "../src/tui/loader.ts";
import type { ProjectGroup } from "../src/tui/types.ts";

const demoDir = join(import.meta.dir, "..", "demo");
const outPath = join(import.meta.dir, "..", "site", "demo.json");

const sessions = await loadSessions({ datasetDir: demoDir });
const filtered = filterByTimeWindow(sessions, "all");
const projects = groupByProject(filtered);

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function marketingTimeline(groups: ProjectGroup[]): string {
  if (groups.length === 0) {
    return ["TIMELINE:", "- No recent agent sessions found.", "", "WHAT'S NEXT:", "1. Open a project and continue the thread."].join(
      "\n"
    );
  }

  const recentProjects = [...groups.slice(0, 6)].sort((a, b) => a.latestAt - b.latestAt);
  const fmtTime = (ts: number) =>
    new Date(ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  const timelineLines = recentProjects.map((project) => {
    const latest = project.sessions[0]!;
    const topic = oneLine(latest.firstPrompt || latest.title);
    const state = latest.status === "in_progress" ? "in progress" : "last turn complete";
    const agents = project.agents.join("/");
    return `- ${fmtTime(project.latestAt)} · ${project.projectName} (${agents}): ${topic} (${state}).`;
  });

  const nextSteps = groups.slice(0, 4).map((project, idx) => {
    const latest = project.sessions[0]!;
    const hint = latest.nextStepHint
      ? oneLine(latest.nextStepHint)
      : `Resume ${project.projectName} — last state: ${oneLine(latest.lastAssistantMessage)}`;
    return `${idx + 1}. ${project.projectName}: ${hint}`;
  });

  return ["TIMELINE:", ...timelineLines, "", "WHAT'S NEXT:", ...nextSteps].join("\n");
}

const payload = {
  projects: projects.map((project) => ({
    projectName: project.projectName,
    projectPath: project.projectPath,
    agents: project.agents,
    sessionCount: project.sessions.length,
    latestAt: project.latestAt,
    latestSummary: project.latestSummary,
  })),
  timeline: marketingTimeline(projects),
};

await Bun.write(outPath, JSON.stringify(payload, null, 2) + "\n");
console.log(`Wrote ${outPath}`);
