/**
 * Convert Excel serial date (or text date, or Date) to ISO date string.
 *
 * Excel's 1900 date system: serial 1 = 1900-01-01. The system has a known bug
 * where it treats 1900 as a leap year, so we anchor to 1899-12-30 and add
 * `serial * 86_400_000` ms to get the correct UTC date.
 *
 * Text dates ("YYYY-MM-DD", optionally with time) are validated by component
 * round-trip instead of being coerced to a number (Number("2026-08-26") is
 * NaN and used to silently drop the date).
 *
 * Accepts number, string, Date, or null/undefined. Returns `YYYY-MM-DD` or
 * `null` for empty/invalid input.
 */
export function excelSerialToIsoDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  if (typeof value === "string") {
    const text = value.trim();
    const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (dateOnly) {
      const [, y, m, d] = dateOnly;
      const utc = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
      const valid =
        utc.getUTCFullYear() === Number(y) &&
        utc.getUTCMonth() === Number(m) - 1 &&
        utc.getUTCDate() === Number(d);
      return valid ? `${y}-${m}-${d}` : null;
    }
    const num = Number(text);
    if (!Number.isFinite(num) || num <= 0) return null;
    return serialToIso(num);
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    return serialToIso(value);
  }

  return null;
}

function serialToIso(num: number): string | null {
  const epoch = Date.UTC(1899, 11, 30);
  const d = new Date(epoch + num * 86_400_000);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}
