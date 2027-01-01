import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db";
import { getSheetsClient } from "@/lib/bible-lookup";
import { toDateInputValue } from "@/lib/service-date";
import {
  parseScheduleRows,
  parseScheduleUrl,
  pickScheduleTab,
  rolesForDate,
  SCHEDULE_URL_KEY,
  type ScheduleTab,
  type ServiceSchedule,
} from "@/lib/service-schedule";

/** Cache tag for the schedule page; expired when the setting changes. */
export const SCHEDULE_CACHE_TAG = "service-schedule";

/** The admin-configured schedule URL, else one built from the legacy env var. */
export async function getScheduleUrl(): Promise<string | null> {
  const config = await prisma.systemConfig.findUnique({ where: { key: SCHEDULE_URL_KEY } });
  if (config) return config.value;
  const id = process.env.GOOGLE_SCHEDULE_SHEET_ID;
  return id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : null;
}

export interface LoadedSchedule {
  tab: ScheduleTab;
  schedule: ServiceSchedule;
}

/**
 * Read one year's schedule. Null when the sheet has no tab for that year;
 * throws when the sheet can't be read (bad id, not shared, API failure).
 */
export async function loadSchedule(url: string, year: number): Promise<LoadedSchedule | null> {
  const source = parseScheduleUrl(url);
  if (!source) throw new Error("Invalid schedule sheet URL");
  const { spreadsheetId, gid } = source;

  const sheets = getSheetsClient();
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties(sheetId,title)",
  });
  const tabs = (meta.data.sheets ?? []).map((s) => ({
    gid: s.properties?.sheetId ?? 0,
    title: s.properties?.title ?? "",
  }));
  const tab = pickScheduleTab(tabs, gid, year);
  if (!tab) return null;

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${tab.title.replace(/'/g, "''")}'!A1:ZZ200`,
    valueRenderOption: "FORMATTED_VALUE",
  });
  const cells = (res.data.values ?? []).map((row) => row.map(String));
  return { tab, schedule: parseScheduleRows(cells, year) };
}

/** `loadSchedule` for public traffic: at most one sheet read per 5 minutes. */
export const loadScheduleCached = unstable_cache(loadSchedule, ["service-schedule"], {
  revalidate: 300,
  tags: [SCHEDULE_CACHE_TAG],
});

/**
 * Names by role for one Sunday, for PPT generation. Each Sunday is looked up
 * in its own year, so "next week" still works on the last Sunday of December.
 * Non-fatal: logs and returns {} on any failure.
 */
export async function fetchServiceRoles(sunday: Date): Promise<Record<string, string>> {
  const date = toDateInputValue(sunday);
  try {
    const url = await getScheduleUrl();
    if (!url) return {};
    const loaded = await loadSchedule(url, sunday.getFullYear());
    const roles = loaded ? rolesForDate(loaded.schedule, date) : {};
    if (Object.keys(roles).length === 0) {
      console.warn(`fetchServiceRoles: ${date} is not on the schedule`);
    }
    return roles;
  } catch (error) {
    console.warn(`fetchServiceRoles: failed to read the schedule for ${date}`, error);
    return {};
  }
}
