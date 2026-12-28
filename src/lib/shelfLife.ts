/**
 * Shelf life calculation and status utilities.
 * Used by the replacement check view and regression tests.
 */

export type ShelfLifeStatus =
  | "OK"
  | "Kräver ersättning"
  | "Datum saknas"
  | "Hållbarhet saknas"
  | "SAKNAS I SAP"
  | "Kan inte bedömas";

export interface ShelfLifeAssessment {
  remainingDays: number;
  requiredDays: number;
  status: "OK" | "Reklamation" | "Kan inte bedömas";
  percentageLeft: number;
}

export interface ShelfLifeRecord {
  id: string;
  sap_article_id: string;
  shelf_lifetime_days: number;
  expiry_date: string;
  arrival_date: string;
  compensation_price_ore: number;
  product_name: string;
  brand: string;
  category: string;
  created_at: string;
  updated_at: string;
  product_url: string | null;
  delivery_status: string;
  delivery_number: string | null;
  total_price: string | null;
  sap_data_missing: boolean;
  next_sap_check: string | null;
}

export interface FilterOptions {
  search?: string;
  statusFilter?: ShelfLifeStatus[];
  excludedCategories?: string[];
}

const DAYS_PER_MONTH = 30;
const LONG_SHELF_LIFE_THRESHOLD_DAYS = 18 * DAYS_PER_MONTH;
const LONG_SHELF_LIFE_MINIMUM_DAYS = 9 * DAYS_PER_MONTH;

/**
 * The stored shelf-life value is the minimum required at delivery. Total
 * shelf life is estimated as twice that value for the 18-month rule.
 */
export function isLongShelfLifeArticle(
  minimumShelfLifeAtDeliveryDays: number | null | undefined,
): boolean {
  return (
    typeof minimumShelfLifeAtDeliveryDays === "number" &&
    Number.isFinite(minimumShelfLifeAtDeliveryDays) &&
    minimumShelfLifeAtDeliveryDays * 2 > LONG_SHELF_LIFE_THRESHOLD_DAYS
  );
}

/**
 * Core shelf life status calculation using Coop's rules:
 * - Total shelf life is estimated as twice the minimum shelf life at delivery.
 * - Up to 18 months: require the minimum shelf life value.
 * - Over 18 months: require at least 9 months remaining.
 * - The delivery date counts as the first consumption day, so
 *   remainingDays is the raw day difference plus one.
 * If either date is missing, treats as Reklamation (for UI purposes).
 */
export function calculateShelfLifeStatus(
  deliveryDate: string | null | undefined,
  bestBeforeDate: string | null | undefined,
  minimumShelfLifeAtDeliveryDays: number,
): ShelfLifeAssessment {
  /**
   * Parses a date string into a UTC timestamp (ms).
   * Uses Date.UTC(y, mo, d) for YYYY-MM-DD strings so the result is
   * independent of the client's local time zone. Other formats (e.g.
   * ISO with time or "Date(xxx)") are parsed as before via new Date().
   */
  const parseDate = (dateStr: string | null | undefined): number | null => {
    if (dateStr == null || dateStr === "—" || String(dateStr).trim() === "") return null;
    // YYYY-MM-DD pure calendar date → deterministic UTC midnight
    const isoMatch = String(dateStr)
      .trim()
      .match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) {
      const [, y, mo, d] = isoMatch;
      const ts = Date.UTC(parseInt(y, 10), parseInt(mo, 10) - 1, parseInt(d, 10));
      return Number.isNaN(ts) ? null : ts;
    }
    if (String(dateStr).startsWith("Date(")) {
      const match = String(dateStr).match(/Date\((\d+)\)/);
      if (!match) return null;
      const timestamp = parseInt(match[1], 10);
      if (timestamp < 0 || timestamp > 86400000 * 365 * 100) return null;
      const d = new Date(timestamp);
      if (isNaN(d.getTime())) return null;
      return d.getTime();
    }
    const date = new Date(String(dateStr));
    if (isNaN(date.getTime())) return null;
    return date.getTime();
  };

  const deliveryMs = parseDate(deliveryDate);
  const bestBeforeMs = parseDate(bestBeforeDate);
  const requiredDays =
    minimumShelfLifeAtDeliveryDays <= 0
      ? 0
      : isLongShelfLifeArticle(minimumShelfLifeAtDeliveryDays)
        ? LONG_SHELF_LIFE_MINIMUM_DAYS
        : minimumShelfLifeAtDeliveryDays;

  if (deliveryMs === null || bestBeforeMs === null) {
    return {
      remainingDays: 0,
      requiredDays,
      status: "Reklamation",
      percentageLeft: 0,
    };
  }

  const msPerDay = 1000 * 60 * 60 * 24;
  // Coop rule: the delivery date counts as the first consumption day,
  // so add one to the raw day difference.
  const remainingDays = Math.floor((bestBeforeMs - deliveryMs) / msPerDay) + 1;

  return {
    remainingDays,
    requiredDays,
    status: remainingDays < requiredDays ? "Reklamation" : "OK",
    percentageLeft:
      minimumShelfLifeAtDeliveryDays > 0 ? remainingDays / (minimumShelfLifeAtDeliveryDays * 2) : 0,
  };
}

/**
 * Returns the human-readable status for a shelf life record.
 * Order matters: sap_data_missing === true → datum → shelf_lifetime → calculate.
 * sap_data_missing: null = not yet fetched, sap_data_missing: true = SAP answered but no data.
 */
export function getShelfLifeStatus(record: ShelfLifeRecord): ShelfLifeStatus {
  if (record.sap_data_missing === true) return "SAKNAS I SAP";
  if (!record.arrival_date || !record.expiry_date) return "Datum saknas";
  if (
    record.shelf_lifetime_days == null ||
    Number.isNaN(record.shelf_lifetime_days) ||
    record.shelf_lifetime_days <= 0
  ) {
    return "Hållbarhet saknas";
  }
  const assessment = calculateShelfLifeStatus(
    record.arrival_date,
    record.expiry_date,
    record.shelf_lifetime_days,
  );
  return assessment?.status === "Reklamation" ? "Kräver ersättning" : "OK";
}

/**
 * Filters shelf life records, INCLUDING those without expiry_date
 * (they show as "Datum saknas" / "SAKNAS I SAP").
 */
export function filterShelfLifeRecords(
  records: ShelfLifeRecord[],
  options: FilterOptions = {},
): ShelfLifeRecord[] {
  const search = (options.search ?? "").trim().toLocaleLowerCase("sv");
  const statusFilter = options.statusFilter ?? [];
  const excludedCategories = new Set(
    (options.excludedCategories ?? []).map((c) => c.toLocaleLowerCase("sv")),
  );

  return records.filter((record) => {
    const status = getShelfLifeStatus(record);

    // Always include records with missing dates (Datum saknas / SAKNAS I SAP)
    // Only apply expiry filter when we have a date but want to exclude
    if (!record.expiry_date && status !== "Datum saknas" && status !== "SAKNAS I SAP") {
      return false;
    }

    if (search) {
      const haystack = [
        record.sap_article_id,
        record.product_name,
        record.brand,
        String(record.shelf_lifetime_days ?? ""),
        record.expiry_date,
        record.arrival_date,
        status,
      ]
        .map((v) => String(v ?? ""))
        .join(" ")
        .toLocaleLowerCase("sv");
      if (!haystack.includes(search)) return false;
    }

    if (statusFilter.length > 0 && !statusFilter.includes(status)) return false;

    // SAKNAS I SAP records only visible when explicitly selected in status filter
    // (or when actively searching to locate a specific article)
    if (status === "SAKNAS I SAP" && !statusFilter.includes("SAKNAS I SAP") && !search) {
      return false;
    }

    const cat = record.category?.toLocaleLowerCase("sv") ?? "";
    if (excludedCategories.size > 0 && excludedCategories.has(cat)) return false;

    return true;
  });
}

/**
 * Normalizes a date string to YYYY-MM-DD format (date only, no time).
 * Strips time/timezone info from ISO timestamps like "2026-09-24T00:00:00.000Z".
 * Returns null for empty/invalid input.
 */
export function formatDateOnly(dateStr: string | null | undefined): string | null {
  if (dateStr == null) return null;
  const trimmed = String(dateStr).trim();
  if (!trimmed || trimmed === "—" || trimmed === "null") return null;
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

/**
 * Determines whether a record should be included in replacement generation.
 * Articles with missing data (sap_data_missing, no dates, no shelf life) are
 * EXCLUDED from replacement generation – they should be resolved manually
 * in "Hantera hållbarhetsdata" instead.
 *
 * A record is excluded if a reclamation already exists for the same store,
 * article, and delivery (matching by arrival_date OR delivery_number).
 * Status is not checked — any existing reclamation blocks replacement,
 * regardless of whether it is pending, resolved, or rejected.
 */
export function shouldIncludeInReplacement(
  record: ShelfLifeRecord,
  reclamations?: Array<{
    store_id?: string;
    sap_article_id: string;
    status: string;
    arrival_date?: string | null;
    delivery_number?: string | null;
  }>,
  currentStoreId?: string,
): boolean {
  if (record.sap_data_missing === true) return false;
  if (!record.arrival_date || !record.expiry_date) return false;
  if (
    record.shelf_lifetime_days == null ||
    Number.isNaN(record.shelf_lifetime_days) ||
    record.shelf_lifetime_days <= 0
  ) {
    return false;
  }
  const assessment = calculateShelfLifeStatus(
    record.arrival_date,
    record.expiry_date,
    record.shelf_lifetime_days,
  );
  if (assessment?.status !== "Reklamation") return false;

  // Exclude articles that already have a reclamation registered for the same
  // delivery (same sap_article_id + same arrival_date calendar date / delivery_number).
  // Status does not matter — any existing reclamation blocks a new one.
  if (reclamations?.length) {
    const hasReclamationForDelivery = reclamations.some((r) => {
      if (r.sap_article_id !== record.sap_article_id) return false;

      // Compare arrival_date by calendar date (YYYY-MM-DD), ignoring time/timezone differences
      let datesMatch = false;
      if (r.arrival_date && record.arrival_date) {
        const rDatePart = r.arrival_date.split("T")[0];
        const recDatePart = record.arrival_date.split("T")[0];
        datesMatch = rDatePart === recDatePart;
      }

      // Also match on delivery_number if available
      const numbersMatch =
        r.delivery_number !== null &&
        r.delivery_number !== undefined &&
        r.delivery_number === record.delivery_number;

      return datesMatch || numbersMatch;
    });
    if (hasReclamationForDelivery) {
      return false;
    }
  }

  return true;
}
