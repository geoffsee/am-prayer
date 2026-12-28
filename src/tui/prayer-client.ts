import { wrapLines } from "./format.ts";

export const DEFAULT_PRAYER_API_URL = "http://localhost:5173";
export const PRAYER_FETCH_TIMEOUT_MS = 2500;

export interface PrayerOfTheDay {
  reference: string;
  theme: string;
  type: string;
  text: string;
  application: string;
  date: string;
}

const PRAYER_FIELDS = ["reference", "theme", "type", "text", "application", "date"] as const;

export function resolvePrayerApiUrl(
  env: Record<string, string | undefined> = process.env
): string {
  const raw = (env.PRAYER_API_URL ?? "").trim();
  return (raw || DEFAULT_PRAYER_API_URL).replace(/\/+$/, "");
}

export function parsePrayerOfTheDay(value: unknown): PrayerOfTheDay | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const prayer = {} as PrayerOfTheDay;
  for (const field of PRAYER_FIELDS) {
    const fieldValue = record[field];
    if (typeof fieldValue !== "string" || fieldValue.trim() === "") return null;
    prayer[field] = fieldValue;
  }
  return prayer;
}

export async function fetchPrayerOfTheDay(options?: {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<PrayerOfTheDay> {
  const baseUrl = (options?.baseUrl ?? resolvePrayerApiUrl()).replace(/\/+$/, "");
  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? PRAYER_FETCH_TIMEOUT_MS;
  const response = await fetchImpl(`${baseUrl}/api/prayer/today`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`Prayer API returned ${response.status}`);
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("Prayer API returned invalid JSON");
  }

  const prayer = parsePrayerOfTheDay(body);
  if (!prayer) {
    throw new Error("Prayer API returned an incomplete prayer");
  }
  return prayer;
}

export function formatPrayerWait(prayer: PrayerOfTheDay, width: number): string[] {
  return [
    `${prayer.reference}  ·  ${prayer.theme}`,
    "",
    ...wrapLines(prayer.text, width),
    "",
    ...wrapLines(prayer.application, width),
  ];
}
