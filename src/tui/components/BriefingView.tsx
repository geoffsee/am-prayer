/** @jsxImportSource @opentui/react */
import React from "react";
import type { BriefingResult } from "../briefing-agent.ts";
import { lineColor, truncate, wrapLines } from "../format.ts";
import { formatPrayerWait, type PrayerOfTheDay } from "../prayer-client.ts";
import { Spinner } from "./Spinner.tsx";

export interface BriefingViewProps {
  width: number;
  wrapWidth: number;
  viewportHeight: number;
  routeLabel: string;
  targetTitle: string;
  loading: boolean;
  status: string;
  toolTrace: string[];
  error: string | null;
  activeBriefing: BriefingResult | null;
  prayer: PrayerOfTheDay | null;
  lines: string[];
  scroll: number;
}

export function BriefingView({
  width,
  wrapWidth,
  viewportHeight,
  routeLabel,
  targetTitle,
  loading,
  status,
  toolTrace,
  error,
  activeBriefing,
  prayer,
  lines,
  scroll,
}: BriefingViewProps) {
  const visibleLines = lines.slice(scroll, scroll + viewportHeight);

  return (
    <box
      flexGrow={1}
      overflow="hidden"
      border
      borderColor="#58A6FF"
      title={` @di-framework/ai Briefing · ${targetTitle} `}
      flexDirection="column"
      paddingLeft={1}
      paddingRight={1}
    >
      <box
        height={3}
        flexShrink={0}
        overflow="hidden"
        flexDirection="column"
        border
        borderColor="#30363D"
        paddingLeft={1}
        paddingRight={1}
      >
        <text fg={loading ? "#F4D03F" : error ? "#EC7063" : "#58D68D"}>
          <strong>{loading ? "● RUNNING" : error ? "✖ ERROR" : "✓ READY"}</strong>{" "}
          <span fg="#E6EDF3">
            {truncate(status || "Press [b] for all projects or [r] for selected project.", width - 22)}
          </span>
        </text>
        <text fg="#8B949E">
          Tools:{" "}
          {toolTrace.length > 0
            ? truncate(toolTrace.join(" → "), width - 14)
            : "(waiting for tool calls)"}
        </text>
      </box>

      <box flexGrow={1} overflow="hidden" flexDirection="column" marginTop={1}>
        {error ? (
          <box flexDirection="column">
            <text fg="#EC7063">
              <strong>Could not run @di-framework/ai briefing ({routeLabel}):</strong>
            </text>
            {wrapLines(error, wrapWidth).map((ln, idx) => (
              <text key={idx} fg="#F0F6FC">
                {ln}
              </text>
            ))}
            <text fg="#8B949E" marginTop={1}>
              Tip: Press [p] to switch subscription CLI (codex/claude/agy/grok/junie), or set PROVIDER/AUTH/MODEL.
            </text>
          </box>
        ) : loading ? (
          prayer ? (
            <box flexDirection="column">
              <text fg="#58A6FF">
                <strong>While the briefing runs</strong>
              </text>
              {formatPrayerWait(prayer, wrapWidth).map((ln, idx) => (
                <text key={idx} fg={idx === 0 ? "#F0F6FC" : "#C9D1D9"}>
                  {ln || " "}
                </text>
              ))}
            </box>
          ) : (
            <Spinner label="Waiting for the briefing…" />
          )
        ) : activeBriefing ? (
          <box flexDirection="column">
            {visibleLines.map((ln, idx) => (
              <text key={scroll + idx} fg={lineColor(ln)}>
                {ln || " "}
              </text>
            ))}
            {lines.length > viewportHeight ? (
              <text fg="#8B949E" marginTop={1}>
                Lines {scroll + 1}-{Math.min(lines.length, scroll + viewportHeight)} of {lines.length} (↑/↓ or u/d to scroll)
              </text>
            ) : null}
          </box>
        ) : (
          <text fg="#8B949E">
            Press [b] to run a full AM Prayer briefing via {routeLabel}, or [r] to deep-dive the selected project.
          </text>
        )}
      </box>
    </box>
  );
}
