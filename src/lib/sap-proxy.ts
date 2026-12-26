/**
 * SAP Proxy Client - Browser bridge for Chrome Extension
 *
 * Detects if the "Intern Proxy Bridge" Chrome Extension is installed
 * and provides a fetch function that routes requests through it.
 *
 * This bypasses CORS, PNA (Private Network Access), and SameSite restrictions
 * when calling internal SAP systems (s4r.sap.coop.se).
 */

declare global {
  var chrome: {
    runtime?: {
      sendMessage: (
        extensionId: string,
        message: unknown,
        callback?: (response: unknown) => void,
      ) => void;
      lastError?: { message: string };
    };
  };
}

import { DeliveryNoteRow } from "./excel-parser";

const EXTENSION_ID = "jfbjoaknkhddpdaeockdoediigpepbpo";

export interface ProxyResponse {
  success: boolean;
  status?: number;
  data?: string;
  headers?: Record<string, string>;
  error?: string;
  unauthorized?: boolean;
}

interface SapProxyMessage {
  type: "PING" | "FETCH_INTERNAL";
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  referrer?: string;
}

interface SapProxyResponse {
  success: boolean;
  status?: string | number;
  data?: string;
  headers?: Record<string, string>;
  error?: string;
}

/**
 * Check if the Chrome Extension is installed and responding.
 * Sends a PING message and expects PONG response.
 */
export function checkExtensionInstalled(): Promise<boolean> {
  return new Promise((resolve) => {
    // Check if Chrome runtime is available
    if (!window.chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
      return resolve(false);
    }

    // Timeout så vi aldrig hänger för evigt om extensionen inte svarar
    const timer = setTimeout(() => resolve(false), 5000);

    chrome.runtime.sendMessage(
      EXTENSION_ID,
      { type: "PING" } as SapProxyMessage,
      (response: unknown) => {
        clearTimeout(timer);
        const resp = response as SapProxyResponse | undefined;
        if (chrome.runtime?.lastError) {
          // Extension svarade inte eller gav ett fel
          console.warn("[SAP Proxy] PING failed:", chrome.runtime.lastError.message);
          resolve(false);
        } else if (!resp || resp.status !== "PONG") {
          // Ogiltigt svar
          resolve(false);
        } else {
          resolve(true);
        }
      },
    );
  });
}

/**
 * Väntar tills Chrome Extension är installerad och redo att ta emot meddelanden.
 *
 * Skickar PING-meddelanden med exponential backoff tills extensionen svarar med
 * PONG, eller tills maxAttempts uppnås. Används innan batchar av artiklar skickas
 * så att extensionen hinner initiera innan den första frågan.
 */
export async function ensureExtensionReady(
  maxAttempts: number = 10,
  baseDelayMs: number = 500,
): Promise<boolean> {
  // Vänta några sekunder så att Chrome Extension hinner vakna
  await new Promise((resolve) => setTimeout(resolve, 3000));
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const ok = await checkExtensionInstalled();
    if (ok) {
      console.log("[SAP Proxy] Chrome Extension redo — tar emot artiklar");
      return true;
    }
    if (attempt < maxAttempts - 1) {
      const delay = Math.min(baseDelayMs * Math.pow(2, attempt), 5000);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return false;
}

const SAP_BASE_URL = "https://s4r.sap.coop.se";

/**
 * Hämta CSRF-token från SAP via initial GET-förfrågan.
 * SAP OData v2 kräver att man först skickar en GET-meddelande med
 * x-csrf-token: fetch-huvudet, och SAP svarar då med en x-csrf-token
 * header som ska användas i efterföljande POST-begäranden.
 */
export async function fetchCsrfToken(entityUrl: string): Promise<string | null> {
  const proxyResponse = await retryFetchViaProxy(entityUrl, "GET", {
    "x-csrf-token": "fetch",
    Accept: "application/json",
    "x-requested-with": "XMLHttpRequest",
  });

  if (!proxyResponse.success) {
    console.warn("[SAP Proxy] Kunna inte hämta CSRF-token, fortsätter utan");
    return null;
  }

  const headers = proxyResponse.headers || {};
  const match =
    headers["x-csrf-token"] ||
    headers["X-CSRF-TOKEN"] ||
    headers["X-Csrf-Token"] ||
    headers["x-csrf-token"];
  if (match) {
    const token = match.trim();
    if (token) {
      console.log("[SAP Proxy] CSRF-token hämtat:", token);
      return token;
    }
  }
  console.warn("[SAP Proxy] Hittade ingen x-csrf-token i GET-svar");
  return null;
}

/**
 * Fetch data through the Chrome Extension proxy.
 * Used for making requests to internal SAP systems.
 */
export function fetchViaProxy(
  url: string,
  method: string = "GET",
  headers: Record<string, string> = {},
  body?: string,
  referrer?: string,
): Promise<ProxyResponse> {
  return new Promise((resolve, reject) => {
    if (!window.chrome || !chrome.runtime) {
      return reject(new Error("Chrome Extension är inte installerat eller tillgängligt."));
    }

    // Timeout: extensionen kan servera långsamma SAP-anrop, men aldrig
    // hänga för evigt utan svar.
    const timer = setTimeout(() => {
      reject(new Error("Timeout: inget svar från extensionen inom 30 sekunder."));
    }, 30000);

    chrome.runtime.sendMessage(
      EXTENSION_ID,
      {
        type: "FETCH_INTERNAL",
        url: url,
        method: method,
        headers: headers,
        body,
        referrer,
      } as SapProxyMessage,
      (response: unknown) => {
        clearTimeout(timer);
        const resp = response as SapProxyResponse | undefined;
        if (chrome.runtime?.lastError) {
          const rawMsg = chrome.runtime.lastError.message;
          console.error("[SAP Proxy] Runtime error:", rawMsg);
          // Normalisera Chrome runtime-fel till kända transienta meddelanden
          // så att retryFetchViaProxy kan känna igen och retrya.
          const normalized =
            rawMsg.includes("Could not establish connection") ||
            rawMsg.includes("The message port closed") ||
            rawMsg.includes("Extension not found")
              ? "Runtime error"
              : rawMsg;
          return reject(new Error(normalized));
        }
        if (!resp) {
          console.error("[SAP Proxy] No response from extension");
          return reject(new Error("Inget svar från extensionen"));
        }
        if (resp.success) {
          const status =
            typeof resp.status === "number" ? resp.status : parseInt(String(resp.status), 10);
          resolve({
            success: true,
            status,
            data: resp.data,
            headers: resp.headers,
            unauthorized: status === 401,
          });
        } else {
          console.error("[SAP Proxy] Extension returned error:", resp.error);
          reject(new Error(resp.error || "Okänt fel vid hämtning via proxy"));
        }
      },
    );
  });
}

/**
 * Parse SAP OData date format (e.g., "/Date(1234567890000)/") to ISO string.
 */
export function parseSapDate(dateValue: string | null | undefined): string | null {
  if (!dateValue) return null;
  const match = dateValue.match(/Date\((-?\d+)(?:[+-]\d{4})?\)/);
  if (match) {
    const timestamp = Number(match[1]);
    if (!Number.isFinite(timestamp)) return null;
    const parsedDate = new Date(timestamp);
    return Number.isNaN(parsedDate.getTime()) ? null : parsedDate.toISOString();
  }
  const parsed = new Date(dateValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function parseSapDateOnly(dateValue: string | null | undefined): string | null {
  return parseSapDate(dateValue)?.slice(0, 10) ?? null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseSapDeliveryNotesPage(responseText: string): {
  rows: Record<string, unknown>[];
  nextLink: string | null;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(responseText);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Kunde inte tolka SAP-svaret som JSON: ${message}`, { cause: error });
  }

  const root = isRecord(parsed) ? parsed : null;
  const payload = root && isRecord(root.d) ? root.d : root;
  const rawRows = Array.isArray(parsed)
    ? parsed
    : (payload?.results ?? payload?.value ?? root?.results);

  if (!Array.isArray(rawRows) || !rawRows.every(isRecord)) {
    const sapMessage =
      root && isRecord(root.error) && isRecord(root.error.message)
        ? root.error.message.value
        : null;
    throw new Error(
      typeof sapMessage === "string"
        ? sapMessage
        : "SAP-svaret saknar en giltig lista med följesedelsrader.",
    );
  }

  const rawNextLink = payload?.__next ?? payload?.["@odata.nextLink"] ?? root?.["@odata.nextLink"];
  if (rawNextLink !== undefined && typeof rawNextLink !== "string") {
    throw new Error("SAP-svaret innehåller en ogiltig fortsättningslänk.");
  }

  return {
    rows: rawRows,
    nextLink: typeof rawNextLink === "string" && rawNextLink ? rawNextLink : null,
  };
}

export function resolveSapDeliveryNotesNextUrl(nextLink: string, currentUrl: string): string {
  const servicePath = "/sap/opu/odata/sap/ZUI_DELIVERY_NOTE_U_02/";
  const serviceRelative =
    !nextLink.startsWith("/") &&
    !nextLink.startsWith("?") &&
    (nextLink.startsWith("ZC_DELIVERY_NOTE(") || nextLink.startsWith("ZC_DELIVERY_NOTESet"));
  const baseUrl = serviceRelative ? new URL(servicePath, SAP_BASE_URL).toString() : currentUrl;
  const nextUrl = new URL(nextLink, baseUrl);
  if (nextUrl.origin !== SAP_BASE_URL || !nextUrl.pathname.startsWith(servicePath)) {
    throw new Error("SAP-svaret innehåller en fortsättningslänk utanför följesedelstjänsten.");
  }
  return nextUrl.toString();
}

export class SapDeliveryNoteFetchError extends Error {
  constructor(
    message: string,
    readonly requestUrl: string,
    readonly responseDetails: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "SapDeliveryNoteFetchError";
  }
}

function responseDiagnostic(value: string): string {
  const maxLength = 8000;
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength)}\n… (svaret avkortat; totalt ${value.length} tecken)`;
}

export interface SapProductData {
  ProductID: string;
  ProductName: string;
  MerchandiseCategory: string;
  MerchandiseCategoryName: string;
  RemainingShelfLifeInDays: string;
  Bnr: string;
  DeliveryDate: string | null;
  SalesPrice: string;
  GlobalTradeItemNumber: string;
}

/**
 * Fetch data through the Chrome Extension proxy with retry logic.
 *
 * The "Intern Proxy Bridge" Chrome Extension can be slow to warm up on
 * the first request after page load — the first 1-2 requests often fail
 * with a transient "unknown error" before the connection is established.
 * This wrapper retries transient failures with exponential backoff.
 *
 * Only transient errors (chrome.runtime errors, missing responses) are
 * retried. Proxy-reported application errors are NOT retried.
 */
export async function retryFetchViaProxy(
  url: string,
  method: string = "GET",
  headers: Record<string, string> = {},
  maxRetries: number = 3,
  baseDelayMs: number = 500,
  body?: string,
  referrer?: string,
): Promise<ProxyResponse> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fetchViaProxy(url, method, headers, body, referrer);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const isTransient =
        lastError.message.includes("Chrome Extension") ||
        lastError.message.includes("Runtime error") ||
        lastError.message.includes("Inget svar från extensionen") ||
        lastError.message.includes("Okänt fel vid hämtning via proxy") ||
        lastError.message.includes("Failed") ||
        lastError.message.includes("port") ||
        lastError.message.includes("connection") ||
        lastError.message.includes("Could not establish connection") ||
        lastError.message.includes("The message port closed");

      if (!isTransient || attempt === maxRetries) {
        console.error(
          "[SAP PROXY FAILURE — EXPLICIT] URL=" +
            url +
            " | ATTEMPT=" +
            (attempt + 1) +
            "/" +
            maxRetries +
            " | IS_TRANSIENT=" +
            isTransient +
            " | ERROR_MESSAGE=" +
            (lastError ? lastError.message : "NONE") +
            " | ERROR_TYPE=" +
            (lastError
              ? lastError.constructor
                ? lastError.constructor.name
                : "unknown"
              : "none") +
            " | FULL_ERROR_DETAIL=",
          {
            url: url,
            attempt: attempt + 1,
            maxRetries: maxRetries,
            error: lastError.message,
            isTransient: isTransient,
            timestamp: new Date().toISOString(),
          },
        );
        throw lastError;
      }

      const delayMs = baseDelayMs * Math.pow(2, attempt);
      console.warn(
        `[SAP Proxy] Retry ${attempt + 1}/${maxRetries} after ${delayMs}ms:`,
        lastError.message,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError ?? new Error("Okänt fel vid hämtning via proxy");
}

/**
 * Valda SAP-parametrar för hämtning av följesedlar. Radfilter som är ifyllda
 * skickas i $filter; tomma parametrar utelämnas.
 */
export interface SapDeliveryNoteParams {
  receivingStore: string;
  deliveryDate: string; // Startdatum (YYYY-MM-DD)
  deliveryDatet: string; // Slutdatum (YYYY-MM-DD)
  supplyingDC?: string | string[]; // t.ex. "ESKILSTUNA" eller "ENKÖPING"
  orderNumber?: string;
  lineItemOfOrderNo?: string;
  deliveryNumber?: string;
  deliveryLineitemNo?: string;
  palletNo?: string;
}

function odataStringLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Build the parameterized OData URL for the delivery-note entity.
 * The entity path accepts only its three declared parameter keys;
 * row-level filters belong in $filter on the Set navigation.
 */
export function buildSapDeliveryNotesUrl(params: SapDeliveryNoteParams): string {
  const keyPredicates = [
    `p_receivingStore=${odataStringLiteral(params.receivingStore)}`,
    `p_deliveryDate=datetime'${params.deliveryDate}T00:00:00'`,
    `p_deliveryDatet=datetime'${params.deliveryDatet}T00:00:00'`,
  ];

  const filters: string[] = [];
  const supplyingDCs = Array.isArray(params.supplyingDC)
    ? params.supplyingDC
    : params.supplyingDC
      ? [params.supplyingDC]
      : [];
  const dcFilters = supplyingDCs
    .map((dc) => dc.trim())
    .filter(Boolean)
    .map((dc) => `supplyingDC eq ${odataStringLiteral(dc)}`);
  if (dcFilters.length === 1) filters.push(dcFilters[0]);
  if (dcFilters.length > 1) filters.push(`(${dcFilters.join(" or ")})`);

  const optionalFilters: Array<[keyof SapDeliveryNoteParams, string]> = [
    ["orderNumber", "orderNumber"],
    ["lineItemOfOrderNo", "lineItemOfOrderNo"],
    ["deliveryNumber", "DeliveryNumber"],
    ["deliveryLineitemNo", "deliveryLineitemNo"],
    ["palletNo", "palletNo"],
  ];
  for (const [paramName, propertyName] of optionalFilters) {
    const value = params[paramName];
    if (typeof value === "string" && value.trim()) {
      filters.push(`${propertyName} eq ${odataStringLiteral(value.trim())}`);
    }
  }

  const query = new URLSearchParams({ $format: "json", "sap-client": "100" });
  if (filters.length > 0) query.set("$filter", filters.join(" and "));
  const entityPath = `/sap/opu/odata/sap/ZUI_DELIVERY_NOTE_U_02/ZC_DELIVERY_NOTE(${keyPredicates.join(",")})/Set`;
  return `${SAP_BASE_URL}${entityPath}?${query}`;
}

/**
 * Fetch delivery notes (följesedlar) från SAP via Chrome Extension-proxyn.
 *
 * Använder entitetsvägen via service-roten ZUI_DELIVERY_NOTE_U_02 med
 * ZC_DELIVERY_NOTE(...)/Set inuti. Endast de tre obligatoriska
 * parametrarna ingår i nyckelpredikatet; radfilter skickas med $filter.
 *
 * @param storeId - Store identifier (t.ex. "15225" mappar till butik 1452)
 * @param params - SAP-parametrar, endast ifyllda fält tas med i URL:en
 * @returns Array med leveransrader i DeliveryNoteRow-format, eller tom array vid fel
 */
export async function fetchSapDeliveryNotes(
  storeId: string,
  params: SapDeliveryNoteParams,
): Promise<DeliveryNoteRow[]> {
  const url = buildSapDeliveryNotesUrl({ ...params, receivingStore: storeId });
  let currentUrl = url;
  let responseDetails = "";
  let responseStatus: number | undefined;

  try {
    const rawRows: Record<string, unknown>[] = [];
    const visitedUrls = new Set<string>();
    let nextLinkFromSap: string | null = null;

    while (currentUrl) {
      if (visitedUrls.has(currentUrl)) {
        throw new Error("SAP-pagineringen upprepade samma fortsättningslänk.");
      }
      visitedUrls.add(currentUrl);
      responseDetails = nextLinkFromSap ? `SAP __next:\n${nextLinkFromSap}` : "";
      responseStatus = undefined;

      let proxyResponse: ProxyResponse;
      try {
        proxyResponse = await retryFetchViaProxy(currentUrl, "GET", {
          "x-csrf-token": "fetch",
          Accept: "application/json",
          "sap-cancel-on-close": "true",
          "sap-contextid-accept": "header",
          "Accept-Language": "sv",
          "X-Requested-With": "XMLHttpRequest",
        });
      } catch (error) {
        responseDetails = error instanceof Error ? error.message : String(error);
        throw error;
      }
      responseStatus = proxyResponse.status;
      responseDetails = proxyResponse.data ?? proxyResponse.error ?? "";

      if (!proxyResponse.success) {
        throw new Error(proxyResponse.error || "SAP delivery note fetch failed");
      }

      if (typeof proxyResponse.data !== "string") {
        throw new Error("No response data from SAP proxy");
      }

      const page = parseSapDeliveryNotesPage(proxyResponse.data);
      console.info("[SAP Delivery Note] Page received", {
        requestUrl: currentUrl,
        status: proxyResponse.status,
        rowCount: page.rows.length,
        nextLink: page.nextLink,
      });
      rawRows.push(...page.rows);
      nextLinkFromSap = page.nextLink;
      if (page.nextLink) {
        responseDetails = `SAP __next:\n${page.nextLink}`;
        currentUrl = resolveSapDeliveryNotesNextUrl(page.nextLink, currentUrl);
      } else {
        currentUrl = "";
      }
    }

    // Map SAP ZUI_DELIVERY_NOTESet fields to DeliveryNoteRow format
    const mappedRows: DeliveryNoteRow[] = rawRows.map((row) => ({
      // Leveransdag (YYYY-MM-DD) - maps from deliveryDate
      leveransdag: row.deliveryDate != null ? parseSapDateOnly(String(row.deliveryDate)) : null,

      // Pallnummer (null tillåts) - maps from palletNo
      pallnummer: String(row.palletNo ?? ""),

      // SAP Produkt-ID (heltal) - maps from article
      sapProduktId: row.article != null ? String(row.article) : "",

      // BNR (heltal, null tillåts) - maps from bnr
      bnr: row.bnr != null ? String(row.bnr) : "",

      // Produkt (trimmas, trailing whitespace) - maps from articleDescription
      produkt: String(row.articleDescription || "Okänd produkt"),

      // Varumärke (null tillåts) - maps from vendor (may be empty)
      varumärke: String(row.vendor || ""),

      // Innehåll - maps from descriptiveSize1 (e.g. "258 ST")
      innehåll: String(row.descriptiveSize1 || ""),

      // Beställningskvantitet - maps from orderQuantity
      beställningskvantitet: row.orderQuantity ? String(row.orderQuantity) : "",

      // Beställningsenhet - maps from orderUnit (e.g. "K01", "ST", "MIX")
      beställningsenhet: String(row.orderUnit || ""),

      // Enhetsomvandling - maps from SalesUnitsDeliveryUnit
      enhetsomvandling: String(row.SalesUnitsDeliveryUnit || "1"),

      // Levererad kvantitet - maps from deliveryQuantity
      levereradKvantitet: row.deliveryQuantity ? String(row.deliveryQuantity) : "",

      // Sann vikt(KG) - maps from true_weight
      sannViktKg: row.true_weight ? String(row.true_weight) : "",

      // Bäst-före-datum (YYYY-MM-DD, null tillåts) - maps from bestBeforeDate
      bastForeDatum:
        row.bestBeforeDate != null ? parseSapDateOnly(String(row.bestBeforeDate)) : null,

      // Leveransstatus - maps from deliveryStatus (e.g. "Levererad", "Se pallstatus")
      leveransstatus: String(row.deliveryStatus || "Levererad"),

      // Pris per Leveransenhet (SEK) (decimaltal) - maps from orderPricePerUnit
      prisPerLeveransenhet:
        row.orderPricePerUnit !== undefined && row.orderPricePerUnit !== null
          ? String(row.orderPricePerUnit)
          : "",

      // Totalpris(SEK) (decimaltal) - maps from totalPrice
      totalpris:
        row.totalPrice !== undefined && row.totalPrice !== null ? String(row.totalPrice) : "",

      // Kategori - maps from salesCategory (may be empty)
      kategori: String(row.salesCategory || ""),

      // Förväntad kvantitet (heltal) - maps from ExpectedQuantity
      förväntadKvantitet:
        row.ExpectedQuantity !== undefined && row.ExpectedQuantity !== null
          ? String(row.ExpectedQuantity)
          : "",

      // Orderrad (heltal) - maps from orderLine? Not directly available, use orderrad if present
      orderrad: String(row.lineItemOfOrderNo || ""),

      // Ordernummer (heltal, null tillåts) - maps from orderNumber
      ordernummer:
        row.orderNumber !== undefined && row.orderNumber !== null ? String(row.orderNumber) : "",

      // Leveransnummer (nummer/sträng, null tillåts) - maps from DeliveryNumber
      leveransnummer:
        row.DeliveryNumber !== undefined && row.DeliveryNumber !== null
          ? String(row.DeliveryNumber)
          : "",
    }));

    return mappedRows;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const error =
      err instanceof SapDeliveryNoteFetchError
        ? err
        : new SapDeliveryNoteFetchError(
            message,
            currentUrl || url,
            responseDiagnostic(responseDetails),
            responseStatus,
            { cause: err },
          );
    console.error("[SAP Delivery Note] Fetch failed", {
      requestUrl: error.requestUrl,
      status: error.status,
      response: error.responseDetails,
      error: error.message,
    });
    throw error;
  }
}
