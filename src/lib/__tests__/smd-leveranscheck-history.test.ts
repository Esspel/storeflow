import { describe, expect, it } from "vitest";
import { summarizeSmdDeliveryHistory } from "../smd-leveranscheck-history";

describe("summarizeSmdDeliveryHistory", () => {
  it("compares confirmed scans against SMD quantities and groups totals by article", () => {
    const { deliveries, articles } = summarizeSmdDeliveryHistory(
      [
        {
          orderId: "order-1",
          externalOrderID: "1001",
          orderDate: "2026-12-20",
          orderStatus: "Completed",
          orderRows: [
            {
              name: "Artikel A",
              articleNumber: "A1",
              unitQuantity: "Säljes i DFP (10KFP)",
              deliveredAmount: 2,
              notDelivered: false,
            },
          ],
        },
      ],
      [
        {
          order_id: "order-1",
          article_number: "A1",
          scanned_dfp: 2,
          scanned_kfp: 10,
        },
      ],
    );

    expect(deliveries[0]).toMatchObject({
      expectedDfp: 2,
      actualComparableDfpEquivalent: 2,
      scannedDfp: 1,
      scannedKfp: 10,
      outcome: "Stämmer",
    });
    expect(articles[0]).toMatchObject({
      articleNumber: "A1",
      deliveryCount: 1,
      expectedDfp: 2,
      actualComparableDfpEquivalent: 2,
      differenceDfp: 0,
    });
  });

  it("keeps missing scans and unknown KFP conversion distinct from real discrepancies", () => {
    const { deliveries } = summarizeSmdDeliveryHistory(
      [
        {
          orderId: "order-2",
          externalOrderID: "1002",
          orderDate: "2026-12-21",
          orderStatus: "Completed",
          orderRows: [
            {
              name: "Ej skannad",
              articleNumber: "A2",
              unitQuantity: "",
              deliveredAmount: 1,
              notDelivered: false,
            },
            {
              name: "Okänd kvot",
              articleNumber: "A3",
              unitQuantity: "",
              deliveredAmount: 1,
              notDelivered: false,
            },
          ],
        },
      ],
      [
        {
          order_id: "order-2",
          article_number: "A3",
          scanned_dfp: 0,
          scanned_kfp: 1,
        },
      ],
    );

    expect(deliveries[0]).toMatchObject({
      discrepancyCount: 0,
      unverifiedCount: 1,
      uncomparableCount: 1,
      outcome: "Omräkning saknas",
    });
    expect(deliveries[0].lines.map((line) => line.status)).toEqual([
      "Ej kontrollerad",
      "Omräkning saknas",
    ]);
  });

  it("flags over-delivery against rows SMD marked as not delivered", () => {
    const { deliveries } = summarizeSmdDeliveryHistory(
      [
        {
          orderId: "order-3",
          externalOrderID: "1003",
          orderDate: "2026-12-22",
          orderStatus: "Completed",
          orderRows: [
            {
              name: "Inte levererad",
              articleNumber: "A4",
              unitQuantity: "",
              deliveredAmount: 0,
              notDelivered: true,
            },
            {
              name: "Inte levererad KFP",
              articleNumber: "A5",
              unitQuantity: "",
              deliveredAmount: 0,
              notDelivered: true,
            },
          ],
        },
      ],
      [
        {
          order_id: "order-3",
          article_number: "A4",
          scanned_dfp: 1,
          scanned_kfp: 0,
        },
        {
          order_id: "order-3",
          article_number: "A5",
          scanned_dfp: 0,
          scanned_kfp: 1,
        },
      ],
    );

    expect(deliveries[0]).toMatchObject({
      discrepancyCount: 2,
      outcome: "Avvikelse",
    });
    expect(deliveries[0].lines[0].status).toBe("Hittad trots ej levererad enligt SMD");
    expect(deliveries[0].lines[1].isDiscrepancy).toBe(true);
  });

  it("preserves individual over- and under-deliveries when article totals cancel out", () => {
    const orders = ["order-4", "order-5"].map((orderId) => ({
      orderId,
      externalOrderID: orderId,
      orderDate: "2026-12-23",
      orderStatus: "Completed",
      orderRows: [
        {
          name: "Artikel B",
          articleNumber: "B1",
          unitQuantity: "",
          deliveredAmount: 1,
          notDelivered: false,
        },
      ],
    }));
    const { articles } = summarizeSmdDeliveryHistory(orders, [
      { order_id: "order-4", article_number: "B1", scanned_dfp: 0, scanned_kfp: 0 },
      { order_id: "order-5", article_number: "B1", scanned_dfp: 2, scanned_kfp: 0 },
    ]);

    expect(articles[0]).toMatchObject({
      deliveryCount: 2,
      expectedDfp: 2,
      expectedComparableDfp: 2,
      actualComparableDfpEquivalent: 2,
      differenceDfp: 0,
      varianceMagnitudeDfp: 2,
      discrepancyCount: 2,
    });
  });
});
