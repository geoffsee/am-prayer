import { afterEach, describe, expect, test } from "bun:test";
import {
  DEFAULT_PRAYER_API_URL,
  fetchPrayerOfTheDay,
  formatPrayerWait,
  withPrayerWait,
  parsePrayerOfTheDay,
  resolvePrayerApiUrl,
  type PrayerOfTheDay,
} from "./prayer-client.ts";

const samplePrayer: PrayerOfTheDay = {
  reference: "Psalm 90:17",
  theme: "The work of your hands",
  type: "prayer",
  text: "And let the beauty of the LORD our God be upon us: and establish thou the work of our hands upon us; yea, the work of our hands establish thou it.",
  application: "Seek purpose and lasting value in what you create.",
  date: "2026-12-27",
};

const servers: Array<{ stop: (closeActiveConnections?: boolean) => void }> = [];

afterEach(() => {
  while (servers.length > 0) {
    servers.pop()?.stop(true);
  }
});

function serve(handler: (req: Request) => Response | Promise<Response>): string {
  const server = Bun.serve({
    port: 0,
    fetch: handler,
  });
  servers.push(server);
  return `http://127.0.0.1:${server.port}`;
}

describe("prayer client", () => {
  test("resolves the prayer API base URL from env", () => {
    expect(resolvePrayerApiUrl({})).toBe(DEFAULT_PRAYER_API_URL);
    expect(resolvePrayerApiUrl({ PRAYER_API_URL: "   " })).toBe(DEFAULT_PRAYER_API_URL);
    expect(resolvePrayerApiUrl({ PRAYER_API_URL: "https://prayers.example/" })).toBe(
      "https://prayers.example"
    );
  });

  test("parses a complete prayer and rejects incomplete payloads", () => {
    expect(parsePrayerOfTheDay(samplePrayer)).toEqual(samplePrayer);
    expect(parsePrayerOfTheDay(null)).toBeNull();
    expect(parsePrayerOfTheDay("Psalm 90:17")).toBeNull();
    expect(parsePrayerOfTheDay({ ...samplePrayer, text: "   " })).toBeNull();
    expect(parsePrayerOfTheDay({ ...samplePrayer, date: 27 })).toBeNull();
  });

  test("fetches the prayer of the day from the worker API", async () => {
    const baseUrl = serve((req) => {
      const url = new URL(req.url);
      expect(url.pathname).toBe("/api/prayer/today");
      expect(req.headers.get("accept")).toContain("application/json");
      return Response.json(samplePrayer);
    });

    await expect(fetchPrayerOfTheDay({ baseUrl: `${baseUrl}/` })).resolves.toEqual(samplePrayer);
  });

  test("uses the default fetch implementation against a local worker", async () => {
    const baseUrl = serve(() => Response.json(samplePrayer));
    await expect(fetchPrayerOfTheDay({ baseUrl })).resolves.toEqual(samplePrayer);
  });

  test("reads PRAYER_API_URL when no base URL is passed", async () => {
    const previous = process.env.PRAYER_API_URL;
    const baseUrl = serve(() => Response.json(samplePrayer));
    process.env.PRAYER_API_URL = baseUrl;
    try {
      await expect(fetchPrayerOfTheDay()).resolves.toEqual(samplePrayer);
    } finally {
      if (previous === undefined) delete process.env.PRAYER_API_URL;
      else process.env.PRAYER_API_URL = previous;
    }
  });

  test("fails when the prayer API is unreachable, slow, or invalid", async () => {
    await expect(
      fetchPrayerOfTheDay({ baseUrl: "http://127.0.0.1:1", timeoutMs: 200 })
    ).rejects.toThrow();

    const slowUrl = serve(async () => {
      await Bun.sleep(80);
      return Response.json(samplePrayer);
    });
    await expect(fetchPrayerOfTheDay({ baseUrl: slowUrl, timeoutMs: 10 })).rejects.toThrow();

    const errorUrl = serve(() => new Response("nope", { status: 503 }));
    await expect(fetchPrayerOfTheDay({ baseUrl: errorUrl })).rejects.toThrow("503");

    const invalidJsonUrl = serve(() => new Response("not-json", { status: 200 }));
    await expect(fetchPrayerOfTheDay({ baseUrl: invalidJsonUrl })).rejects.toThrow("invalid JSON");

    const incompleteUrl = serve(() => Response.json({ reference: "Psalm 90:17" }));
    await expect(fetchPrayerOfTheDay({ baseUrl: incompleteUrl })).rejects.toThrow("incomplete");
  });

  test("formats the wait-screen prayer for the terminal width", () => {
    const lines = formatPrayerWait(samplePrayer, 40);
    expect(lines[0]).toBe("Psalm 90:17  ·  The work of your hands");
    expect(lines[1]).toBe("");
    expect(lines.join(" ")).toContain("work of our hands");
    expect(lines.join(" ")).toContain("lasting value");
  });

  test("leads the startup timeline with the prayer only while it is loading", () => {
    const timeline = ["TIMELINE:", "- 08:00 PM · galaxy"];
    const waiting = withPrayerWait(timeline, samplePrayer, true, 40);
    expect(waiting[0]).toBe("Psalm 90:17  ·  The work of your hands");
    expect(waiting.slice(-3)).toEqual(["", ...timeline]);

    expect(withPrayerWait(timeline, samplePrayer, false, 40)).toBe(timeline);
    expect(withPrayerWait(timeline, null, true, 40)).toBe(timeline);
  });
});
