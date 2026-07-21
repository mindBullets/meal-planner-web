import { describe, expect, it } from "vitest";
import { addDaysISO, comingFridayUTC, weekLabel } from "./week";

describe("comingFridayUTC", () => {
  it("returns the coming Friday for a mid-week date", () => {
    // 2026-07-20 is a Monday → coming Friday is 2026-07-24
    expect(comingFridayUTC(new Date("2026-07-20T12:00:00Z"))).toBe("2026-07-24");
  });

  it("returns the same day when it is already Friday", () => {
    expect(comingFridayUTC(new Date("2026-07-24T00:00:00Z"))).toBe("2026-07-24");
  });

  it("wraps to next Friday on a Saturday", () => {
    // 2026-07-25 is a Saturday → next Friday is 2026-07-31
    expect(comingFridayUTC(new Date("2026-07-25T00:00:00Z"))).toBe("2026-07-31");
  });

  it("always lands on a Friday (UTC day 5) — parity with generate-plan", () => {
    for (let i = 0; i < 14; i++) {
      const d = new Date(Date.UTC(2026, 6, 1 + i)); // July 1..14 2026
      const key = comingFridayUTC(d);
      expect(new Date(key + "T00:00:00Z").getUTCDay()).toBe(5);
    }
  });
});

describe("addDaysISO", () => {
  it("adds days in UTC, crossing month boundaries", () => {
    expect(addDaysISO("2026-07-24", 7)).toBe("2026-07-31");
    expect(addDaysISO("2026-07-24", 0)).toBe("2026-07-24");
    expect(addDaysISO("2026-07-31", 1)).toBe("2026-08-01");
  });

  it("handles end-of-year and leap-day boundaries", () => {
    expect(addDaysISO("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysISO("2028-02-28", 1)).toBe("2028-02-29"); // 2028 is a leap year
    expect(addDaysISO("2027-02-28", 1)).toBe("2027-03-01"); // 2027 is not
  });
});

describe("weekLabel", () => {
  it("includes the day of month", () => {
    expect(weekLabel("2026-07-24")).toContain("24");
  });

  it("includes the month abbreviation", () => {
    expect(weekLabel("2026-07-24")).toMatch(/Jul/);
  });

  it("differs for different weeks", () => {
    expect(weekLabel("2026-07-24")).not.toBe(weekLabel("2026-08-07"));
  });
});
