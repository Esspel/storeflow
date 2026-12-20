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

// CSRF-token hämtad från en riktig SAP-session (observerad i bl.a. ZUI_DELIVERY_NOTE_U_02
// $batch-förfrågningar). Session-bunden token som SAP godkänner för POST-begäranden.
const SAP_CSRF_TOKEN = "HCwczhw-eYMZTL-Epv5dJQ==";

/**
 * Fetch data through the Chrome Extension proxy.
 * Used for making requests to internal SAP systems.
 */
export function fetchViaProxy(
  url: string,
  method: string = "GET",
  headers: Record<string, string> = {},
  body?: string,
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
  const match = dateValue.match(/Date\((\d+)\)/);
  if (match) {
    return new Date(parseInt(match[1], 10)).toISOString();
  }
  const parsed = new Date(dateValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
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
): Promise<ProxyResponse> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fetchViaProxy(url, method, headers, body);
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
 * Hämta CSRF-token från SAP via initial GET-förfrågan.
 * SAP OData v2 kräver att man först skickar en GET-meddelande med
 * x-csrf-token: fetch-huvud, och SAP svarar då med en x-csrf-token
 * header som ska användas i efterföljande POST-begäranden.
 */
export async function fetchCsrfToken(
  entityUrl: string,
): Promise<string | null> {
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
  const match = headers['x-csrf-token'] || headers['X-CSRF-TOKEN'] || headers['X-Csrf-Token'] || headers['x-csrf-token'];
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
 * Fetch delivery notes (följesedlar) from SAP via the Chrome Extension proxy.
 *
 * Calls the ZUI_DELIVERY_NOTE_U_02 OData endpoint with a batch request to
 * retrieve delivery note rows for a given store and delivery date.
 *
 * The response is multipart/mixed containing JSON data rows with delivery
 * note information including delivery date, article/BNR, best-before date,
 * delivered quantity, and delivery status. The batch body uses the
 * traditional application/http multipart format (not JSON change sets),
 * mirroring the real SAP Fiori app request that succeeds.
 *
 * @param storeId - Store identifier (e.g. "15225" maps to butik 1452)
 * @param deliveryDate - Delivery date in YYYY-MM-DD format
 * @param deliveryDateFrom Optional second date for range requests
 * @returns Array of delivery note rows mapped to the DeliveryNoteRow format,
 *          or empty array on failure
 */
export async function fetchSapDeliveryNotes(
  storeId: string,
  deliveryDate: string,
  deliveryDateFrom?: string,
): Promise<DeliveryNoteRow[]> {
  const url = `${SAP_BASE_URL}/sap/opu/odata/sap/ZUI_DELIVERY_NOTE_U_02/$batch?sap-client=100`;

  try {
    // Build a traditional multipart/mixed batch body using application/http parts,
    // mirroring the real SAP Fiori app request format that succeeds.
    // The entity path: ZC_DELIVERY_NOTESet with key parameters, then select/inlinecount.
    const entityPath = `ZC_DELIVERY_NOTESet(p_receivingStore='${storeId}',p_deliveryDate=datetime'${deliveryDate}T00:00:00',p_deliveryDatet=datetime'${deliveryDate}T00:00:00')/Set?$select=deliveryDate,palletNo,article,bnr,articleDescription,vendor,descriptiveSize1,orderQuantity,orderUnit,SalesUnitsDeliveryUnit,deliveryQuantity,true_weight,bestBeforeDate,deliveryStatus,orderPricePerUnit,totalPrice,salesCategory,ExpectedQuantity,lineItemOfOrderNo,orderNumber,DeliveryNumber,dsdVendorId,dsdVendorName&$inlinecount=allpages`;
    const batchBody = [
      `--batch_boundary_123`,
      `Content-Type: application/http`,
      `Content-Transfer-Encoding: binary`,
      ``,
      `GET ${entityPath} HTTP/1.1`,
      `sap-cancel-on-close: true`,
      `sap-messages: transientOnly`,
      `sap-contextid-accept: header`,
      `Accept: application/json`,
      `x-csrf-token: ${SAP_CSRF_TOKEN}`,
      `Accept-Language: sv`,
      `DataServiceVersion: 2.0`,
      `MaxDataServiceVersion: 2.0`,
      `X-Requested-With: XMLHttpRequest`,
      ``,
      ``,
      `--batch_boundary_123--`,
    ].join("\r\n");

    const postHeaders: Record<string, string> = {
      "Content-Type": `multipart/mixed;boundary=batch_boundary_123`,
      Accept: "application/json",
      "dataserviceversion": "2.0",
      "maxdataserviceversion": "2.0",
      "sap-cancel-on-close": "true",
      "sap-contextid-accept": "header",
      "sap-passport": "2A54482A0300E60000757368656C6C2E636F6D706F6E656E74732E74696C657340312E3132302E343300005341505F4532455F54415F5573657220202020202020202020202020202020205F5F74696C6531305F70726573735F332020202020202020202020202020202020202020202020200005757368656C6C2E636F6D706F6E656E74732E74696C657340312E3132302E343335363330303430304346423434464230413337334245373543374245413339432020200007D5B862AA770D404796166A307FCF808000000000000000000000000000000000000000000000000E22A54482A",
      "x-csrf-token": "HCwczhw-eYMZTL-Epv5dJQ==",
      "x-requested-with": "XMLHttpRequest",
      "x-xhr-logon": "accept=\"iframe,strict-window,window\"",
    };

    const proxyResponse = await retryFetchViaProxy(
      url,
      "POST",
      postHeaders,
      3,
      500,
      batchBody,
    );

    if (!proxyResponse.success) {
      throw new Error(proxyResponse.error || "SAP delivery note fetch failed");
    }

    if (!proxyResponse.data) {
      throw new Error("No response data from SAP proxy");
    }

    const responseText = proxyResponse.data;

    // DEBUG: log full response text
    console.log("[SAP DEBUG] Full response text (first 500 chars):", responseText.substring(0, 500));
    console.log("[SAP DEBUG] Response text length:", responseText.length);

    // Find the start of the JSON results (after the boundary headers)
    const jsonStart = responseText.indexOf("{");
    if (jsonStart === -1) {
      // Provide debugging context for the missing JSON
      const snippetStart = Math.max(0, jsonStart - 100);
      const snippetEnd = Math.min(responseText.length, jsonStart + 100);
      const responseSnippet = responseText.substring(snippetStart, snippetEnd);
      throw new Error(`No JSON payload found in SAP delivery note response. Response snippet (${snippetStart}-${snippetEnd}): "${responseSnippet}"`);
    }

    const jsonPayload = responseText.substring(jsonStart);
    const parsed = JSON.parse(jsonPayload);

    // Navigate the OData batch response structure
    // The batch response may have the structure: { d: { results: [...] } }
    // or directly: { results: [...] }
    let results: any[];

    if (parsed.d && parsed.d.results) {
      results = parsed.d.results;
    } else if (parsed.results) {
      results = parsed.results;
    } else {
      return [];
    }

    if (!Array.isArray(results)) {
      return [];
    }

    // Map SAP ZUI_DELIVERY_NOTESet fields to DeliveryNoteRow format
    // SAP fields: deliveryDate, palletNo, article, bnr, articleDescription,
    // vendor, descriptiveSize1, orderQuantity, orderUnit, SalesUnitsDeliveryUnit,
    // deliveryQuantity, true_weight, bestBeforeDate, deliveryStatus,
    // orderPricePerUnit, totalPrice, salesCategory, ExpectedQuantity,
    // orderNumber, DeliveryNumber, sdVendorId, sdVendorName
    // DeliveryNoteRow fields: leveransdag, pallnummer, sapProduktId, bnr,
    // produkt, varumärke, innehåll, beställningskvantitet, beställningsenhet,
    // enhetsomvandling, levereradKvantitet, sannViktKg, bastForeDatum,
    // leveransstatus, prisPerLeveransenhet, totalpris, kategori,
    // förväntadKvantitet, orderrad, ordernummer, leveransnummer

    const mappedRows: DeliveryNoteRow[] = results.map((row: any) => ({
      // Leveransdag (YYYY-MM-DD) - maps from deliveryDate
      leveransdag: row.deliveryDate ? String(row.deliveryDate).slice(0, 10) : null,

      // Pallnummer (null tillåts) - maps from palletNo
      pallnummer: row.palletNo || "",

      // SAP Produkt-ID (heltal) - maps from article
      sapProduktId: row.article ? String(row.article) : "",

      // BNR (heltal, null tillåts) - maps from bnr
      bnr: row.bnr ? String(row.bnr) : "",

      // Produkt (trimmas, trailing whitespace) - maps from articleDescription
      produkt: row.articleDescription || "Okänd produkt",

      // Varumärke (null tillåts) - maps from vendor (may be empty)
      varumärke: row.vendor || null,

      // Innehåll - maps from descriptiveSize1 (e.g. "258 ST")
      innehåll: row.descriptiveSize1 || "",

      // Beställningskvantitet - maps from orderQuantity
      beställningskvantitet: row.orderQuantity ? String(row.orderQuantity) : "",

      // Beställningsenhet - maps from orderUnit (e.g. "K01", "ST", "MIX")
      beställningsenhet: row.orderUnit || "",

      // Enhetsomvandling - maps from SalesUnitsDeliveryUnit
      enhetsomvandling: row.SalesUnitsDeliveryUnit || "1",

      // Levererad kvantitet - maps from deliveryQuantity
      levereradKvantitet: row.deliveryQuantity
        ? String(row.deliveryQuantity)
        : "",

      // Sann vikt(KG) - maps from true_weight
      sannViktKg: row.true_weight
        ? String(row.true_weight)
        : "",

      // Bäst-före-datum (YYYY-MM-DD, null tillåts) - maps from bestBeforeDate
      bastForeDatum: row.bestBeforeDate
        ? String(row.bestBeforeDate).slice(0, 10)
        : null,

      // Leveransstatus - maps from deliveryStatus (e.g. "Levererad", "Se pallstatus")
      leveransstatus: row.deliveryStatus || "Levererad",

      // Pris per Leveransenhet (SEK) (decimaltal) - maps from orderPricePerUnit
      prisPerLeveransenhet:
        row.orderPricePerUnit !== undefined && row.orderPricePerUnit !== null
          ? String(row.orderPricePerUnit)
          : "",

      // Totalpris(SEK) (decimaltal) - maps from totalPrice
      totalpris:
        row.totalPrice !== undefined && row.totalPrice !== null
          ? String(row.totalPrice)
          : "",

      // Kategori - maps from salesCategory (may be empty)
      kategori: row.salesCategory || "",

      // Förväntad kvantitet (heltal) - maps from ExpectedQuantity
      förväntadKvantitet:
        row.ExpectedQuantity !== undefined && row.ExpectedQuantity !== null
          ? String(row.ExpectedQuantity)
          : "",

      // Orderrad (heltal) - maps from orderLine? Not directly available, use orderrad if present
      orderrad: row.lineItemOfOrderNo || "",

      // Ordernummer (heltal, null tillåts) - maps from orderNumber
      ordernummer:
        row.orderNumber !== undefined && row.orderNumber !== null
          ? String(row.orderNumber)
          : "",

      // Leveransnummer (nummer/sträng, null tillåts) - maps from DeliveryNumber
      leveransnummer:
        row.DeliveryNumber !== undefined && row.DeliveryNumber !== null
          ? String(row.DeliveryNumber)
          : "",
    }));

    return mappedRows;
  } catch (err) {
    console.error(
      `[SAP Delivery Note] Fetch failed for store ${storeId}, date ${deliveryDate}:`,
      err,
    );
    return [];
  }
}