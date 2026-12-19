export type StatisticsPeriod =
  | "thisMonth"
  | "lastMonth"
  | "thisQuarter"
  | "ytd"
  | "all"
  | "last30"
  | "last12"
  | "week"
  | "custom";

export type StatisticsPeriodBucket = {
  month: string;
  value: number;
  count: number;
};

export function getStatisticsPeriodRange(
  period: StatisticsPeriod,
  now: Date,
  customFrom: string,
  customTo: string,
): { start: Date; end: Date } {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (period === "thisMonth") {
    return {
      start: new Date(now.getFullYear(), now.getMonth(), 1),
      end: tomorrow,
    };
  }
  if (period === "lastMonth") {
    return {
      start: new Date(now.getFullYear(), now.getMonth() - 1, 1),
      end: new Date(now.getFullYear(), now.getMonth(), 1),
    };
  }
  if (period === "thisQuarter") {
    const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3;
    return {
      start: new Date(now.getFullYear(), quarterStartMonth, 1),
      end: tomorrow,
    };
  }
  if (period === "ytd") {
    return { start: new Date(now.getFullYear(), 0, 1), end: tomorrow };
  }
  if (period === "last30") {
    return {
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29),
      end: tomorrow,
    };
  }
  if (period === "last12") {
    return {
      start: new Date(now.getFullYear(), now.getMonth() - 11, 1),
      end: tomorrow,
    };
  }
  if (period === "week") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    return { start, end: tomorrow };
  }
  if (period === "custom") {
    const [fromYear, fromMonth, fromDay] = customFrom.split("-").map(Number);
    const [toYear, toMonth, toDay] = customTo.split("-").map(Number);
    const start =
      fromYear && fromMonth && fromDay
        ? new Date(fromYear, fromMonth - 1, fromDay)
        : new Date(now.getFullYear(), 0, 1);
    const end = toYear && toMonth && toDay ? new Date(toYear, toMonth - 1, toDay + 1) : tomorrow;
    return { start, end };
  }
  return { start: new Date(2020, 0, 1), end: tomorrow };
}

export function getStatisticsPeriodLabel(period: StatisticsPeriod): string {
  switch (period) {
    case "thisMonth":
      return "Den här månaden";
    case "lastMonth":
      return "Föregående månad";
    case "thisQuarter":
      return "Det här kvartalet";
    case "ytd":
      return "Hittills i år";
    case "all":
      return "Alla tider";
    case "last30":
      return "Senaste 30 dagarna";
    case "last12":
      return "Senaste 12 månaderna";
    case "week":
      return "Denna vecka";
    case "custom":
      return "Anpassad period";
  }
}

export function aggregateStatisticsByPeriod<T extends { created_at: string; status: string }>(
  rows: T[],
  period: StatisticsPeriod,
  range: { start: Date; end: Date },
  getApprovedValue: (row: T) => number,
): StatisticsPeriodBucket[] {
  const timestampedRows = rows
    .map((row) => ({ row, date: new Date(row.created_at) }))
    .filter(({ date }) => Number.isFinite(date.getTime()));
  const dailyBuckets =
    period === "thisMonth" || period === "lastMonth" || period === "last30" || period === "week";
  const buckets: StatisticsPeriodBucket[] = [];

  if (dailyBuckets) {
    for (
      let start = new Date(range.start);
      start < range.end;
      start = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
    ) {
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
      const bucketRows = timestampedRows.filter(
        ({ date }) => date >= start && date < end && date >= range.start && date < range.end,
      );
      buckets.push({
        month: start.toLocaleDateString("sv-SE", { day: "numeric", month: "short" }),
        value: bucketRows.reduce(
          (sum, { row }) => sum + (row.status === "Löst" ? getApprovedValue(row) : 0),
          0,
        ),
        count: bucketRows.length,
      });
    }
    return buckets;
  }

  for (
    let monthStart = new Date(range.start.getFullYear(), range.start.getMonth(), 1);
    monthStart < range.end;
    monthStart = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1)
  ) {
    const nextMonthStart = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1);
    const bucketStart = monthStart < range.start ? range.start : monthStart;
    const bucketEnd = nextMonthStart > range.end ? range.end : nextMonthStart;
    const bucketRows = timestampedRows.filter(
      ({ date }) => date >= bucketStart && date < bucketEnd,
    );
    buckets.push({
      month: monthStart.toLocaleDateString("sv-SE", { month: "short", year: "numeric" }),
      value: bucketRows.reduce(
        (sum, { row }) => sum + (row.status === "Löst" ? getApprovedValue(row) : 0),
        0,
      ),
      count: bucketRows.length,
    });
  }

  return buckets;
}
