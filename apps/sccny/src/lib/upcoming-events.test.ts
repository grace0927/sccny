import { describe, expect, it } from "vitest";
import { churchClockAsUtc, upcomingEventsWhere } from "./upcoming-events";

describe("churchClockAsUtc", () => {
  it("reads the New York clock in winter and summer", () => {
    expect(churchClockAsUtc(new Date("2027-01-10T21:30:00Z")).toISOString()).toBe("2027-01-10T16:30:00.000Z");
    expect(churchClockAsUtc(new Date("2027-07-10T21:30:00Z")).toISOString()).toBe("2027-07-10T17:30:00.000Z");
  });

  it("handles midnight and the date change", () => {
    expect(churchClockAsUtc(new Date("2027-01-01T05:00:00Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(churchClockAsUtc(new Date("2027-01-01T04:59:00Z")).toISOString()).toBe("2026-12-31T23:59:00.000Z");
  });
});

it("keeps an evening event listed until it ends in New York", () => {
  const end = new Date("2027-01-10T21:00:00Z"); // stored 9 pm New York clock
  expect(end >= upcomingEventsWhere(new Date("2027-01-11T01:30:00Z")).endDate.gte).toBe(true); // 8:30 pm
  expect(end >= upcomingEventsWhere(new Date("2027-01-11T02:30:00Z")).endDate.gte).toBe(false); // 9:30 pm
});
