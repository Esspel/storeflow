export type SmdScanUnit = "dfp" | "kfp";
export type SmdScanTotals = Record<SmdScanUnit, number>;
export type SmdScanAction = "add" | "set";

export function getKfpPerDfp(unitQuantity: string): number | null {
  const match = unitQuantity.match(/(\d+(?:[.,]\d+)?)\s*KFP/i);
  if (!match) return null;

  const quantity = Number(match[1].replace(",", "."));
  return Number.isFinite(quantity) && quantity > 0 ? quantity : null;
}

export function applySmdScanCount(
  totals: SmdScanTotals,
  unit: SmdScanUnit,
  action: SmdScanAction,
  quantity: number,
): SmdScanTotals {
  if (!Number.isInteger(quantity) || quantity < 0 || (action === "add" && quantity === 0)) {
    throw new Error("Ange ett giltigt heltal. Antalet att lägga till måste vara större än noll.");
  }

  return {
    ...totals,
    [unit]: action === "add" ? totals[unit] + quantity : quantity,
  };
}
