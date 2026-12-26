import { getKfpPerDfp } from "./smd-leveranscheck";

export type SmdHistoryOrderRow = {
  name: string;
  articleNumber: string;
  unitQuantity: string;
  deliveredAmount: number | null;
  notDelivered: boolean;
};

export type SmdHistoryOrder = {
  orderId: string;
  externalOrderID: string;
  orderDate: string;
  orderStatus: string;
  orderRows: SmdHistoryOrderRow[];
};

export type SmdHistoryCheck = {
  order_id: string;
  article_number: string;
  scanned_dfp: number | string | null;
  scanned_kfp: number | string | null;
};

export type SmdHistoryLine = {
  orderId: string;
  externalOrderID: string;
  orderDate: string;
  articleNumber: string;
  articleName: string;
  expectedDfp: number | null;
  scannedDfp: number;
  scannedKfp: number;
  scannedDfpEquivalent: number;
  differenceDfp: number | null;
  status: string;
  hasCheck: boolean;
  isDiscrepancy: boolean;
  isUnverified: boolean;
  isUncomparable: boolean;
  isMissingExpected: boolean;
};

export type SmdHistoryDelivery = {
  order: SmdHistoryOrder;
  lines: SmdHistoryLine[];
  expectedDfp: number;
  expectedComparableDfp: number;
  expectedUnknownCount: number;
  actualComparableDfpEquivalent: number;
  scannedDfp: number;
  scannedKfp: number;
  discrepancyCount: number;
  varianceMagnitudeDfp: number;
  unverifiedCount: number;
  uncomparableCount: number;
  checkedLineCount: number;
  outcome: string;
};

export type SmdHistoryArticle = {
  articleNumber: string;
  name: string;
  deliveryCount: number;
  expectedDfp: number;
  expectedComparableDfp: number;
  expectedUnknownCount: number;
  actualComparableDfpEquivalent: number;
  scannedDfp: number;
  scannedKfp: number;
  differenceDfp: number;
  varianceMagnitudeDfp: number;
  discrepancyCount: number;
  unverifiedCount: number;
  uncomparableCount: number;
};

function numericValue(value: number | string | null | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function historyKey(orderId: string, articleNumber: string): string {
  return `${orderId}\u0000${articleNumber}`;
}

export function summarizeSmdDeliveryHistory(
  orders: SmdHistoryOrder[],
  checks: SmdHistoryCheck[],
): { deliveries: SmdHistoryDelivery[]; articles: SmdHistoryArticle[] } {
  const checksByRow = new Map(
    checks.map((check) => [historyKey(check.order_id, check.article_number), check]),
  );
  const articleSummaries = new Map<string, SmdHistoryArticle>();

  const deliveries = orders.map((order): SmdHistoryDelivery => {
    const lines = order.orderRows.map((row): SmdHistoryLine => {
      const check = checksByRow.get(historyKey(order.orderId, row.articleNumber));
      const hasCheck = check !== undefined;
      const scannedDfpEquivalent = hasCheck ? numericValue(check.scanned_dfp) : 0;
      const scannedKfp = hasCheck ? numericValue(check.scanned_kfp) : 0;
      const kfpPerDfp = getKfpPerDfp(row.unitQuantity);
      const convertedKfp = kfpPerDfp ? scannedKfp / kfpPerDfp : 0;
      const scannedDfp = Math.max(0, scannedDfpEquivalent - convertedKfp);
      const expectedDfp = row.notDelivered ? 0 : row.deliveredAmount;
      const isUncomparable = hasCheck && scannedKfp > 0 && kfpPerDfp === null;
      const isCompared = hasCheck && expectedDfp !== null && !isUncomparable;
      const differenceDfp = isCompared ? scannedDfpEquivalent - expectedDfp : null;
      const hasScannedUnits = scannedDfpEquivalent > 0 || scannedKfp > 0;
      const isDiscrepancy =
        (differenceDfp !== null && Math.abs(differenceDfp) >= 0.01) ||
        (row.notDelivered && hasScannedUnits);
      const isUnverified =
        !hasCheck && !row.notDelivered && expectedDfp !== null && expectedDfp > 0;

      let status: string;
      if (isUncomparable) {
        status = "Omräkning saknas";
      } else if (row.notDelivered && hasScannedUnits) {
        status = "Hittad trots ej levererad enligt SMD";
      } else if (!hasCheck && row.notDelivered) {
        status = "Ej levererad enligt SMD";
      } else if (!hasCheck && expectedDfp !== null && expectedDfp > 0) {
        status = "Ej kontrollerad";
      } else if (!hasCheck && expectedDfp === null) {
        status = "Uppgift saknas";
      } else if (!hasCheck) {
        status = "Ingen skanning registrerad";
      } else if (expectedDfp === null) {
        status = "Kan inte jämföra mängden";
      } else if (differenceDfp !== null && differenceDfp < -0.01) {
        status = `Kvar att skanna: ${Math.abs(differenceDfp).toFixed(2)} DFP`;
      } else if (differenceDfp !== null && differenceDfp > 0.01) {
        status = `Överskott: ${differenceDfp.toFixed(2)} DFP`;
      } else {
        status = "Stämmer";
      }

      return {
        orderId: order.orderId,
        externalOrderID: order.externalOrderID,
        orderDate: order.orderDate,
        articleNumber: row.articleNumber,
        articleName: row.name,
        expectedDfp,
        scannedDfp,
        scannedKfp,
        scannedDfpEquivalent,
        differenceDfp,
        status,
        hasCheck,
        isDiscrepancy,
        isUnverified,
        isUncomparable,
        isMissingExpected: expectedDfp === null,
      };
    });

    const expectedLines = lines.filter((line) => line.expectedDfp !== null);
    const comparedLines = lines.filter((line) => line.differenceDfp !== null);
    const discrepancyCount = lines.filter((line) => line.isDiscrepancy).length;
    const unverifiedCount = lines.filter((line) => line.isUnverified).length;
    const uncomparableCount = lines.filter((line) => line.isUncomparable).length;
    const checkedLineCount = lines.filter((line) => line.hasCheck).length;

    let outcome: string;
    if (discrepancyCount > 0) {
      outcome = "Avvikelse";
    } else if (uncomparableCount > 0) {
      outcome = "Omräkning saknas";
    } else if (unverifiedCount > 0) {
      outcome = checkedLineCount > 0 ? "Pågår" : "Ej kontrollerad";
    } else if (checkedLineCount > 0) {
      outcome = "Stämmer";
    } else {
      outcome = "Ingen avvikelse registrerad";
    }

    const delivery: SmdHistoryDelivery = {
      order,
      lines,
      expectedDfp: expectedLines.reduce((sum, line) => sum + (line.expectedDfp ?? 0), 0),
      expectedComparableDfp: comparedLines.reduce((sum, line) => sum + (line.expectedDfp ?? 0), 0),
      expectedUnknownCount: lines.length - expectedLines.length,
      actualComparableDfpEquivalent: comparedLines.reduce(
        (sum, line) => sum + line.scannedDfpEquivalent,
        0,
      ),
      scannedDfp: lines.reduce((sum, line) => sum + line.scannedDfp, 0),
      scannedKfp: lines.reduce((sum, line) => sum + line.scannedKfp, 0),
      discrepancyCount,
      varianceMagnitudeDfp: comparedLines.reduce(
        (sum, line) => sum + Math.abs(line.differenceDfp ?? 0),
        0,
      ),
      unverifiedCount,
      uncomparableCount,
      checkedLineCount,
      outcome,
    };

    for (const line of lines) {
      const article =
        articleSummaries.get(line.articleNumber) ??
        ({
          articleNumber: line.articleNumber,
          name: line.articleName,
          deliveryCount: 0,
          expectedDfp: 0,
          expectedComparableDfp: 0,
          expectedUnknownCount: 0,
          actualComparableDfpEquivalent: 0,
          scannedDfp: 0,
          scannedKfp: 0,
          differenceDfp: 0,
          varianceMagnitudeDfp: 0,
          discrepancyCount: 0,
          unverifiedCount: 0,
          uncomparableCount: 0,
        } satisfies SmdHistoryArticle);

      article.deliveryCount += 1;
      if (line.expectedDfp === null) article.expectedUnknownCount += 1;
      else article.expectedDfp += line.expectedDfp;
      if (line.differenceDfp !== null) {
        article.actualComparableDfpEquivalent += line.scannedDfpEquivalent;
        article.expectedComparableDfp += line.expectedDfp ?? 0;
        article.differenceDfp += line.differenceDfp;
        article.varianceMagnitudeDfp += Math.abs(line.differenceDfp);
      }
      if (line.isDiscrepancy) article.discrepancyCount += 1;
      article.scannedDfp += line.scannedDfp;
      article.scannedKfp += line.scannedKfp;
      if (line.isUnverified) article.unverifiedCount += 1;
      if (line.isUncomparable) article.uncomparableCount += 1;
      articleSummaries.set(line.articleNumber, article);
    }

    return delivery;
  });

  return { deliveries, articles: [...articleSummaries.values()] };
}
