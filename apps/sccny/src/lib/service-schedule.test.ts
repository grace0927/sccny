import { describe, expect, it } from "vitest";
import {
  missingSlideRoles,
  parseScheduleRows,
  parseScheduleUrl,
  pickScheduleTab,
  rolesForDate,
  SLIDE_ROLES,
} from "./service-schedule";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";

describe("parseScheduleUrl", () => {
  it("reads the spreadsheet id and tab from a copied browser URL", () => {
    expect(
      parseScheduleUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=105#gid=105`)
    ).toEqual({ spreadsheetId: ID, gid: 105 });
  });

  it("accepts gid in only the hash, gid 0, and multi-account URLs", () => {
    expect(parseScheduleUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`)?.gid).toBe(0);
    expect(
      parseScheduleUrl(`https://docs.google.com/spreadsheets/u/1/d/${ID}/edit`)
    ).toEqual({ spreadsheetId: ID, gid: null });
  });

  it("rejects anything that is not a Google Sheets document URL", () => {
    for (const bad of [
      "",
      "not a url",
      ID,
      `https://docs.google.com/presentation/d/${ID}/edit`,
      `https://example.com/spreadsheets/d/${ID}/edit`,
      `http://docs.google.com/spreadsheets/d/${ID}/edit`,
      `https://docs.google.com/spreadsheets/d/e/2PACX-abc/pubhtml`,
    ]) {
      expect(parseScheduleUrl(bad), bad).toBeNull();
    }
  });
});

describe("pickScheduleTab", () => {
  const tabs = [
    { gid: 9, title: "Coming Sunday" },
    { gid: 105, title: "2027" },
    { gid: 0, title: "2026" },
    { gid: 7, title: "2026 Stat" },
  ];

  it("uses the configured tab for its own year", () => {
    expect(pickScheduleTab(tabs, 105, 2027)?.title).toBe("2027");
  });

  it("uses the tab named after the year when the configured tab is for another year", () => {
    expect(pickScheduleTab(tabs, 105, 2026)?.title).toBe("2026");
    expect(pickScheduleTab(tabs, 0, 2027)?.title).toBe("2027");
  });

  it("uses the year tab when the URL has no gid or the tab was deleted", () => {
    expect(pickScheduleTab(tabs, null, 2027)?.title).toBe("2027");
    expect(pickScheduleTab(tabs, 999, 2027)?.title).toBe("2027");
  });

  it("prefers the configured tab over a same-year tab, and trusts one with no year", () => {
    const custom = [...tabs, { gid: 50, title: "2027 revised" }, { gid: 51, title: "Roster" }];
    expect(pickScheduleTab(custom, 50, 2027)?.title).toBe("2027 revised");
    expect(pickScheduleTab(custom, 51, 2028)?.title).toBe("Roster");
  });

  it("never serves another year's tab", () => {
    expect(pickScheduleTab(tabs, 105, 2028)).toBeNull();
  });
});

describe("parseScheduleRows", () => {
  const rows = [
    ["Date", "教会行事历\nChurch calendar", "司 会\nWorship leader", "大堂信息\nSermon", "翻 译\n Translator", "清  潔\nCleaning", "Date"],
    ["1/3", "", "A", "B", "C", "D", "1/3"],
    ["1/10", "", "E"],
    ["notes", "x"],
    [],
  ];

  it("splits bilingual headers, drops the repeated date column and pads short rows", () => {
    const s = parseScheduleRows(rows, 2027);
    expect(s.columns).toEqual([
      { key: "教会行事历", en: "Church calendar" },
      { key: "司会", en: "Worship leader" },
      { key: "大堂信息", en: "Sermon" },
      { key: "翻译", en: "Translator" },
      { key: "清潔", en: "Cleaning" },
    ]);
    expect(s.rows).toEqual([
      { date: "2027-01-03", values: ["", "A", "B", "C", "D"] },
      { date: "2027-01-10", values: ["", "E", "", "", ""] },
    ]);
  });

  it("splits a header that mixes both languages on one line", () => {
    const s = parseScheduleRows([["Date", "儿童敬拜/短讲Worship leader"], ["1/3", "A"]], 2027);
    expect(s.columns).toEqual([{ key: "儿童敬拜/短讲", en: "Worship leader" }]);
  });

  it("reads every date format the sheet has used", () => {
    const dates = ["1/3", "1/3/2027", "2027/1/3", "2027-01-03", "2027年1月3日", "1月3日", "46390"];
    for (const d of dates) {
      expect(parseScheduleRows([["Date", "司会"], [d, "A"]], 2027).rows[0]?.date, d).toBe("2027-01-03");
    }
  });

  it("is empty for an empty tab", () => {
    expect(parseScheduleRows([], 2027)).toEqual({ columns: [], rows: [] });
  });

  it("looks up roles by date", () => {
    const s = parseScheduleRows(rows, 2027);
    expect(rolesForDate(s, "2027-01-03")["司会"]).toBe("A");
    expect(rolesForDate(s, "2027-01-17")).toEqual({});
  });

  it("reports slide roles the tab has no column for", () => {
    const missing = missingSlideRoles(parseScheduleRows(rows, 2027));
    expect(missing).toContain("司琴");
    expect(missing).not.toContain("司会");
    const full = parseScheduleRows([["Date", ...SLIDE_ROLES], ["1/3"]], 2027);
    expect(missingSlideRoles(full)).toEqual([]);
  });
});
