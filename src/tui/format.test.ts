import { describe, expect, test } from "bun:test";
import {
  agentColor,
  copyToClipboard,
  formatClock,
  formatRelative,
  lineColor,
  truncate,
  wrapLines,
} from "./format.ts";

describe("format utilities", () => {
  test("maps known and unknown agent colors", () => {
    expect(agentColor("codex")).toBe("#58D68D");
    expect(agentColor("unknown-agent")).toBe("#8B949E");
  });

  test("formats relative and clock timestamps", () => {
    const now = 1_700_000_000_000;
    expect(formatRelative(now - 5 * 60_000, now)).toBe("5m ago");
    expect(formatRelative(now - 125 * 60_000, now)).toBe("2h 5m ago");
    expect(formatRelative(now - 50 * 3_600_000, now)).toBe("2d 2h ago");
    expect(formatClock(now).length).toBeGreaterThan(0);
  });

  test("truncates and wraps lines cleanly", () => {
    expect(truncate("hello   world", 20)).toBe("hello world");
    expect(truncate("abcdefghij", 5)).toBe("abcd…");

    const wrapped = wrapLines(
      "short\n- a very long bullet line that should definitely wrap onto multiple lines cleanly",
      30
    );
    expect(wrapped[0]).toBe("short");
    expect(wrapped.length).toBeGreaterThan(2);
    expect(wrapped[2]?.startsWith("  ")).toBe(true);
  });

  test("picks semantic colors for briefing headings and badges", () => {
    expect(lineColor("TIMELINE:")).toBe("#58A6FF");
    expect(lineColor("WHAT'S NEXT:")).toBe("#58D68D");
    expect(lineColor("- [DIRTY/WIP] repo")).toBe("#F4D03F");
    expect(lineColor("- [DONE] repo")).toBe("#58D68D");
    expect(lineColor("1. Run tests")).toBe("#F0F6FC");
    expect(lineColor("plain text")).toBe("#C9D1D9");
  });

  test("copies to clipboard without throwing", () => {
    expect(typeof copyToClipboard("hello")).toBe("boolean");
    expect(copyToClipboard("hello", "nonexistent-clipboard-cmd-xyz")).toBe(false);
  });
});
