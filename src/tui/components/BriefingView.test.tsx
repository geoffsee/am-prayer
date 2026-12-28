/** @jsxImportSource @opentui/react */
import { describe, expect, test } from "bun:test";
import React, { act } from "react";
import { testRender } from "@opentui/react/test-utils";
import type { BriefingResult } from "../briefing-agent.ts";
import type { PrayerOfTheDay } from "../prayer-client.ts";
import { BriefingView, type BriefingViewProps } from "./BriefingView.tsx";

const prayer: PrayerOfTheDay = {
  reference: "1 Corinthians 10:31",
  theme: "All to God's glory",
  type: "instruction",
  text: "Whether therefore ye eat, or drink, or whatsoever ye do, do all to the glory of God.",
  application: "Let even routine tasks reflect excellence and purpose.",
  date: "2026-12-27",
};

const briefing: BriefingResult = {
  scope: "all",
  targetLabel: "All Projects",
  provider: "codex",
  auth: "subscription",
  markdown: "SUMMARY:\nReady.",
  toolTrace: ["list_recent_projects()"],
  generatedAt: Date.now(),
};

const baseProps: BriefingViewProps = {
  width: 80,
  wrapWidth: 72,
  viewportHeight: 8,
  routeLabel: "codex:subscription",
  targetTitle: "All Projects",
  loading: false,
  status: "",
  toolTrace: [],
  error: null,
  activeBriefing: null,
  prayer: null,
  lines: [],
  scroll: 0,
};

async function renderBriefing(overrides: Partial<BriefingViewProps>): Promise<string> {
  const setup = await testRender(<BriefingView {...baseProps} {...overrides} />, {
    width: 80,
    height: 20,
  });
  await setup.flush();
  const frame = setup.captureCharFrame();
  await setup.dispose();
  return frame;
}

describe("BriefingView wait screen", () => {
  test("shows the prayer of the day while the briefing is running", async () => {
    const frame = await renderBriefing({
      loading: true,
      status: "Running codex:subscription…",
      prayer,
    });
    expect(frame).toContain("While the briefing runs");
    expect(frame).toContain("1 Corinthians 10:31");
    expect(frame).toContain("glory of God");
    expect(frame).not.toContain("Waiting for the briefing");
  });

  test("shows a spinner when the prayer API is unavailable", async () => {
    const setup = await testRender(
      <BriefingView {...baseProps} loading status="Running…" prayer={null} />,
      { width: 80, height: 20 }
    );
    await setup.flush();
    await act(async () => {
      await Bun.sleep(100);
    });
    await setup.flush();
    const frame = setup.captureCharFrame();
    await setup.dispose();
    expect(frame).toContain("Waiting for the briefing");
    expect(frame).not.toContain("While the briefing runs");
  });

  test("replaces the prayer with the brief once it is ready", async () => {
    const frame = await renderBriefing({
      loading: false,
      status: "Ready",
      prayer,
      activeBriefing: briefing,
      lines: ["SUMMARY:", "Ready."],
      toolTrace: briefing.toolTrace,
    });
    expect(frame).toContain("SUMMARY:");
    expect(frame).toContain("Ready.");
    expect(frame).not.toContain("While the briefing runs");
    expect(frame).not.toContain("1 Corinthians 10:31");
  });

  test("shows briefing errors, idle prompt, and overflow status", async () => {
    const errorFrame = await renderBriefing({
      error: "subscription CLI unavailable",
      status: "Failed",
    });
    expect(errorFrame).toContain("Could not run @di-framework/ai briefing");
    expect(errorFrame).toContain("subscription CLI unavailable");

    const idleFrame = await renderBriefing({});
    expect(idleFrame).toContain("Press [b] to run a full am-prayer briefing");

    const overflowFrame = await renderBriefing({
      activeBriefing: briefing,
      lines: Array.from({ length: 12 }, (_, idx) => `line ${idx + 1}`),
      viewportHeight: 4,
      scroll: 0,
    });
    expect(overflowFrame).toContain("Lines 1-4 of 12");
  });
});
