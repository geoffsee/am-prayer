/** @jsxImportSource @opentui/react */
import React from "react";
import { agentColor, formatClock, formatRelative, truncate } from "../format.ts";
import type { ProjectGroup, SessionRecord } from "../types.ts";

export interface ExplorerViewProps {
  leftWidth: number;
  rightWidth: number;
  bodyHeight: number;
  focusPane: "projects" | "sessions";
  modalOpen: boolean;
  referenceNow: number;
  projects: ProjectGroup[];
  selectedProjectIdx: number;
  selectedProject?: ProjectGroup;
  projectSessions: SessionRecord[];
  selectedSessionIdx: number;
  selectedSession?: SessionRecord;
}

export function ExplorerView({
  leftWidth,
  rightWidth,
  bodyHeight,
  focusPane,
  modalOpen,
  referenceNow,
  projects,
  selectedProjectIdx,
  selectedProject,
  projectSessions,
  selectedSessionIdx,
  selectedSession,
}: ExplorerViewProps) {
  const visibleProjects = Math.max(4, Math.floor((bodyHeight - 3) / 2));
  const projectStart = Math.max(0, selectedProjectIdx - Math.floor(visibleProjects / 2));
  const projectSlice = projects.slice(projectStart, projectStart + visibleProjects);

  const visibleSessions = Math.max(3, Math.floor(bodyHeight * 0.36) - 2);
  const sessionStart = Math.max(0, selectedSessionIdx - Math.floor(visibleSessions / 2));
  const sessionSlice = projectSessions.slice(sessionStart, sessionStart + visibleSessions);

  return (
    <box flexDirection="row" flexGrow={1} overflow="hidden">
      {/* Left Pane: Projects */}
      <box
        width={leftWidth}
        flexShrink={0}
        overflow="hidden"
        border
        borderColor={focusPane === "projects" && !modalOpen ? "#58A6FF" : "#30363D"}
        title={` Projects (${projects.length}) `}
        flexDirection="column"
        paddingLeft={1}
        paddingRight={1}
      >
        {projectSlice.length === 0 ? (
          <text fg="#8B949E">No sessions in this window.</text>
        ) : (
          projectSlice.map((proj, idx) => {
            const actualIdx = projectStart + idx;
            const isSelected = actualIdx === selectedProjectIdx;
            const bg = isSelected ? "#1F2937" : undefined;
            return (
              <box
                key={proj.projectPath}
                flexDirection="column"
                overflow="hidden"
                backgroundColor={bg}
                paddingLeft={1}
                paddingRight={1}
              >
                <text fg={isSelected ? "#58A6FF" : "#E6EDF3"}>
                  {isSelected ? "▸ " : "  "}
                  <strong>{truncate(proj.projectName, leftWidth - 16)}</strong>{" "}
                  <span fg="#8B949E">({proj.sessions.length})</span>
                </text>
                <text fg="#8B949E">
                  {"  "}
                  {truncate(`${formatRelative(proj.latestAt, referenceNow)} · ${proj.agents.join(", ")}`, leftWidth - 8)}
                </text>
              </box>
            );
          })
        )}
      </box>

      {/* Right Column: Sessions + State Card */}
      <box flexDirection="column" flexGrow={1} overflow="hidden" width={rightWidth}>
        <box
          height={Math.max(6, Math.floor(bodyHeight * 0.38))}
          flexShrink={0}
          overflow="hidden"
          border
          borderColor={focusPane === "sessions" && !modalOpen ? "#58A6FF" : "#30363D"}
          title={
            selectedProject
              ? ` Sessions in ${selectedProject.projectName} (${projectSessions.length}) `
              : " Sessions "
          }
          flexDirection="column"
          paddingLeft={1}
          paddingRight={1}
        >
          {sessionSlice.map((s, idx) => {
            const actualIdx = sessionStart + idx;
            const isSelected = actualIdx === selectedSessionIdx;
            const statusTag = s.status === "completed" ? "DONE" : s.status === "in_progress" ? "WIP" : "—";
            return (
              <box
                key={s.id}
                overflow="hidden"
                backgroundColor={isSelected ? "#1F2937" : undefined}
                paddingLeft={1}
                paddingRight={1}
              >
                <text>
                  <span fg={isSelected ? "#58A6FF" : "#8B949E"}>{isSelected ? "▸ " : "  "}</span>
                  <span fg={agentColor(s.agent)}>[{s.agent.padEnd(6)}]</span>{" "}
                  <span fg="#8B949E">{formatClock(s.updatedAt)}</span>{" "}
                  <span fg={s.status === "completed" ? "#58D68D" : "#F4D03F"}>{statusTag}</span>{" "}
                  <span fg="#E6EDF3">{truncate(s.title, Math.max(16, rightWidth - 36))}</span>
                </text>
              </box>
            );
          })}
        </box>

        <box
          flexGrow={1}
          overflow="hidden"
          border
          borderColor="#30363D"
          title=" Where You Left Off "
          flexDirection="column"
          paddingLeft={1}
          paddingRight={1}
        >
          {selectedSession ? (
            <box flexDirection="column" overflow="hidden">
              <text fg="#8B949E">
                Path: <span fg="#E6EDF3">{truncate(selectedSession.projectPath, Math.max(20, rightWidth - 14))}</span>
                {selectedSession.gitBranch ? `  (${selectedSession.gitBranch})` : ""}
              </text>
              <text fg="#8B949E">
                Agent: <span fg={agentColor(selectedSession.agent)}>{selectedSession.agent}</span> · Turns:{" "}
                {selectedSession.userTurns}u / {selectedSession.assistantTurns}a · Updated:{" "}
                {formatClock(selectedSession.updatedAt)}
              </text>

              {selectedSession.nextStepHint ? (
                <box marginTop={1} flexDirection="column">
                  <text fg="#F4D03F">
                    <strong>NEXT STEP / AWAY SUMMARY:</strong>
                  </text>
                  <text fg="#F0F6FC">{truncate(selectedSession.nextStepHint, 320)}</text>
                </box>
              ) : null}

              <box marginTop={1} flexDirection="column">
                <text fg="#58A6FF">
                  <strong>LAST PROMPT:</strong>
                </text>
                <text fg="#E6EDF3">{truncate(selectedSession.lastPrompt, 260)}</text>
              </box>

              <box marginTop={1} flexDirection="column">
                <text fg="#58D68D">
                  <strong>LAST AGENT STATE:</strong>
                </text>
                <text fg="#C9D1D9">{truncate(selectedSession.lastAssistantMessage, 380)}</text>
              </box>
            </box>
          ) : (
            <text fg="#8B949E">Select a project and session to inspect its state.</text>
          )}
        </box>
      </box>
    </box>
  );
}
