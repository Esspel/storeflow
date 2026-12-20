import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildSapDeliveryNotesUrl,
  fetchSapDeliveryNotes,
  parseSapDateOnly,
  parseSapDeliveryNotesPage,
  resolveSapDeliveryNotesNextUrl,
  SapDeliveryNoteFetchError,
} from "../sap-proxy";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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

describe("SAP delivery-note response handling", () => {
  it("parses SAP date values as date-only strings", () => {
    const sapDate = `/Date(${new Date("2026-06-01T00:00:00.000Z").getTime()})/`;
    expect(parseSapDateOnly(sapDate)).toBe("2026-06-01");
    expect(parseSapDateOnly("not a date")).toBeNull();
  });

  it("extracts OData continuation links and rejects links outside the SAP service", () => {
    const page = parseSapDeliveryNotesPage(
      JSON.stringify({
        d: {
          results: [{ article: "123" }],
          __next: "?$skiptoken=next-page",
        },
      }),
    );

    expect(page.rows).toEqual([{ article: "123" }]);
    expect(page.nextLink).toBe("?$skiptoken=next-page");
    expect(() =>
      resolveSapDeliveryNotesNextUrl(
        "https://example.com/steal",
        "https://s4r.sap.coop.se/sap/opu/odata/sap/ZUI_DELIVERY_NOTE_U_02/Set",
      ),
    ).toThrow("utanför följesedelstjänsten");
  });

  it("resolves service-relative continuation links from the service root", () => {
    const entityPath =
      "ZC_DELIVERY_NOTE(p_receivingStore='1452',p_deliveryDate=datetime'2026-06-01T00:00:00',p_deliveryDatet=datetime'2026-06-04T00:00:00')";
    const currentUrl = `https://s4r.sap.coop.se/sap/opu/odata/sap/ZUI_DELIVERY_NOTE_U_02/${entityPath}/Set?$format=json`;
    const nextUrl = resolveSapDeliveryNotesNextUrl(`${entityPath}/Set?$skiptoken=100`, currentUrl);
    const parsedUrl = new URL(nextUrl);

    expect(parsedUrl.pathname.match(/\/ZC_DELIVERY_NOTE\(/g)).toHaveLength(1);
    expect(parsedUrl.pathname.endsWith("/Set")).toBe(true);
    expect(parsedUrl.searchParams.get("$skiptoken")).toBe("100");
  });

  it("follows continuation links beyond SAP's first 100 rows", async () => {
    const sapDate = `/Date(${new Date("2026-06-01T00:00:00.000Z").getTime()})/`;
    const pageResponses = [
      JSON.stringify({
        d: {
          results: Array.from({ length: 100 }, (_, index) => ({
            article: String(index),
            deliveryDate: sapDate,
            bestBeforeDate: sapDate,
          })),
          __next: "?$format=json&sap-client=100&$skiptoken=page-2",
        },
      }),
      JSON.stringify({
        d: {
          results: [
            { article: "100", deliveryDate: sapDate, bestBeforeDate: sapDate },
            { article: "101", deliveryDate: sapDate, bestBeforeDate: sapDate },
          ],
        },
      }),
    ];
    const requestedUrls: string[] = [];
    const runtime = {
      sendMessage: (
        _extensionId: string,
        message: unknown,
        callback?: (response: unknown) => void,
      ) => {
        requestedUrls.push((message as { url: string }).url);
        callback?.({
          success: true,
          status: 200,
          data: pageResponses.shift(),
        });
      },
    };
    vi.stubGlobal("window", { chrome: { runtime } });
    vi.stubGlobal("chrome", { runtime });

    const rows = await fetchSapDeliveryNotes("1452", {
      receivingStore: "1452",
      deliveryDate: "2026-06-01",
      deliveryDatet: "2026-06-04",
    });

    expect(rows).toHaveLength(102);
    expect(rows[0].leveransdag).toBe("2026-06-01");
    expect(rows[0].bastForeDatum).toBe("2026-06-01");
    expect(requestedUrls).toHaveLength(2);
    expect(new URL(requestedUrls[1]).searchParams.get("$skiptoken")).toBe("page-2");
  });

  it("includes the failed continuation URL and SAP error response in fetch errors", async () => {
    const errorResponse = JSON.stringify({
      error: {
        message: { value: "Resource not found at URI segment 'Set'" },
      },
    });
    const pageResponses = [
      JSON.stringify({
        d: {
          results: [{ article: "123" }],
          __next: "?$skiptoken=page-2",
        },
      }),
      errorResponse,
    ];
    const requestedUrls: string[] = [];
    const runtime = {
      sendMessage: (
        _extensionId: string,
        message: unknown,
        callback?: (response: unknown) => void,
      ) => {
        requestedUrls.push((message as { url: string }).url);
        callback?.({
          success: true,
          status: requestedUrls.length === 2 ? 404 : 200,
          data: pageResponses.shift(),
        });
      },
    };
    vi.stubGlobal("window", { chrome: { runtime } });
    vi.stubGlobal("chrome", { runtime });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const error = await fetchSapDeliveryNotes("1452", {
      receivingStore: "1452",
      deliveryDate: "2026-06-01",
      deliveryDatet: "2026-06-04",
    }).then(
      () => null,
      (fetchError: unknown) => fetchError,
    );

    expect(error).toBeInstanceOf(SapDeliveryNoteFetchError);
    if (!(error instanceof SapDeliveryNoteFetchError)) {
      throw new Error("Expected a SAP delivery-note fetch error");
    }

    expect(error.message).toBe("Resource not found at URI segment 'Set'");
    expect(error).toMatchObject({
      requestUrl: requestedUrls[1],
      responseDetails: errorResponse,
      status: 404,
    });
    expect(new URL(requestedUrls[1]).searchParams.get("$skiptoken")).toBe("page-2");
  });
});
