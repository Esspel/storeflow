import { describe, expect, it } from "vitest";
import {
  aggregateStatisticsByPeriod,
  getStatisticsPeriodRange,
} from "../replacement-statistics-period";

describe("getStatisticsPeriodRange", () => {
  it("uses separate, exclusive bounds for the selected month and year", () => {
    const now = new Date(2026, 4, 17, 15, 30);

    expect(getStatisticsPeriodRange("thisMonth", now, "", "")).toEqual({
      start: new Date(2026, 4, 1),
      end: new Date(2026, 4, 18),
    });
    expect(getStatisticsPeriodRange("ytd", now, "", "")).toEqual({
      start: new Date(2026, 0, 1),
      end: new Date(2026, 4, 18),
    });
  });

  it("returns the current week through today", () => {
    const range = getStatisticsPeriodRange("week", new Date(2026, 6, 9, 15), "", "");

    expect(range).toEqual({
      start: new Date(2026, 6, 5),
      end: new Date(2026, 6, 10),
    });
  });

  it("aggregates current periods by day and excludes future records", () => {
    const now = new Date(2026, 6, 9, 15);
    const range = getStatisticsPeriodRange("week", now, "", "");
    const buckets = aggregateStatisticsByPeriod(
      [
        { created_at: "2026-07-05T12:00:00", status: "Löst", amount: 25 },
        { created_at: "2026-07-09T12:00:00", status: "Granskas", amount: 10 },
        { created_at: "2026-07-10T12:00:00", status: "Löst", amount: 40 },
      ],
      "week",
      range,
      (row) => row.amount,
    );

    expect(buckets).toHaveLength(5);
    expect(buckets[0]).toMatchObject({ value: 25, count: 1 });
    expect(buckets[4]).toMatchObject({ value: 0, count: 1 });
  });

  it("keeps monthly buckets distinct across years", () => {
    const buckets = aggregateStatisticsByPeriod(
      [
        { created_at: "2025-01-15T12:00:00", status: "Löst", amount: 25 },
        { created_at: "2026-01-15T12:00:00", status: "Löst", amount: 40 },
      ],
      "custom",
      { start: new Date(2025, 0, 1), end: new Date(2026, 2, 1) },
      (row) => row.amount,
    );

    expect(buckets).toHaveLength(14);
    expect(buckets[0]).toMatchObject({ value: 25, count: 1 });
    expect(buckets[12]).toMatchObject({ value: 40, count: 1 });
    expect(buckets[0].month).not.toBe(buckets[12].month);
  });
});
