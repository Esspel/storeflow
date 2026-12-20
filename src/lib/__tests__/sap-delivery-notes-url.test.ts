import { describe, expect, it } from "vitest";
import { buildSapDeliveryNotesUrl } from "../sap-proxy";

describe("buildSapDeliveryNotesUrl", () => {
  it("uses only the declared parameter keys and filters multiple DCs on Set", () => {
    const url = new URL(
      buildSapDeliveryNotesUrl({
        receivingStore: "1452",
        deliveryDate: "2026-06-01",
        deliveryDatet: "2026-06-04",
        supplyingDC: ["ESKILSTUNA", "ENKÖPING"],
      }),
    );

    expect(url.pathname).toContain(
      "/ZC_DELIVERY_NOTE(p_receivingStore='1452',p_deliveryDate=datetime'2026-06-01T00:00:00',p_deliveryDatet=datetime'2026-06-04T00:00:00')/Set",
    );
    expect(url.searchParams.get("$filter")).toBe(
      "(supplyingDC eq 'ESKILSTUNA' or supplyingDC eq 'ENKÖPING')",
    );
  });

  it("keeps optional row filters out of the key predicate and escapes string literals", () => {
    const url = new URL(
      buildSapDeliveryNotesUrl({
        receivingStore: "1452",
        deliveryDate: "2026-06-01",
        deliveryDatet: "2026-06-04",
        lineItemOfOrderNo: "00010",
        orderNumber: "O'Brien",
        deliveryNumber: "12345",
        deliveryLineitemNo: "000001",
        palletNo: "PALLET-1",
      }),
    );

    expect(url.pathname.match(/ZC_DELIVERY_NOTE\((.*?)\)\/Set/)?.[1]).toBe(
      "p_receivingStore='1452',p_deliveryDate=datetime'2026-06-01T00:00:00',p_deliveryDatet=datetime'2026-06-04T00:00:00'",
    );
    expect(url.searchParams.get("$filter")).toBe(
      [
        "orderNumber eq 'O''Brien'",
        "lineItemOfOrderNo eq '00010'",
        "DeliveryNumber eq '12345'",
        "deliveryLineitemNo eq '000001'",
        "palletNo eq 'PALLET-1'",
      ].join(" and "),
    );
  });
});
