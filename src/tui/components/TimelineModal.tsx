/** @jsxImportSource @opentui/react */
import React from "react";
import { lineColor, truncate } from "../format.ts";
import type { TimeWindow } from "../types.ts";

export interface TimelineModalProps {
  left: number;
  top: number;
  width: number;
  height: number;
  contentWidth: number;
  viewportHeight: number;
  timeWindow: TimeWindow;
  providerLabel: string;
  routeLabel: string;
  loading: boolean;
  hasAiText: boolean;
  status: string;
  error: string | null;
  lines: string[];
  scroll: number;
}

export function TimelineModal({
  left,
  top,
  width,
  height,
  contentWidth,
  viewportHeight,
  timeWindow,
  providerLabel,
  routeLabel,
  loading,
  hasAiText,
  status,
  error,
  lines,
  scroll,
}: TimelineModalProps) {
  const visibleLines = lines.slice(scroll, scroll + viewportHeight);

  return (
    <box
      position="absolute"
      left={left}
      top={top}
      width={width}
      height={height}
      zIndex={10}
      overflow="hidden"
      backgroundColor="#161B22"
      border
      borderColor="#58A6FF"
      title={` Welcome Back — Your Recent Timeline & What's Next (${timeWindow}) `}
      flexDirection="column"
      paddingLeft={2}
      paddingRight={2}
      paddingTop={1}
      paddingBottom={1}
    >
      <box height={error ? 2 : 1} flexShrink={0} overflow="hidden" flexDirection="column">
        <text fg={loading ? "#F4D03F" : hasAiText ? "#58D68D" : "#8B949E"}>
          <strong>
            {loading ? "● AI SYNTHESIZING" : hasAiText ? "✓ AI SUMMARY" : "⚡ INSTANT SUMMARY"}
          </strong>{" "}
          <span fg="#C9D1D9">
            {truncate(status || `Route: ${routeLabel}`, contentWidth - 20)}
          </span>
        </text>
        {error ? <text fg="#F4D03F">{truncate(`Note: ${error}`, contentWidth)}</text> : null}
      </box>

      <box flexGrow={1} overflow="hidden" flexDirection="column" marginTop={1}>
        {visibleLines.map((ln, idx) => (
          <text key={scroll + idx} fg={lineColor(ln)}>
            {ln || " "}
          </text>
        ))}
      </box>

      <box
        height={1}
        flexShrink={0}
        overflow="hidden"
        flexDirection="row"
        justifyContent="space-between"
        alignItems="center"
        marginTop={1}
      >
        <text fg="#8B949E">
          <span fg="#58A6FF">[Enter/Esc] Explore</span> · ↑/↓ · p:{providerLabel} · R:redo · y:copy · q:quit
        </text>
        {lines.length > viewportHeight ? (
          <text fg="#8B949E">
            {" "}
            {scroll + 1}-{Math.min(lines.length, scroll + viewportHeight)}/{lines.length}
          </text>
        ) : null}
      </box>
    </box>
  );
}
