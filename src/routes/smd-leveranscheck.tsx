import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { BarcodeScanButton } from "@/components/barcode-scan-button";
import { ChevronDown, ChevronUp, Camera } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { SmdLeveranscheckHistory } from "@/components/smd-leveranscheck-history";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useBarcodeContext } from "@/lib/barcode-context";
import { useAuth } from "@/lib/auth-context";
import { checkExtensionInstalled, retryFetchViaProxy, type ProxyResponse } from "@/lib/sap-proxy";
import { supabase } from "@/lib/supabase";
import {
  applySmdScanCount,
  getKfpPerDfp,
  getSmdDeliveryStatus,
  type SmdScanAction,
  type SmdScanTotals,
  type SmdScanUnit,
} from "@/lib/smd-leveranscheck";
import type { SmdHistoryCheck, SmdHistoryOrder } from "@/lib/smd-leveranscheck-history";

const CameraScanner = React.lazy(() =>
  import("@/components/camera-scanner").then((m) => ({ default: m.CameraScanner })),
);

export const Route = createFileRoute("/smd-leveranscheck")({
  component: SMDLeveransCheckPage,
});

const SMD_REFERER = "https://www.smdlogistics.se/mina-sidor";
const SMD_ACCEPT_LANGUAGE = "sv,en;q=0.9,en-GB;q=0.8,en-US;q=0.7,sv-SE;q=0.6";
const SMD_ORDER_PAGE_SIZE = 10;
const SMD_HISTORY_QUERY_PAGE_SIZE = 500;
const SMD_ORDER_HEADERS = {
  accept: "*/*",
  "accept-language": SMD_ACCEPT_LANGUAGE,
  "litium-request-context":
    '{"channelSystemId":"91771005-1c99-4ff6-b5ee-3a2beae0b188","currentPageSystemId":"a897fc53-0c68-42a7-a520-bf4fb322605b"}',
  priority: "u=1, i",
};
const SMD_PRODUCT_HEADERS = {
  accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
  "accept-language": SMD_ACCEPT_LANGUAGE,
  priority: "u=0, i",
  "upgrade-insecure-requests": "1",
};

const SMD_BASE_URL = "https://www.smdlogistics.se";

type SmdOrderRow = {
  name: string;
  articleNumber: string;
  unitQuantity: string;
  orderedQuantity: string;
  deliveredAmount: number | null;
  notDelivered: boolean;
  link: { href: string } | null;
  imageUrl: string | null;
};

type SmdOrder = {
  orderId: string;
  externalOrderID: string;
  orderDate: string;
  deliveryDate: string;
  orderStatus: string;
  status: string;
  orderRows: SmdOrderRow[];
};

type EanMatch = { articleNumber: string; type: "dfp" | "kfp" };
type ScanTotals = SmdScanTotals;
type PendingScan = {
  orderId: string;
  row: SmdOrderRow;
  code: string;
  type: SmdScanUnit;
  currentUnitCount: number;
  isRepeat: boolean;
};
type EanCacheRow = {
  article_number: string;
  ean_type: "dfp" | "kfp";
  ean_code: string;
};
type LastScanned = {
  key: string;
  name: string;
  articleNumber: string;
  unitName: string;
  type: SmdScanUnit;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toDisplayString(value: unknown, fallback = "-"): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function parseOrderHistory(response: string): SmdOrder[] {
  const payload: unknown = JSON.parse(response);
  if (!isRecord(payload) || !Array.isArray(payload.orders)) {
    throw new Error("SMD-svaret saknar en lista med order.");
  }

  return payload.orders.map((rawOrder, orderIndex) => {
    if (
      !isRecord(rawOrder) ||
      typeof rawOrder.orderId !== "string" ||
      rawOrder.orderId.length === 0 ||
      !Array.isArray(rawOrder.orderRows)
    ) {
      throw new Error(`Order ${orderIndex + 1} har ett ogiltigt format.`);
    }

    const orderRows = rawOrder.orderRows.map((rawRow, rowIndex): SmdOrderRow => {
      if (
        !isRecord(rawRow) ||
        typeof rawRow.articleNumber !== "string" ||
        rawRow.articleNumber.trim().length === 0
      ) {
        throw new Error(
          `Order ${orderIndex + 1}, artikelrad ${rowIndex + 1} saknar artikelnummer.`,
        );
      }

      const notDelivered = rawRow.notDelivered === true;
      const deliveredAmount = notDelivered
        ? 0
        : rawRow.deliveredAmount == null
          ? null
          : Number(rawRow.deliveredAmount);
      if (deliveredAmount !== null && !Number.isFinite(deliveredAmount)) {
        throw new Error(
          `Order ${orderIndex + 1}, artikel ${rawRow.articleNumber} har en ogiltig levererad mängd.`,
        );
      }

      const link =
        isRecord(rawRow.link) && typeof rawRow.link.href === "string"
          ? { href: rawRow.link.href }
          : null;
      const imageUrl =
        isRecord(rawRow) && typeof rawRow.imageUrl === "string" && rawRow.imageUrl.length > 0
          ? rawRow.imageUrl
          : null;

      return {
        name: toDisplayString(rawRow.name, rawRow.articleNumber),
        articleNumber: rawRow.articleNumber,
        unitQuantity: toDisplayString(rawRow.unitQuantity, ""),
        orderedQuantity: toDisplayString(rawRow.orderedQuantity),
        deliveredAmount,
        notDelivered,
        link,
        imageUrl,
      };
    });

    return {
      orderId: rawOrder.orderId,
      externalOrderID: toDisplayString(rawOrder.externalOrderID, rawOrder.orderId),
      orderDate: toDisplayString(rawOrder.orderDate),
      deliveryDate: toDisplayString(
        rawOrder.formattedActualDeliveryDate ?? rawOrder.actualDeliveryDate,
        String(rawOrder.orderDate ?? ""),
      ),
      orderStatus: toDisplayString(rawOrder.orderStatus),
      status: toDisplayString(rawOrder.status, rawOrder.orderStatus as string),
      orderRows,
    };
  });
}

function addEanMatch(lookup: Record<string, EanMatch | null>, eanCode: string, match: EanMatch) {
  const existing = lookup[eanCode];
  if (existing === undefined) {
    lookup[eanCode] = match;
  } else if (
    existing &&
    (existing.articleNumber !== match.articleNumber || existing.type !== match.type)
  ) {
    lookup[eanCode] = null;
    console.warn("[SMD-leveranscheck] EAN-koden är kopplad till flera artiklar eller enheter.", {
      eanCode,
      articleNumber: match.articleNumber,
    });
  }
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function assertSuccessfulSmdResponse(response: ProxyResponse, url: string) {
  if (!response.success) {
    throw new Error(response.error || "SMD-proxyn rapporterade ett fel.");
  }
  if (response.status == null || response.status >= 400) {
    const responseBody = response.data?.trim() || "";
    console.error("[SMD-leveranscheck] SMD returnerade ett HTTP-fel.", {
      url,
      status: response.status ?? null,
      responseBody: responseBody.slice(0, 4000),
    });
    const detail = responseBody ? ` ${responseBody.slice(0, 1000)}` : "";
    throw new Error(`SMD svarade med HTTP ${response.status ?? "okänd status"}.${detail}`);
  }
}

function getUnitName(row: SmdOrderRow): string {
  const href = row.link?.href?.toLowerCase() ?? "";
  if (href.includes("cigaretter") || href.includes("cigarretter")) return "Limpa";
  if (href.includes("snus") || href.includes("nikotinportioner")) return "Stock";
  return "B-pack";
}

function getPluralUnitName(unit: string): string {
  if (unit === "Limpa") return "Limpor";
  if (unit === "Stock") return "Stockar";
  return unit;
}

function getProductImageUrl(row: SmdOrderRow): string | null {
  if (!row.imageUrl) return null;
  try {
    return new URL(row.imageUrl, SMD_BASE_URL).toString();
  } catch {
    return null;
  }
}

function scannedDfpOf(totals: ScanTotals, kfpPerDfp: number | null): number {
  return totals.dfp + (kfpPerDfp ? totals.kfp / kfpPerDfp : 0);
}

function isCompleted(row: SmdOrderRow, totals: ScanTotals): boolean {
  if (row.notDelivered) return false;
  const expected = row.deliveredAmount;
  if (expected === null) return false;
  const kfpPerDfp = getKfpPerDfp(row.unitQuantity);
  return scannedDfpOf(totals, kfpPerDfp) >= expected;
}

function formatScanned(totals: ScanTotals, row: SmdOrderRow): string {
  const unitName = getUnitName(row);
  const parts: string[] = [];
  if (totals.dfp > 0) {
    const plural = totals.dfp === 1 ? unitName : getPluralUnitName(unitName);
    parts.push(`${totals.dfp} ${plural}`);
  }
  if (totals.kfp > 0) {
    const plural = totals.kfp === 1 ? "k-pack" : "k-pack";
    parts.push(`${totals.kfp} ${plural}`);
  }
  return parts.length > 0 ? parts.join(" + ") : "–";
}

function SMDLeveransCheckPage() {
  const { onScan } = useBarcodeContext();
  const { activeStore, loading: authLoading } = useAuth();
  const [extensionStatus, setExtensionStatus] = useState<"checking" | "ready" | "missing">(
    "checking",
  );
  const [selectedOrder, setSelectedOrder] = useState("");
  const [orderRows, setOrderRows] = useState<SmdOrder[]>([]);
  const [productLookup, setProductLookup] = useState<Record<string, EanMatch | null>>({});
  const [scannedAmounts, setScannedAmounts] = useState<Record<string, ScanTotals>>({});
  const [pendingScan, setPendingScan] = useState<PendingScan | null>(null);
  const [addQuantity, setAddQuantity] = useState("1");
  const [totalQuantity, setTotalQuantity] = useState("1");
  const [kfpScanPending, setKfpScanPending] = useState<{
    row: SmdOrderRow;
    code: string;
    unitName: string;
  } | null>(null);
  const scannedAmountsRef = useRef<Record<string, ScanTotals>>({});
  const pendingScanRef = useRef<PendingScan | null>(null);
  const kfpScanPendingRef = useRef<{
    row: SmdOrderRow;
    code: string;
    unitName: string;
  } | null>(null);
  const scanWriteQueues = useRef(new Map<string, Promise<void>>());
  const unknownConversionWarnings = useRef(new Set<string>());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [fetchingData, setFetchingData] = useState(false);
  const [preparingOrder, setPreparingOrder] = useState(false);
  const [orderFetched, setOrderFetched] = useState(false);
  const [orderRowsStoreId, setOrderRowsStoreId] = useState<string | null>(null);
  const [savedOrdersFetchedAt, setSavedOrdersFetchedAt] = useState<string | null>(null);
  const [orderPageIndex, setOrderPageIndex] = useState(0);
  const [hasMoreOrderPages, setHasMoreOrderPages] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [historyOrders, setHistoryOrders] = useState<SmdHistoryOrder[]>([]);
  const [historyChecks, setHistoryChecks] = useState<SmdHistoryCheck[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historyRequestId = useRef(0);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [lastScanned, setLastScanned] = useState<LastScanned | null>(null);
  const [productImages, setProductImages] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [completedExpanded, setCompletedExpanded] = useState(false);
  const [notDeliveredExpanded, setNotDeliveredExpanded] = useState(false);
  const [nonDoneExpanded, setNonDoneExpanded] = useState(true);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [showScanConfirm, setShowScanConfirm] = useState(false);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  const activeStoreId = activeStore?.id ?? null;

  const getAudioContext = () => {
    if (audioCtxRef.current) return audioCtxRef.current;
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    audioCtxRef.current = new AudioContextCtor();
    return audioCtxRef.current;
  };

  const playBeep = useCallback(() => {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // Audio not available
    }
  }, []);

  const playErrorBeep = useCallback(() => {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(150, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } catch {
      // Audio not available
    }
  }, []);

  const vibrateLight = useCallback(() => {
    navigator.vibrate?.(50);
  }, []);

  const vibrateError = useCallback(() => {
    navigator.vibrate?.([100, 50, 100]);
  }, []);

  useEffect(() => {
    let cancelled = false;

    void checkExtensionInstalled()
      .then((installed) => {
        if (cancelled) return;
        setExtensionStatus(installed ? "ready" : "missing");
        if (!installed) {
          console.info(
            "[SMD-leveranscheck] Chrome-tillägget saknas; endast sparade order kan användas.",
            {
              extensionInstalled: false,
            },
          );
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setExtensionStatus("missing");
        console.error("[SMD-leveranscheck] Kunde inte kontrollera Chrome-tillägget.", error);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (authLoading || !activeStoreId) return;

    let cancelled = false;

    void (async () => {
      try {
        const { data, error } = await supabase
          .from("smd_leveranscheck_order_batches")
          .select("orders, fetched_at, page_index, has_more")
          .eq("store_id", activeStoreId)
          .order("fetched_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        if (cancelled) return;

        historyRequestId.current += 1;
        setShowHistory(false);
        setHistoryOrders([]);
        setHistoryChecks([]);
        setHistoryLoading(false);
        setHistoryError(null);
        scannedAmountsRef.current = {};
        setScannedAmounts({});
        pendingScanRef.current = null;
        setPendingScan(null);
        setKfpScanPending(null);
        kfpScanPendingRef.current = null;
        setSelectedOrder("");
        setProductLookup({});
        setStep(1);
        setSearchQuery("");
        setCompletedExpanded(false);
        setNotDeliveredExpanded(false);
        setNonDoneExpanded(true);
        setCameraOpen(false);
        setLastScanned(null);
        if (!data) {
          setOrderRows([]);
          setOrderFetched(false);
          setSavedOrdersFetchedAt(null);
          setOrderPageIndex(0);
          setHasMoreOrderPages(true);
          return;
        }

        const orders = parseOrderHistory(JSON.stringify({ orders: data.orders }));
        setOrderRows(orders);
        setOrderFetched(true);
        setSavedOrdersFetchedAt(data.fetched_at);
        setOrderPageIndex(data.page_index);
        setHasMoreOrderPages(data.has_more);
        console.info("[SMD-leveranscheck] Sparad orderhistorik laddad för aktiv butik.", {
          storeId: activeStoreId,
          orderCount: orders.length,
          pageIndex: data.page_index,
          hasMore: data.has_more,
          fetchedAt: data.fetched_at,
        });
      } catch (error) {
        if (cancelled) return;
        historyRequestId.current += 1;
        setShowHistory(false);
        setHistoryOrders([]);
        setHistoryChecks([]);
        setHistoryLoading(false);
        setHistoryError(null);
        console.error("[SMD-leveranscheck] Kunde inte läsa in leveranshistorik.", {
          storeId: activeStoreId,
          error,
        });
        toast.error("Sparade SMD-order kunde inte laddas", {
          description: getErrorMessage(error),
        });
        setOrderRows([]);
        setOrderFetched(false);
        setSelectedOrder("");
        setProductLookup({});
        setSavedOrdersFetchedAt(null);
        setOrderPageIndex(0);
        setHasMoreOrderPages(true);
      } finally {
        if (!cancelled) setOrderRowsStoreId(activeStoreId);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeStoreId, authLoading]);

  const loadHistory = async () => {
    if (!activeStoreId || orderRowsStoreId !== activeStoreId) {
      toast.error("Butikens sparade order har inte laddats ännu.");
      return;
    }

    const requestId = ++historyRequestId.current;
    setHistoryLoading(true);
    setHistoryError(null);

    try {
      await Promise.all([...scanWriteQueues.current.values()]);
      const ordersById = new Map<string, SmdHistoryOrder>();
      for (let offset = 0; ; offset += SMD_HISTORY_QUERY_PAGE_SIZE) {
        const { data, error } = await supabase
          .from("smd_leveranscheck_order_batches")
          .select("orders, fetched_at, id")
          .eq("store_id", activeStoreId)
          .order("fetched_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + SMD_HISTORY_QUERY_PAGE_SIZE - 1);
        if (error) throw error;
        const batches = data ?? [];
        for (const batch of batches) {
          const orders = parseOrderHistory(JSON.stringify({ orders: batch.orders }));
          for (const order of orders) ordersById.set(order.orderId, order);
        }
        if (batches.length < SMD_HISTORY_QUERY_PAGE_SIZE) break;
      }

      const checks: SmdHistoryCheck[] = [];
      for (let offset = 0; ; offset += SMD_HISTORY_QUERY_PAGE_SIZE) {
        const { data, error } = await supabase
          .from("smd_leveranscheck_checks")
          .select("order_id, article_number, scanned_dfp, scanned_kfp")
          .order("order_id", { ascending: true })
          .order("article_number", { ascending: true })
          .range(offset, offset + SMD_HISTORY_QUERY_PAGE_SIZE - 1);
        if (error) throw error;
        const page = (data ?? []) as SmdHistoryCheck[];
        checks.push(...page);
        if (page.length < SMD_HISTORY_QUERY_PAGE_SIZE) break;
      }

      if (requestId !== historyRequestId.current) return;
      setHistoryOrders([...ordersById.values()]);
      setHistoryChecks(checks);
      console.info("[SMD-leveranscheck] Historik laddad.", {
        storeId: activeStoreId,
        deliveryCount: ordersById.size,
        checkedRows: checks.length,
      });
    } catch (error) {
      if (requestId !== historyRequestId.current) return;
      const detail = getErrorMessage(error);
      setHistoryError(detail);
      console.error("[SMD-leveranscheck] Kunde inte läsa in leveranshistorik.", {
        storeId: activeStoreId,
        error,
      });
      toast.error("Leveranshistoriken kunde inte hämtas", { description: detail });
    } finally {
      if (requestId === historyRequestId.current) setHistoryLoading(false);
    }
  };

  const openHistory = () => {
    setShowHistory(true);
    void loadHistory();
  };

  const fetchOrderHistory = async (pageIndex = 1) => {
    if (!activeStoreId) {
      toast.error("Välj en aktiv butik innan du hämtar order.");
      return;
    }
    if (pageIndex > 1 && (orderRowsStoreId !== activeStoreId || !hasMoreOrderPages)) {
      toast.error("Det finns ingen tillgänglig nästa sida att hämta.");
      return;
    }
    if (extensionStatus !== "ready") {
      toast.error("SMD-order kan bara hämtas från en dator med SMD-kopplingen.", {
        description: "Öppna sidan i Chrome med Intern Proxy Bridge-tillägget installerat.",
      });
      return;
    }

    setFetchingData(true);
    if (pageIndex === 1) {
      setSelectedOrder("");
      setStep(1);
    }

    const endpoint = new URL("https://www.smdlogistics.se/api/order");
    endpoint.search = new URLSearchParams({
      pageIndex: String(pageIndex),
      showMyOrders: "false",
      pageSize: String(SMD_ORDER_PAGE_SIZE),
      customerNumber: "",
      fromDate: "",
      toDate: "",
      sortDescending: "true",
    }).toString();

    try {
      console.info("[SMD-leveranscheck] Hämtar orderhistorik.", {
        endpoint: endpoint.toString(),
        storeId: activeStoreId,
        pageIndex,
      });
      const response = await retryFetchViaProxy(
        endpoint.toString(),
        "GET",
        SMD_ORDER_HEADERS,
        3,
        500,
        undefined,
        SMD_REFERER,
      );
      assertSuccessfulSmdResponse(response, endpoint.toString());
      if (!response.data) throw new Error("SMD svarade utan orderdata.");

      const pageOrders = parseOrderHistory(response.data);
      const existingOrders = orderRowsStoreId === activeStoreId ? orderRows : [];
      const ordersById = new Map(existingOrders.map((order) => [order.orderId, order]));
      for (const order of pageOrders) ordersById.set(order.orderId, order);
      const orders = [...ordersById.values()];
      const hasMore = pageOrders.length >= SMD_ORDER_PAGE_SIZE;
      const fetchedAt = new Date().toISOString();
      const { error: saveError } = await supabase.from("smd_leveranscheck_order_batches").insert({
        store_id: activeStoreId,
        orders,
        page_index: pageIndex,
        has_more: hasMore,
        fetched_at: fetchedAt,
      });
      if (saveError) {
        throw new Error(`Orderna hämtades men kunde inte sparas: ${saveError.message}`);
      }

      setOrderRows(orders);
      setOrderFetched(true);
      setOrderRowsStoreId(activeStoreId);
      setSavedOrdersFetchedAt(fetchedAt);
      setOrderPageIndex(pageIndex);
      setHasMoreOrderPages(hasMore);
      console.info("[SMD-leveranscheck] Orderhistorik hämtad.", {
        storeId: activeStoreId,
        orderCount: orders.length,
        pageIndex,
        pageOrderCount: pageOrders.length,
        hasMore,
        fetchedAt,
      });
      if (pageOrders.length === 0 && pageIndex > 1) {
        toast.info("Det finns inga fler SMD-order att hämta.");
      } else if (orders.length === 0) {
        toast.info("Inga SMD-order hittades.");
      } else {
        toast.success(`${pageOrders.length} order från sida ${pageIndex} hämtades.`);
      }
    } catch (error) {
      const detail = getErrorMessage(error);
      console.error("[SMD-leveranscheck] Kunde inte hämta orderhistorik.", {
        endpoint: endpoint.toString(),
        storeId: activeStoreId,
        pageIndex,
        error,
      });
      toast.error("SMD-order kunde inte hämtas", { description: detail });
    } finally {
      setFetchingData(false);
    }
  };

  const fetchEansFromProduct = async (row: SmdOrderRow): Promise<EanCacheRow[]> => {
    if (!row.link?.href) {
      throw new Error(`SMD saknar produktlänk för artikel ${row.articleNumber}.`);
    }

    const productUrl = new URL(row.link.href, "https://www.smdlogistics.se");
    if (productUrl.origin !== "https://www.smdlogistics.se") {
      throw new Error(`Produktlänken för artikel ${row.articleNumber} är ogiltig.`);
    }

    const response = await retryFetchViaProxy(
      productUrl.toString(),
      "GET",
      SMD_PRODUCT_HEADERS,
      3,
      500,
      undefined,
      SMD_REFERER,
    );
    assertSuccessfulSmdResponse(response, productUrl.toString());

    const document = new DOMParser().parseFromString(response.data ?? "", "text/html");
    const productInfo =
      document
        .querySelector("section.tab__content-container h2.product-info__title")
        ?.closest("section.tab__content-container")?.textContent ?? "";
    const dfpCode = productInfo.match(/Ean-kod\s+DFP[^0-9]*(\d+)/i)?.[1];
    const kfpCode = productInfo.match(/Ean-kod\s+KFP[^0-9]*(\d+)/i)?.[1];
    const eans: EanCacheRow[] = [];
    if (dfpCode) {
      eans.push({ article_number: row.articleNumber, ean_type: "dfp", ean_code: dfpCode });
    }
    if (kfpCode) {
      eans.push({ article_number: row.articleNumber, ean_type: "kfp", ean_code: kfpCode });
    }
    if (eans.length === 0) {
      throw new Error(
        `SMD:s produktsida innehöll inga identifierbara EAN-koder för ${row.articleNumber}.`,
      );
    }

    // Fetch the correct image from the product page og:image meta property
    const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute("content");
    const imgSrc = ogImage;
    if (imgSrc) {
      try {
        const imgUrl = new URL(imgSrc, "https://www.smdlogistics.se").toString();
        setProductImages((prev) => ({ ...prev, [row.articleNumber]: imgUrl }));
      } catch {
        // ignore
      }
    }

    // Save image URL alongside EANs
    const eansWithImage = eans.map((e) => ({
      ...e,
      image_url: imgSrc ? new URL(imgSrc, "https://www.smdlogistics.se").toString() : null,
    }));
    const { error } = await supabase
      .from("smd_leveranscheck_ean_cache")
      .upsert(eansWithImage, { onConflict: "article_number,ean_type" });
    if (error) throw error;
    return eans;
  };

  const prepareOrder = async () => {
    if (!activeStoreId || orderRowsStoreId !== activeStoreId) {
      toast.error("Butikens sparade order har inte laddats ännu.");
      return;
    }

    const order = orderRows.find((candidate) => candidate.orderId === selectedOrder);
    if (!order) {
      toast.error("Välj en order innan du går vidare.");
      return;
    }
    if (order.orderRows.length === 0) {
      toast.error("Den valda ordern saknar artikelrader.");
      return;
    }

    setPreparingOrder(true);
    try {
      const articleNumbers = [...new Set(order.orderRows.map((row) => row.articleNumber))];
      const [cacheResult, checksResult] = await Promise.all([
        supabase
          .from("smd_leveranscheck_ean_cache")
          .select("article_number, ean_type, ean_code")
          .in("article_number", articleNumbers),
        supabase
          .from("smd_leveranscheck_checks")
          .select("article_number, scanned_dfp, scanned_kfp")
          .eq("order_id", selectedOrder),
      ]);

      if (cacheResult.error) throw cacheResult.error;
      if (checksResult.error) throw checksResult.error;

      const lookup: Record<string, EanMatch | null> = {};
      const cachedTypes = new Map<string, Set<string>>();
      const cachedImages: Record<string, string> = {};
      for (const cached of (cacheResult.data ?? []) as (EanCacheRow & {
        image_url?: string | null;
      })[]) {
        if (cached.ean_type !== "dfp" && cached.ean_type !== "kfp") continue;
        addEanMatch(lookup, cached.ean_code, {
          articleNumber: cached.article_number,
          type: cached.ean_type,
        });
        const types = cachedTypes.get(cached.article_number) ?? new Set<string>();
        types.add(cached.ean_type);
        cachedTypes.set(cached.article_number, types);
        if (cached.image_url && !cachedImages[cached.article_number]) {
          cachedImages[cached.article_number] = cached.image_url;
        }
      }
      // Load cached images into state
      if (Object.keys(cachedImages).length > 0) {
        setProductImages((prev) => ({ ...prev, ...cachedImages }));
      }

      const restored: Record<string, ScanTotals> = {};
      for (const check of checksResult.data ?? []) {
        restored[`${selectedOrder}-${check.article_number}`] = {
          dfp: Number(check.scanned_dfp) || 0,
          kfp: Number(check.scanned_kfp) || 0,
        };
      }
      const updatedScans = { ...scannedAmountsRef.current, ...restored };
      scannedAmountsRef.current = updatedScans;
      setScannedAmounts(updatedScans);

      const eanErrors: string[] = [];
      const uniqueRows = new Map(order.orderRows.map((row) => [row.articleNumber, row]));
      for (const row of uniqueRows.values()) {
        const types = cachedTypes.get(row.articleNumber);
        // Always fetch product page to extract image URL if not already cached
        if (
          extensionStatus === "ready" &&
          !productImages[row.articleNumber] &&
          !cachedImages[row.articleNumber]
        ) {
          try {
            const fetchedEans = await fetchEansFromProduct(row);
            // Only add EANs if not already cached
            if (!types?.has("dfp") || !types.has("kfp")) {
              for (const ean of fetchedEans) {
                addEanMatch(lookup, ean.ean_code, {
                  articleNumber: ean.article_number,
                  type: ean.ean_type,
                });
              }
            }
          } catch (error) {
            const detail = getErrorMessage(error);
            // Only report EAN errors if EANs aren't cached
            if (!types?.has("dfp") || !types.has("kfp")) {
              eanErrors.push(`${row.articleNumber}: ${detail}`);
            }
            console.error("[SMD-leveranscheck] Kunde inte läsa produktens EAN-koder.", {
              orderId: selectedOrder,
              articleNumber: row.articleNumber,
              error,
            });
          }
        } else if (!types?.has("dfp") || !types.has("kfp")) {
          // No extension, report EAN errors
          if (extensionStatus !== "ready") {
            eanErrors.push(
              `${row.articleNumber}: EAN saknas i cachen. Förbered ordern på en dator med SMD-kopplingen innan du skannar på handdatorn.`,
            );
          }
        }
      }

      setProductLookup(lookup);
      setStep(2);
      setSearchQuery("");
      setCompletedExpanded(false);
      setNotDeliveredExpanded(false);
      setNonDoneExpanded(true);
      setCameraOpen(false);
      setLastScanned(null);

      console.info("[SMD-leveranscheck] Orderkontrollen är förberedd.", {
        orderId: selectedOrder,
        articleCount: order.orderRows.length,
        eanCount: Object.values(lookup).filter(Boolean).length,
      });
      if (eanErrors.length > 0) {
        toast.error("Vissa EAN-koder kunde inte hämtas", {
          description: eanErrors.join("\n"),
        });
      }
    } catch (error) {
      console.error("[SMD-leveranscheck] Kunde inte förbereda orderkontrollen.", {
        storeId: activeStoreId,
        orderId: selectedOrder,
        error,
      });
      toast.error("Orderkontrollen kunde inte förberedas", {
        description: getErrorMessage(error),
      });
    } finally {
      setPreparingOrder(false);
    }
  };

  const closeScanDialog = () => {
    pendingScanRef.current = null;
    setPendingScan(null);
  };

  const closeKfpDialog = () => {
    kfpScanPendingRef.current = null;
    setKfpScanPending(null);
  };

  const confirmScanCount = (action: SmdScanAction, rawQuantity: string) => {
    const pending = pendingScanRef.current;
    if (!pending) return;
    if (!rawQuantity.trim()) {
      toast.error("Ange ett antal innan du bekräftar.");
      return;
    }

    const quantity = Number(rawQuantity);
    const key = `${pending.orderId}-${pending.row.articleNumber}`;
    const previous = scannedAmountsRef.current[key] ?? { dfp: 0, kfp: 0 };
    let next: ScanTotals;
    try {
      next = applySmdScanCount(previous, pending.type, action, quantity);
    } catch (error) {
      toast.error("Antalet är ogiltigt", { description: getErrorMessage(error) });
      return;
    }

    commitScan(pending, next, action, quantity);
    closeScanDialog();
  };

  const addScanUnit = (row: SmdOrderRow, type: SmdScanUnit, unitName: string) => {
    const key = `${selectedOrder}-${row.articleNumber}`;
    const previous = scannedAmountsRef.current[key] ?? { dfp: 0, kfp: 0 };
    const next = applySmdScanCount(previous, type, "add", 1);
    const pending: PendingScan = {
      orderId: selectedOrder,
      row,
      code: "",
      type,
      currentUnitCount: previous[type],
      isRepeat: previous[type] > 0,
    };
    commitScan(pending, next, "add", 1);
    setLastScanned({
      key,
      name: row.name,
      articleNumber: row.articleNumber,
      unitName,
      type,
    });
    playBeep();
    vibrateLight();
  };

  const removeScanUnit = (row: SmdOrderRow, type: SmdScanUnit, unitName: string) => {
    const key = `${selectedOrder}-${row.articleNumber}`;
    const previous = scannedAmountsRef.current[key] ?? { dfp: 0, kfp: 0 };
    const current = previous[type];
    if (current <= 0) return;
    const next = applySmdScanCount(previous, type, "add", -1);
    const pending: PendingScan = {
      orderId: selectedOrder,
      row,
      code: "",
      type,
      currentUnitCount: previous[type],
      isRepeat: previous[type] > 0,
    };
    commitScan(pending, next, "add", -1);
    if (lastScanned?.key === key && scannedAmountsRef.current[key]?.[type] === 0) {
      setLastScanned(null);
    }
    playBeep();
    vibrateLight();
  };

  const commitScan = (
    pending: PendingScan,
    next: ScanTotals,
    action: SmdScanAction,
    quantity: number,
  ) => {
    const key = `${pending.orderId}-${pending.row.articleNumber}`;
    const updated = { ...scannedAmountsRef.current, [key]: next };
    scannedAmountsRef.current = updated;
    setScannedAmounts(updated);

    const kfpPerDfp = getKfpPerDfp(pending.row.unitQuantity);
    const scannedDfp = scannedDfpOf(next, kfpPerDfp);
    const write = (scanWriteQueues.current.get(key) ?? Promise.resolve())
      .then(async () => {
        const { error } = await supabase.rpc("upsert_smd_check", {
          p_order_id: pending.orderId,
          p_article_number: pending.row.articleNumber,
          p_expected_dfp: pending.row.deliveredAmount ?? 0,
          p_scanned_dfp: scannedDfp,
          p_scanned_kfp: next.kfp,
        });
        if (error) throw error;
      })
      .catch((error: unknown) => {
        console.error("[SMD-leveranscheck] Kunde inte spara skanningen.", {
          orderId: pending.orderId,
          articleNumber: pending.row.articleNumber,
          eanCode: pending.code,
          error,
        });
        toast.error("Skanningen kunde inte sparas", {
          description: getErrorMessage(error),
        });
      });
    scanWriteQueues.current.set(key, write);
    void write.then(() => {
      if (scanWriteQueues.current.get(key) === write) scanWriteQueues.current.delete(key);
    });

    console.info("[SMD-leveranscheck] Skanning bekräftad.", {
      orderId: pending.orderId,
      articleNumber: pending.row.articleNumber,
      eanCode: pending.code,
      eanType: pending.type,
      action,
      quantity,
      dfpCount: next.dfp,
      kfpCount: next.kfp,
      kfpPerDfp,
    });
    if (
      pending.type === "kfp" &&
      next.kfp > 0 &&
      !kfpPerDfp &&
      !unknownConversionWarnings.current.has(key)
    ) {
      unknownConversionWarnings.current.add(key);
      console.warn("[SMD-leveranscheck] Förpackningsomräkning saknas i orderdata.", {
        orderId: pending.orderId,
        articleNumber: pending.row.articleNumber,
        unitQuantity: pending.row.unitQuantity,
      });
      toast.info("k-pack har registrerats separat", {
        description:
          "Orderinformationen saknar omräkning för denna artikel. Kontrollera mängden manuellt.",
      });
    }
  };

  const handleScan = useCallback(
    (rawCode: string) => {
      if (
        step !== 2 ||
        showHistory ||
        !selectedOrder ||
        !activeStoreId ||
        orderRowsStoreId !== activeStoreId
      ) {
        return;
      }
      if (pendingScanRef.current) {
        console.warn(
          "[SMD-leveranscheck] Skanning ignorerades medan bekräftelsedialogen är öppen.",
          { code: rawCode },
        );
        return;
      }
      if (kfpScanPendingRef.current) {
        console.warn("[SMD-leveranscheck] Skanning ignorerades medan KFP-dialog är öppen.", {
          code: rawCode,
        });
        return;
      }

      const code = rawCode.trim().replace(/\s/g, "");
      const match = productLookup[code];
      if (match === null) {
        console.error("[SMD-leveranscheck] Skannad EAN-kod är tvetydig.", { code, selectedOrder });
        playErrorBeep();
        vibrateError();
        toast.error("EAN-koden är kopplad till flera artiklar", {
          description: "Kontrollera artikelns EAN-information innan du fortsätter.",
        });
        return;
      }
      if (!match) {
        console.warn("[SMD-leveranscheck] Skannad EAN-kod matchade ingen orderrad.", {
          code,
          orderId: selectedOrder,
          knownEanCount: Object.keys(productLookup).length,
        });
        playErrorBeep();
        vibrateError();
        toast.error("Ingen match", {
          description: `Skannad kod: ${code}. Kontrollera att rätt order är vald och att EAN-koderna har hämtats.`,
        });
        return;
      }

      const row = orderRows
        .find((candidate) => candidate.orderId === selectedOrder)
        ?.orderRows.find((candidate) => candidate.articleNumber === match.articleNumber);
      if (!row) {
        console.error("[SMD-leveranscheck] EAN-matchningen saknar en orderrad.", {
          code,
          articleNumber: match.articleNumber,
          orderId: selectedOrder,
        });
        playErrorBeep();
        vibrateError();
        toast.error("Artikeln finns inte i den valda ordern", {
          description: `Artikelnummer: ${match.articleNumber}`,
        });
        return;
      }

      if (match.type === "kfp") {
        const unitName = getUnitName(row);
        setKfpScanPending({ row, code, unitName });
        kfpScanPendingRef.current = { row, code, unitName };
        return;
      }

      const key = `${selectedOrder}-${row.articleNumber}`;
      const totals = scannedAmountsRef.current[key] ?? { dfp: 0, kfp: 0 };
      const currentUnitCount = totals[match.type];
      const pending: PendingScan = {
        orderId: selectedOrder,
        row,
        code,
        type: match.type,
        currentUnitCount,
        isRepeat: currentUnitCount > 0,
      };
      pendingScanRef.current = pending;
      setPendingScan(pending);
      setAddQuantity("1");
      setTotalQuantity(String(currentUnitCount + 1));
    },
    [
      activeStoreId,
      orderRows,
      orderRowsStoreId,
      productLookup,
      selectedOrder,
      showHistory,
      step,
      playErrorBeep,
      vibrateError,
    ],
  );

  useEffect(() => {
    if (step !== 2 || showHistory) return;
    return onScan(handleScan);
  }, [handleScan, onScan, showHistory, step]);

  const activeOrder =
    orderRowsStoreId === activeStoreId
      ? orderRows.find((order) => order.orderId === selectedOrder)
      : undefined;

  // ---- Derived data for Step 2 ----
  const allRows: SmdOrderRow[] = activeOrder?.orderRows ?? [];
  const deliverableRows = allRows.filter((row) => !row.notDelivered);
  const notDeliveredRows = allRows.filter((row) => row.notDelivered);

  const searchLower = searchQuery.toLowerCase();
  const filteredDeliverable = deliverableRows.filter((row) => {
    if (!searchLower) return true;
    if (row.name.toLowerCase().includes(searchLower)) return true;
    if (row.articleNumber.toLowerCase().includes(searchLower)) return true;
    // Search by EAN code
    const eanCodes = Object.entries(productLookup)
      .filter(([, match]) => match?.articleNumber === row.articleNumber)
      .map(([code]) => code.toLowerCase());
    return eanCodes.some((code) => code.includes(searchLower));
  });

  const activeCards = filteredDeliverable.filter((row) => {
    const key = `${selectedOrder}-${row.articleNumber}`;
    const totals = scannedAmounts[key] ?? { dfp: 0, kfp: 0 };
    return !isCompleted(row, totals);
  });
  const completedCards = filteredDeliverable.filter((row) => {
    const key = `${selectedOrder}-${row.articleNumber}`;
    const totals = scannedAmounts[key] ?? { dfp: 0, kfp: 0 };
    return isCompleted(row, totals);
  });

  const allDeliverableCompleted = deliverableRows.every((row) => {
    const key = `${selectedOrder}-${row.articleNumber}`;
    const totals = scannedAmounts[key] ?? { dfp: 0, kfp: 0 };
    return isCompleted(row, totals);
  });

  // ---- Summary data (step 3) ----
  const approvedCount = deliverableRows.filter((row) => {
    const key = `${selectedOrder}-${row.articleNumber}`;
    const totals = scannedAmounts[key] ?? { dfp: 0, kfp: 0 };
    return isCompleted(row, totals);
  }).length;

  const discrepancyRows = [
    ...deliverableRows,
    ...notDeliveredRows.filter((row) => {
      const key = `${selectedOrder}-${row.articleNumber}`;
      const totals = scannedAmounts[key] ?? { dfp: 0, kfp: 0 };
      return totals.dfp > 0 || totals.kfp > 0;
    }),
  ]
    .flatMap((row) => {
      const key = `${selectedOrder}-${row.articleNumber}`;
      const totals = scannedAmounts[key] ?? { dfp: 0, kfp: 0 };
      const kfpPerDfp = getKfpPerDfp(row.unitQuantity);
      const scannedDfp = scannedDfpOf(totals, kfpPerDfp);
      const expected = row.deliveredAmount;
      const issues: string[] = [];
      if (row.notDelivered) {
        issues.push("Ej levererad enligt SMD men skannad");
      } else if (expected === null) {
        issues.push("Kvantitet saknas i SMD");
      } else if (scannedDfp < expected) {
        issues.push(`Saknas ${(expected - scannedDfp).toFixed(2)} ${getUnitName(row)}`);
      } else if (scannedDfp > expected) {
        issues.push(`Överskott ${(scannedDfp - expected).toFixed(2)} ${getUnitName(row)}`);
      }
      if (totals.kfp > 0 && !kfpPerDfp) {
        issues.push("k-pack-omräkning saknas");
      }
      return issues.length > 0 ? { row, issues } : null;
    })
    .filter((item): item is { row: SmdOrderRow; issues: string[] } => item !== null);

  const hasDiscrepancies = discrepancyRows.length > 0;

  return (
    <div className="mx-auto max-w-4xl px-5 py-8">
      <PageHeader
        title="SMD-leveranscheck"
        description="Jämför levererad mängd med varorna som skannas in i butiken."
      />

      <ol aria-label="Steg i leveranskontrollen" className="mb-6 flex gap-3 text-sm">
        <li
          aria-current={step === 1 ? "step" : undefined}
          className={`rounded-md px-3 py-2 ${step === 1 ? "bg-green-100 font-semibold text-green-900" : "bg-coop-gray-100 text-coop-gray-600"}`}
        >
          Steg 1: Hämta och välj order
        </li>
        <li
          aria-current={step === 2 ? "step" : undefined}
          className={`rounded-md px-3 py-2 ${step === 2 ? "bg-green-100 font-semibold text-green-900" : "bg-coop-gray-100 text-coop-gray-600"}`}
        >
          Steg 2: Kontrollera leveransen
        </li>
      </ol>

      {authLoading || (activeStoreId !== null && orderRowsStoreId !== activeStoreId) ? (
        <p role="status" className="py-8 text-center text-coop-gray-600">
          Laddar sparade SMD-order …
        </p>
      ) : !activeStore ? (
        <p role="status" className="rounded-md border border-coop-gray-300 p-4 text-sm">
          Välj en aktiv butik för att visa eller hämta butikens SMD-order.
        </p>
      ) : showHistory ? (
        <SmdLeveranscheckHistory
          orders={historyOrders}
          checks={historyChecks}
          isLoading={historyLoading}
          error={historyError}
          storeName={activeStore.name}
          onBack={() => setShowHistory(false)}
          onRetry={() => void loadHistory()}
        />
      ) : step === 1 ? (
        <section className="space-y-5">
          <div>
            <h2 className="text-xl font-bold">Steg 1: Hämta och välj order</h2>

            {extensionStatus === "ready" && (
              <p className="mb-3 text-sm text-coop-gray-600">
                Om du ska fortsätta på en handdator: välj ordern och gå vidare här på datorn först.
                Då hämtas och sparas artikelns EAN-koder.
              </p>
            )}
            {extensionStatus === "missing" ? (
              <p role="status" className="mb-3 rounded-md border border-coop-gray-300 p-3 text-sm">
                Nya order hämtas på en dator med Chrome och Intern Proxy Bridge-tillägget. Sparade
                order kan öppnas och kontrolleras här.
              </p>
            ) : extensionStatus === "checking" ? (
              <p role="status" className="mb-3 text-sm text-coop-gray-600">
                Kontrollerar SMD-kopplingen …
              </p>
            ) : null}
            <button
              type="button"
              onClick={openHistory}
              className="mb-3 rounded-md border border-coop-gray-300 px-4 py-2 text-sm hover:bg-coop-gray-100"
            >
              Visa tidigare kontroller
            </button>
            <button
              type="button"
              onClick={() => void fetchOrderHistory()}
              disabled={fetchingData || extensionStatus !== "ready" || !activeStoreId}
              className="hidden md:inline-block rounded-md bg-green-600 px-4 py-2 text-white transition-colors hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {fetchingData
                ? "Hämtar order …"
                : orderFetched
                  ? "Hämta första sidan på nytt"
                  : "Hämta från SMD"}
            </button>
            {orderFetched && hasMoreOrderPages && (
              <button
                type="button"
                onClick={() => void fetchOrderHistory(orderPageIndex + 1)}
                disabled={
                  fetchingData || extensionStatus !== "ready" || orderRowsStoreId !== activeStoreId
                }
                className="hidden md:inline-block ml-2 rounded-md border border-coop-gray-300 px-4 py-2 transition-colors hover:bg-coop-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {fetchingData ? "Hämtar order …" : `Hämta nästa sida (${orderPageIndex + 1})`}
              </button>
            )}
            {orderFetched && !hasMoreOrderPages && (
              <p role="status" className="mt-2 text-sm text-coop-gray-600">
                Alla tillgängliga sidor med order har hämtats.
              </p>
            )}
          </div>

          {savedOrdersFetchedAt && (
            <p role="status" className="text-sm text-coop-gray-600">
              Den sparade orderlistan hämtades{" "}
              {new Date(savedOrdersFetchedAt).toLocaleString("sv-SE", {
                year: "numeric",
                month: "long",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
              .
            </p>
          )}

          {orderFetched && orderRows.length === 0 && (
            <p role="status" className="rounded-md border border-coop-gray-300 p-4 text-sm">
              Inga order hittades i den senast hämtade SMD-orderhistoriken.
            </p>
          )}

          {orderFetched && orderRows.length > 0 && (
            <div>
              <label htmlFor="smd-order" className="mb-1 block text-sm font-medium">
                Välj order
              </label>
              <select
                id="smd-order"
                value={selectedOrder}
                onChange={(event) => setSelectedOrder(event.target.value)}
                className="mb-3 w-full rounded-md border border-coop-gray-300 p-2"
              >
                <option value="">Välj en order</option>
                {orderRows.map((order) => (
                  <option key={order.orderId} value={order.orderId}>
                    {order.externalOrderID} — {order.status} (
                    {new Date(order.orderDate).toLocaleDateString("sv-SE")})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void prepareOrder()}
                disabled={!selectedOrder || preparingOrder}
                className="rounded-md bg-green-600 px-4 py-2 text-white transition-colors hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {preparingOrder ? "Förbereder order …" : "Nästa: kontrollera leveransen"}
              </button>
            </div>
          )}
        </section>
      ) : step === 3 ? (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">Kontroll slutförd</h2>
              <p className="text-sm text-coop-gray-600">
                Sammanfattning för order {activeOrder?.externalOrderID ?? selectedOrder}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setStep(2);
                  setSearchQuery("");
                }}
                className="rounded-md bg-green-600 px-4 py-2 text-white transition-colors hover:bg-green-700"
              >
                Fortsätt skanna
              </button>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-md border border-coop-gray-300 px-4 py-2 text-sm hover:bg-coop-gray-100"
              >
                Gå till startsidan
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-border/60 bg-coop-gray-100 p-5 shadow-[var(--shadow-sm)]">
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm font-medium text-coop-gray-900">Godkända artiklar</p>
              <p className="text-2xl font-semibold text-success tabular-nums">
                {approvedCount} av {deliverableRows.length}
              </p>
            </div>

            {hasDiscrepancies && (
              <>
                <h3 className="mb-2 text-sm font-semibold text-destructive">Avvikelser / fel</h3>
                <ul className="space-y-2 text-sm">
                  {discrepancyRows.map(({ row, issues }) => (
                    <li
                      key={`${selectedOrder}-${row.articleNumber}`}
                      className="flex items-start gap-2 text-destructive/90"
                    >
                      <span className="flex shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive text-xs font-bold">
                        !
                      </span>
                      <div>
                        <p className="font-medium">{row.name}</p>
                        <p className="text-xs text-coop-gray-600">Artikelnr {row.articleNumber}</p>
                        <ul className="mt-1 text-xs space-y-0.5 list-disc list-inside text-destructive">
                          {issues.map((issue, i) => (
                            <li key={i}>{issue}</li>
                          ))}
                        </ul>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {!hasDiscrepancies && (
              <p className="text-sm text-success">
                Inga avvikelser — alla levererade artiklar är kontrollerade.
              </p>
            )}
          </div>
        </section>
      ) : (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">Steg 2: Kontrollera leveransen</h2>
              <p className="text-sm text-coop-gray-600">
                Order {activeOrder?.externalOrderID ?? selectedOrder}. Skanna med handdatorns
                streckkodsläsare eller använd kameran.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-md border border-coop-gray-300 px-4 py-2 text-sm hover:bg-coop-gray-100"
              >
                Tillbaka till steg 1
              </button>

              {allDeliverableCompleted && deliverableRows.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="rounded-md bg-green-600 px-4 py-2 text-white transition-colors hover:bg-green-700"
                >
                  Klar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  disabled={!allDeliverableCompleted}
                  className="rounded-md border border-coop-gray-300 px-4 py-2 text-sm text-coop-gray-600 hover:bg-coop-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Klar
                </button>
              )}
              <div className="hidden md:inline-block">
                <BarcodeScanButton onScan={handleScan} />
              </div>
            </div>
          </div>

          {/* Senast skannad banner */}
          {lastScanned && (
            <div
              className="sticky top-[96px] z-10 flex items-center gap-2 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900 shadow-sm"
              style={{ position: "sticky" }}
            >
              <span className="font-medium">Senast skannad:</span>{" "}
              <span className="font-semibold">{lastScanned.name}</span>
              <span className="text-coop-gray-600">· {lastScanned.articleNumber}</span>
              <button
                type="button"
                onClick={() => {
                  const row = allRows.find(
                    (r) => `${selectedOrder}-${r.articleNumber}` === lastScanned.key,
                  );
                  if (!row) return;
                  removeScanUnit(row, lastScanned.type, lastScanned.unitName);
                  setLastScanned(null);
                }}
                className="ml-2 flex shrink-0 items-center justify-center rounded-md border border-green-300 px-1.5 py-0.5 text-xs font-bold text-green-900 hover:bg-green-100"
              >
                −1
              </button>
            </div>
          )}

          {/* Färdiga section */}
          <div className="rounded-xl border border-coop-gray-200 bg-white overflow-hidden shadow-sm">
            <button
              type="button"
              onClick={() => setCompletedExpanded((v) => !v)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-base font-medium text-coop-gray-900 hover:bg-coop-gray-50"
              aria-expanded={completedExpanded}
            >
              {completedExpanded ? (
                <ChevronUp className="h-5 w-5 shrink-0" />
              ) : (
                <ChevronDown className="h-5 w-5 shrink-0" />
              )}
              Färdiga ({completedCards.length})
            </button>
            {completedExpanded && (
              <div className="divide-y border-t border-coop-gray-200">
                {completedCards.map((row) => {
                  const key = `${selectedOrder}-${row.articleNumber}`;
                  const totals = scannedAmounts[key] ?? { dfp: 0, kfp: 0 };
                  const kfpPerDfp = getKfpPerDfp(row.unitQuantity);
                  const unitName = getUnitName(row);
                  const imageUrl = productImages[row.articleNumber] ?? null;

                  return (
                    <div key={row.articleNumber} className="p-3 flex gap-3">
                      {imageUrl ? (
                        <img
                          src={imageUrl}
                          alt={row.name}
                          className="shrink-0 rounded-lg w-16 h-16 object-contain border border-coop-gray-200 bg-white"
                        />
                      ) : (
                        <div className="shrink-0 flex h-16 w-16 items-center justify-center rounded-lg border border-coop-gray-200 bg-coop-gray-100 text-coop-gray-900 text-sm">
                          –
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline gap-1">
                          <span className="font-semibold text-emerald-900 text-base">
                            {row.name}
                          </span>
                          <span className="text-sm text-emerald-800">{row.articleNumber}</span>
                        </div>
                        <p className="text-sm text-emerald-800">{formatScanned(totals, row)}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => removeScanUnit(row, "dfp", unitName)}
                          className="flex h-12 w-12 items-center justify-center rounded-md border border-coop-gray-300 bg-white text-base font-bold text-coop-gray-1000 hover:bg-coop-gray-100"
                        >
                          −
                        </button>
                        <button
                          type="button"
                          onClick={() => addScanUnit(row, "dfp", unitName)}
                          className="flex h-12 w-12 items-center justify-center rounded-md bg-green-600 text-base font-bold text-white hover:bg-green-700"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Ej levererat enligt SMD section */}
          {notDeliveredRows.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 overflow-hidden shadow-sm">
              <button
                type="button"
                onClick={() => setNotDeliveredExpanded((v) => !v)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-base font-medium text-amber-900 hover:bg-amber-100"
                aria-expanded={notDeliveredExpanded}
              >
                {notDeliveredExpanded ? (
                  <ChevronUp className="h-5 w-5 shrink-0" />
                ) : (
                  <ChevronDown className="h-5 w-5 shrink-0" />
                )}
                Ej levererat enligt SMD ({notDeliveredRows.length})
              </button>
              {notDeliveredExpanded && (
                <div className="divide-y border-t border-amber-200">
                  {notDeliveredRows.map((row) => {
                    const key = `${selectedOrder}-${row.articleNumber}`;
                    const totals = scannedAmounts[key] ?? { dfp: 0, kfp: 0 };
                    const unitName = getUnitName(row);
                    const imageUrl = productImages[row.articleNumber] ?? null;

                    return (
                      <div key={row.articleNumber} className="p-3 flex gap-3">
                        {imageUrl ? (
                          <img
                            src={imageUrl}
                            alt={row.name}
                            className="shrink-0 rounded-lg w-16 h-16 object-contain border border-amber-200 bg-white"
                          />
                        ) : (
                          <div className="shrink-0 flex h-16 w-16 items-center justify-center rounded-lg border border-amber-200 bg-amber-100 text-amber-900 text-sm">
                            –
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline gap-1">
                            <span className="font-medium text-amber-900 text-base">{row.name}</span>
                            <span className="text-sm text-amber-800">{row.articleNumber}</span>
                          </div>
                          <p className="text-sm text-amber-800">
                            Ej levererad enligt SMD · skannat: {formatScanned(totals, row)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => removeScanUnit(row, "dfp", unitName)}
                            className="flex h-12 w-12 items-center justify-center rounded-md border border-coop-gray-300 bg-white text-base font-bold text-coop-gray-1000 hover:bg-coop-gray-100"
                          >
                            −
                          </button>
                          <button
                            type="button"
                            onClick={() => addScanUnit(row, "dfp", unitName)}
                            className="flex h-12 w-12 items-center justify-center rounded-md bg-amber-600 text-base font-bold text-white hover:bg-amber-700"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Search / filter */}
          <div className="rounded-md border border-coop-gray-300 p-3">
            <label
              htmlFor="smd-scan-search"
              className="mb-1 block text-sm font-medium text-coop-gray-900"
            >
              Sök artikel eller artikelnummer
            </label>
            <input
              id="smd-scan-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Sök…"
              className="w-full rounded-md border border-coop-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-green-600"
            />
          </div>

          {/* Icke klara artiklar (collapsible) */}
          <div className="rounded-xl border border-coop-gray-200 bg-white overflow-hidden shadow-sm">
            <button
              type="button"
              onClick={() => setNonDoneExpanded((v) => !v)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-base font-medium text-coop-gray-900 hover:bg-coop-gray-50"
              aria-expanded={nonDoneExpanded}
            >
              {nonDoneExpanded ? (
                <ChevronUp className="h-5 w-5 shrink-0" />
              ) : (
                <ChevronDown className="h-5 w-5 shrink-0" />
              )}
              Icke klara ({activeCards.length})
            </button>
            {nonDoneExpanded && (
              <div className="divide-y border-t border-coop-gray-200">
                {activeCards.length > 0 ? (
                  <div className="grid gap-3">
                    {activeCards.map((row) => {
                      const key = `${selectedOrder}-${row.articleNumber}`;
                      const totals = scannedAmounts[key] ?? { dfp: 0, kfp: 0 };
                      const kfpPerDfp = getKfpPerDfp(row.unitQuantity);
                      const unitName = getUnitName(row);
                      const hasEan = Object.values(productLookup).some(
                        (match) => match?.articleNumber === row.articleNumber,
                      );
                      const imageUrl = productImages[row.articleNumber] ?? null;

                      return (
                        <div
                          key={row.articleNumber}
                          className="rounded-xl border border-coop-gray-200 bg-white p-3 shadow-sm"
                        >
                          <div className="flex gap-3">
                            {imageUrl ? (
                              <img
                                src={imageUrl}
                                alt={row.name}
                                className="shrink-0 rounded-lg w-20 h-20 object-contain border border-coop-gray-200 bg-white"
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  target.style.display = "none";
                                  const fallback = target.nextElementSibling as HTMLElement | null;
                                  if (fallback) fallback.style.display = "flex";
                                }}
                              />
                            ) : null}
                            {!imageUrl || true ? (
                              <div
                                className="shrink-0 flex h-20 w-20 items-center justify-center rounded-lg border border-coop-gray-200 bg-coop-gray-100 text-coop-gray-900 text-sm"
                                style={{ display: imageUrl ? "none" : "flex" }}
                              >
                                Foto saknas
                              </div>
                            ) : null}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-baseline gap-1">
                                <span className="font-semibold text-coop-gray-1000 text-base">
                                  {row.name}
                                </span>
                                <span className="text-sm text-coop-gray-900">
                                  {row.articleNumber}
                                </span>
                              </div>
                              <p className="text-sm text-coop-gray-900">
                                {row.unitQuantity ? `Förpackning: ${row.unitQuantity}` : ""}
                              </p>
                              {!hasEan && (
                                <p className="mt-0.5 text-sm font-medium text-red-700">
                                  EAN-kod saknas
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1">
                              <span className="text-sm font-medium text-coop-gray-900">
                                Skannat:
                              </span>
                              <span className="text-lg font-bold text-coop-gray-1000">
                                {formatScanned(totals, row)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => removeScanUnit(row, "dfp", unitName)}
                                disabled={totals.dfp <= 0 && totals.kfp <= 0}
                                className="flex h-12 w-12 items-center justify-center rounded-md border border-coop-gray-300 bg-white text-base font-bold text-coop-gray-1000 hover:bg-coop-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
                                aria-label="Minska antal"
                              >
                                −
                              </button>
                              <button
                                type="button"
                                onClick={() => addScanUnit(row, "dfp", unitName)}
                                className="flex h-12 w-12 items-center justify-center rounded-md bg-green-600 text-base font-bold text-white hover:bg-green-700"
                                aria-label="Öka antal"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          <div className="mt-2 text-sm text-coop-gray-900">
                            {row.deliveredAmount === null
                              ? "Levererad enligt SMD: uppgift saknas"
                              : `Förväntat: ${row.deliveredAmount} ${unitName}`}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-md border border-coop-gray-300 p-4 text-sm text-center text-coop-gray-900">
                    Inga återstående artiklar att skanna.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Floating Klar button - desktop only, alltid enabled */}
          {step === 2 && !isMobile && (
            <button
              type="button"
              onClick={() => setStep(3)}
              className="rounded-md bg-green-600 px-4 py-2 text-white transition-colors hover:bg-green-700"
            >
              Klar
            </button>
          )}

          {/* Floating kamera-knapp - alltid synlig under Steg 2 på mobile */}
          {step === 2 && isMobile && (
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              className="fixed bottom-20 right-20 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-green-600 text-white shadow-lg transition-colors hover:bg-green-700"
              aria-label="Scanna med kamera"
              title="Scanna med kamera"
            >
              <Camera className="h-6 w-6" />
              {cameraOpen && (
                <React.Suspense fallback={null}>
                  <CameraScanner
                    onScan={(code) => {
                      setCameraOpen(false);
                      handleScan(code);
                    }}
                    onClose={() => setCameraOpen(false)}
                  />
                </React.Suspense>
              )}
            </button>
          )}

          {/* Static Klar button - desktop only, alltid enabled */}
          {step === 2 && !isMobile && (
            <button
              type="button"
              onClick={() => {
                if (!allDeliverableCompleted) {
                  setShowScanConfirm(true);
                } else {
                  setStep(3);
                }
              }}
              className="fixed bottom-20 right-20 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-green-600 text-white shadow-lg transition-colors hover:bg-green-700"
            >
              Klar
            </button>
          )}

          {/* Barcode scan button on desktop */}
          {step === 2 && !isMobile && (
            <div className="hidden md:inline-block">
              <BarcodeScanButton onScan={handleScan} />
            </div>
          )}
        </section>
      )}

      {/* Confirmation dialog for incomplete scan when Klar clicked */}
      {showScanConfirm && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setShowScanConfirm(false);
              setStep(3);
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Skanning inte full</DialogTitle>
              <DialogDescription>
                {allDeliverableCompleted
                  ? "Alla artiklar har skannats"
                  : `${deliverableRows.filter((row) => !isCompleted(row, scannedAmounts[`${selectedOrder}-${row.articleNumber}`] ?? { dfp: 0, kfp: 0 })).length} artiklar kvar att skanna`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <button
                type="button"
                onClick={() => {
                  setShowScanConfirm(false);
                  setStep(3);
                }}
                className="rounded-md bg-green-600 px-4 py-2 text-white transition-colors hover:bg-green-700"
              >
                Bekräfta
              </button>
              <button
                type="button"
                onClick={() => setShowScanConfirm(false)}
                className="rounded-md border border-coop-gray-300 px-4 py-2 text-sm text-coop-gray-600 hover:bg-coop-gray-100"
              >
                Avbryt
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <Dialog
        open={pendingScan !== null}
        onOpenChange={(open) => {
          if (!open) closeScanDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendingScan?.isRepeat ? "EAN-koden har redan skannats" : "Bekräfta hittat antal"}
            </DialogTitle>
            <DialogDescription>
              {pendingScan
                ? `${pendingScan.row.name} · ${pendingScan.type.toUpperCase()} · EAN ${pendingScan.code}`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {pendingScan &&
            (pendingScan.isRepeat ? (
              <div className="space-y-4">
                <p className="text-sm text-coop-gray-600">
                  Hittills har {pendingScan.currentUnitCount} {pendingScan.type.toUpperCase()}{" "}
                  registrerats för den här EAN-koden. Vill du lägga till eller ändra totalen?
                </p>
                <div className="space-y-2">
                  <label htmlFor="smd-add-quantity" className="block text-sm font-medium">
                    Antal att lägga till
                  </label>
                  <input
                    id="smd-add-quantity"
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    value={addQuantity}
                    onChange={(event) => setAddQuantity(event.target.value)}
                    className="w-full rounded-md border border-coop-gray-300 px-3 py-2"
                  />
                  <button
                    type="button"
                    onClick={() => confirmScanCount("add", addQuantity)}
                    className="w-full rounded-md bg-green-600 px-4 py-2 text-white hover:bg-green-700"
                  >
                    Lägg till antal
                  </button>
                </div>
                <div className="space-y-2">
                  <label htmlFor="smd-total-quantity" className="block text-sm font-medium">
                    Ny total för den här EAN-koden
                  </label>
                  <input
                    id="smd-total-quantity"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={totalQuantity}
                    onChange={(event) => setTotalQuantity(event.target.value)}
                    className="w-full rounded-md border border-coop-gray-300 px-3 py-2"
                  />
                  <button
                    type="button"
                    onClick={() => confirmScanCount("set", totalQuantity)}
                    className="w-full rounded-md border border-coop-gray-300 px-4 py-2 hover:bg-coop-gray-100"
                  >
                    Ändra totalen
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-coop-gray-600">
                  Hur många {pendingScan.type.toUpperCase()} har du hittat hittills?
                </p>
                <label htmlFor="smd-first-quantity" className="block text-sm font-medium">
                  Totalt hittat antal
                </label>
                <input
                  id="smd-first-quantity"
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={totalQuantity}
                  onChange={(event) => setTotalQuantity(event.target.value)}
                  className="w-full rounded-md border border-coop-gray-300 px-3 py-2"
                />
                <button
                  type="button"
                  onClick={() => confirmScanCount("set", totalQuantity)}
                  className="w-full rounded-md bg-green-600 px-4 py-2 text-white hover:bg-green-700"
                >
                  Bekräfta antal
                </button>
              </div>
            ))}

          <DialogFooter>
            <button
              type="button"
              onClick={closeScanDialog}
              className="rounded-md border border-coop-gray-300 px-4 py-2 hover:bg-coop-gray-100"
            >
              Avbryt
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {kfpScanPending !== null && (
        <Dialog open onOpenChange={closeKfpDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Skannad k-pack</DialogTitle>
              <DialogDescription>
                Hur vill du registrera {kfpScanPending.row.name}?
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  addScanUnit(kfpScanPending.row, "kfp", kfpScanPending.unitName);
                  closeKfpDialog();
                }}
                className="w-full rounded-md border border-coop-gray-300 px-4 py-2 text-sm hover:bg-coop-gray-100"
              >
                Lös k-pack (+1 k-pack)
              </button>
              <button
                type="button"
                onClick={() => {
                  addScanUnit(kfpScanPending.row, "dfp", kfpScanPending.unitName);
                  closeKfpDialog();
                }}
                className="w-full rounded-md bg-green-600 px-4 py-2 text-sm text-white hover:bg-green-700"
              >
                Hel {kfpScanPending.unitName} (+1)
              </button>
            </div>
            <DialogFooter>
              <button
                type="button"
                onClick={closeKfpDialog}
                className="rounded-md border border-coop-gray-300 px-4 py-2 hover:bg-coop-gray-100"
              >
                Avbryt
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
