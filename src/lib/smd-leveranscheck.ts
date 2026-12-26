export type SmdScanUnit = "dfp" | "kfp";
export type SmdScanTotals = Record<SmdScanUnit, number>;
export type SmdScanAction = "add" | "set";

export function getSmdDeliveryStatus({
  notDelivered,
  expectedDfp,
  scannedDfp,
  scannedKfp,
  kfpPerDfp,
}: {
  notDelivered: boolean;
  expectedDfp: number | null;
  scannedDfp: number;
  scannedKfp: number;
  kfpPerDfp: number | null;
}): string {
  const hasScans = scannedDfp > 0 || scannedKfp > 0;
  if (notDelivered) {
    return hasScans ? "Avvikelse: hittad trots ej levererad" : "Ej levererad enligt SMD";
  }
  if (!hasScans) return "Ej skannad";
  if (expectedDfp === null) return "Kan inte jämföra mängden";
  if (scannedKfp > 0 && !kfpPerDfp) return "Omräkning saknas";

  const difference = expectedDfp - scannedDfp;
  if (Math.abs(difference) < 0.01) return "Stämmer";
  if (difference > 0) return `Kvar att skanna: ${difference.toFixed(2)}`;
  return `Överskott: ${Math.abs(difference).toFixed(2)}`;
}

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
