/**
 * Sunday service schedule (duty roster) parsing — pure, no I/O, unit-tested.
 * The Google Sheets and database access lives in `service-schedule-source.ts`.
 *
 * Sheet layout (one tab per year, rows = Sundays, columns = roles):
 *   Row 1:   A = "Date", B.. = "中文角色\nEnglish role", last = "Date" again
 *   Row 2+:  A = date,   B.. = names
 */

/** SystemConfig key holding the schedule sheet URL. */
export const SCHEDULE_URL_KEY = "schedule_sheet_url";

/** Schedule columns PPT generation reads, by normalized header. */
export const SLIDE_ROLES = [
  "司会", "大堂信息", "司琴", "招待", "音影", "愛筵", "清潔",
  "儿童主日学中班", "儿童主日学小班", "英文堂信息", "值日同工", "报告", "翻译",
];

export interface ScheduleTab {
  gid: number;
  title: string;
}

export interface ScheduleColumn {
  /** Chinese header with whitespace removed, e.g. "司会". */
  key: string;
  /** English half of the header, or "" when the sheet has none. */
  en: string;
}

export interface ServiceSchedule {
  columns: ScheduleColumn[];
  /** `date` is YYYY-MM-DD; `values` lines up with `columns`. */
  rows: { date: string; values: string[] }[];
}

/** Spreadsheet id and tab from a Google Sheets URL, or null if it isn't one. */
export function parseScheduleUrl(
  input: string
): { spreadsheetId: string; gid: number | null } | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "docs.google.com") return null;
  const id = url.pathname.match(/^\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{20,})(?:\/|$)/);
  if (!id) return null;
  const gid = url.hash.match(/gid=(\d+)/)?.[1] ?? url.searchParams.get("gid");
  return {
    spreadsheetId: id[1],
    gid: gid && /^\d+$/.test(gid) ? Number(gid) : null,
  };
}

/**
 * The tab holding `year`'s schedule. The configured tab wins unless its title
 * names a different year; then the tab titled exactly `year` is used. So dates
 * on either side of New Year both resolve, and a new "2028" tab is picked up
 * even if nobody updates the setting. Null rather than the wrong year's roster.
 */
export function pickScheduleTab(
  tabs: ScheduleTab[],
  gid: number | null,
  year: number
): ScheduleTab | null {
  const configured = tabs.find((t) => t.gid === gid);
  if (configured) {
    const titleYear = configured.title.match(/20\d{2}/)?.[0];
    if (!titleYear || Number(titleYear) === year) return configured;
  }
  return tabs.find((t) => t.title.trim() === String(year)) ?? null;
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Parse a date cell to YYYY-MM-DD. `year` fills in dates written without one. */
function parseDateCell(cell: string, year: number): string | null {
  const str = cell.trim();

  // Google Sheets serial number (days since 1899-12-30)
  if (/^\d+(\.\d+)?$/.test(str)) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(str)) * 86400000)
      .toISOString()
      .slice(0, 10);
  }

  // M/D or M/D/YYYY
  let m = str.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
  if (m) return isoDate(m[3] ? Number(m[3]) : year, Number(m[1]), Number(m[2]));

  // YYYY/M/D, YYYY-MM-DD, YYYY年M月D日
  m = str.match(/^(\d{4})[/\-年](\d{1,2})[/\-月](\d{1,2})/);
  if (m) return isoDate(Number(m[1]), Number(m[2]), Number(m[3]));

  // M月D日
  m = str.match(/^(\d{1,2})月(\d{1,2})/);
  if (m) return isoDate(year, Number(m[1]), Number(m[2]));

  return null;
}

export function parseScheduleRows(cells: string[][], year: number): ServiceSchedule {
  const columns: (ScheduleColumn & { index: number })[] = [];
  (cells[0] ?? []).forEach((header, index) => {
    if (index === 0) return; // date column
    const [first, ...rest] = header.split("\n");
    // Some headers run both languages together: "短讲Worship leader".
    const mixed = first.match(/^(.*[\u4e00-\u9fff])\s*([A-Za-z].*)$/);
    const key = (mixed ? mixed[1] : first).replace(/\s/g, "");
    if (mixed) rest.unshift(mixed[2]);
    if (!key || key.toLowerCase() === "date") return;
    columns.push({ key, en: rest.join(" ").trim(), index });
  });

  const rows = cells.slice(1).flatMap((row) => {
    const date = parseDateCell(row[0] ?? "", year);
    return date
      ? [{ date, values: columns.map((c) => (row[c.index] ?? "").trim()) }]
      : [];
  });

  return { columns: columns.map(({ key, en }) => ({ key, en })), rows };
}

/** Names by role for one Sunday; empty when the date isn't on the schedule. */
export function rolesForDate(schedule: ServiceSchedule, date: string): Record<string, string> {
  const row = schedule.rows.find((r) => r.date === date);
  if (!row) return {};
  return Object.fromEntries(schedule.columns.map((c, i) => [c.key, row.values[i]]));
}

export function missingSlideRoles(schedule: ServiceSchedule): string[] {
  const keys = new Set(schedule.columns.map((c) => c.key));
  return SLIDE_ROLES.filter((role) => !keys.has(role));
}
