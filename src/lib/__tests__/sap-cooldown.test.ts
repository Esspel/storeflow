import { describe, expect, it } from "vitest";

import { isSapCooldownExpired } from "../sap-cooldown";

describe("isSapCooldownExpired", () => {
  const now = Date.parse("2026-12-18T09:00:00.000Z");

  it("allows checks with no cooldown or an expired cooldown", () => {
    expect(isSapCooldownExpired(null, now)).toBe(true);
    expect(isSapCooldownExpired("2026-12-18T08:59:59.000Z", now)).toBe(true);
  });

  it("blocks checks while the cooldown is still active", () => {
    expect(isSapCooldownExpired("2026-12-18T09:00:01.000Z", now)).toBe(false);
  });

  it("treats an invalid timestamp as eligible for retry", () => {
    expect(isSapCooldownExpired("not-a-date", now)).toBe(true);
  });
});
