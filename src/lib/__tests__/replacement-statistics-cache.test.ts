import { describe, expect, it } from "vitest";

import {
  mergeReplacementStatisticsRows,
  type ReplacementStatisticsTableCache,
} from "../replacement-statistics-cache";

describe("mergeReplacementStatisticsRows", () => {
  it("replaces updated rows and adds new rows without dropping unchanged rows", () => {
    const cached: ReplacementStatisticsTableCache = {
      signature: { count: 2, updatedAt: "2026-01-01T00:00:00Z", id: "row-2" },
      data: [
        { id: "row-1", status: "Open" },
        { id: "row-2", status: "Open" },
      ],
    };

    const result = mergeReplacementStatisticsRows(
      cached,
      [
        { id: "row-2", status: "Resolved" },
        { id: "row-3", status: "Open" },
      ],
      { count: 3, updatedAt: "2026-01-02T00:00:00Z", id: "row-3" },
    );

    expect(result?.data).toEqual([
      { id: "row-1", status: "Open" },
      { id: "row-2", status: "Resolved" },
      { id: "row-3", status: "Open" },
    ]);
  });

  it("signals a full refresh when rows were deleted", () => {
    const cached: ReplacementStatisticsTableCache = {
      signature: { count: 2, updatedAt: "2026-01-01T00:00:00Z", id: "row-2" },
      data: [{ id: "row-1" }, { id: "row-2" }],
    };

    expect(
      mergeReplacementStatisticsRows(cached, [], {
        count: 1,
        updatedAt: "2026-01-01T00:00:00Z",
        id: "row-2",
      }),
    ).toBeNull();
  });
});
