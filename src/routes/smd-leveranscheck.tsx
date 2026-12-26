import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { BarcodeScanButton } from "@/components/barcode-scan-button";
import { PageHeader } from "@/components/page-header";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useBarcodeContext } from "@/lib/barcode-context";
import { checkExtensionInstalled, retryFetchViaProxy } from "@/lib/sap-proxy";
import { supabase } from "@/lib/supabase";
import {
  applySmdScanCount,
  getKfpPerDfp,
  type SmdScanAction,
  type SmdScanTotals,
  type SmdScanUnit,
} from "@/lib/smd-leveranscheck";

export const Route = createFileRoute("/smd-leveranscheck")({
  component: SMDLeveransCheckPage,
});

type SmdOrderRow = {
  name: string;
  articleNumber: string;
  unitQuantity: string;
  orderedQuantity: string;
  deliveredAmount: number | null;
  link: { href: string } | null;
};

type SmdOrder = {
  orderId: string;
  externalOrderID: string;
  orderDate: string;
  orderStatus: string;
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

      const deliveredAmount =
        rawRow.deliveredAmount == null ? null : Number(rawRow.deliveredAmount);
      if (deliveredAmount !== null && !Number.isFinite(deliveredAmount)) {
        throw new Error(
          `Order ${orderIndex + 1}, artikel ${rawRow.articleNumber} har en ogiltig levererad mängd.`,
        );
      }

      const link =
        isRecord(rawRow.link) && typeof rawRow.link.href === "string"
          ? { href: rawRow.link.href }
          : null;

      return {
        name: toDisplayString(rawRow.name, rawRow.articleNumber),
        articleNumber: rawRow.articleNumber,
        unitQuantity: toDisplayString(rawRow.unitQuantity, ""),
        orderedQuantity: toDisplayString(rawRow.orderedQuantity),
        deliveredAmount,
        link,
      };
    });

    return {
      orderId: rawOrder.orderId,
      externalOrderID: toDisplayString(rawOrder.externalOrderID, rawOrder.orderId),
      orderDate: toDisplayString(rawOrder.orderDate),
      orderStatus: toDisplayString(rawOrder.orderStatus),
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

function getLocalDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function SMDLeveransCheckPage() {
  const { onScan } = useBarcodeContext();
  const navigate = useNavigate();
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
  const scannedAmountsRef = useRef<Record<string, ScanTotals>>({});
  const pendingScanRef = useRef<PendingScan | null>(null);
  const scanWriteQueues = useRef(new Map<string, Promise<void>>());
  const unknownConversionWarnings = useRef(new Set<string>());
  const [fetchingData, setFetchingData] = useState(false);
  const [preparingOrder, setPreparingOrder] = useState(false);
  const [orderFetched, setOrderFetched] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [dateFilter, setDateFilter] = useState(getLocalDate);

  useEffect(() => {
    let cancelled = false;

    void checkExtensionInstalled()
      .then((installed) => {
        if (cancelled) return;
        setExtensionStatus(installed ? "ready" : "missing");
        if (!installed) {
          const detail =
            "Öppna StoreFlow i Chrome på datorn och kontrollera att Intern Proxy Bridge-tillägget är installerat och aktivt.";
          console.error("[SMD-leveranscheck] Chrome-tillägget saknas eller svarar inte.", {
            extensionInstalled: false,
          });
          toast.error("SMD-kopplingen är inte tillgänglig", { description: detail });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setExtensionStatus("missing");
        console.error("[SMD-leveranscheck] Kunde inte kontrollera Chrome-tillägget.", error);
        toast.error("Kunde inte kontrollera SMD-kopplingen", {
          description: getErrorMessage(error),
        });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const fetchOrderHistory = async () => {
    if (!dateFilter) {
      toast.error("Välj ett datum innan du hämtar order.");
      return;
    }

    setFetchingData(true);
    setOrderRows([]);
    setOrderFetched(false);
    setSelectedOrder("");
    setStep(1);

    const endpoint = new URL("https://www.smdlogistics.se/api/order");
    endpoint.search = new URLSearchParams({
      pageIndex: "1",
      showMyOrders: "false",
      pageSize: "10",
      customerNumber: "",
      fromDate: dateFilter,
      toDate: "",
      sortDescending: "true",
    }).toString();

    try {
      console.info("[SMD-leveranscheck] Hämtar orderhistorik.", {
        endpoint: endpoint.toString(),
        date: dateFilter,
      });
      const response = await retryFetchViaProxy(endpoint.toString(), "GET", {});
      if (!response.success) throw new Error(response.error || "SMD-proxyn rapporterade ett fel.");
      if (response.status == null || response.status >= 400) {
        throw new Error(`SMD svarade med HTTP ${response.status ?? "okänd status"}.`);
      }
      if (!response.data) throw new Error("SMD svarade utan orderdata.");

      const orders = parseOrderHistory(response.data);
      setOrderRows(orders);
      setOrderFetched(true);
      console.info("[SMD-leveranscheck] Orderhistorik hämtad.", {
        date: dateFilter,
        orderCount: orders.length,
      });
      if (orders.length === 0) {
        toast.info("Inga SMD-order hittades för datumet", {
          description: "Kontrollera datumet eller prova att hämta order igen.",
        });
      } else {
        toast.success(`${orders.length} order från SMD hämtades.`);
      }
    } catch (error) {
      const detail = getErrorMessage(error);
      console.error("[SMD-leveranscheck] Kunde inte hämta orderhistorik.", {
        endpoint: endpoint.toString(),
        date: dateFilter,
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

    const response = await retryFetchViaProxy(productUrl.toString(), "GET", {});
    if (!response.success) throw new Error(response.error || "SMD-proxyn rapporterade ett fel.");
    if (response.status == null || response.status >= 400) {
      throw new Error(`SMD svarade med HTTP ${response.status ?? "okänd status"}.`);
    }

    const document = new DOMParser().parseFromString(response.data ?? "", "text/html");
    const productInfo = document.querySelector("section.tab__content-container")?.textContent ?? "";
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

    const { error } = await supabase
      .from("smd_leveranscheck_ean_cache")
      .upsert(eans, { onConflict: "article_number,ean_type" });
    if (error) throw error;
    return eans;
  };

  const prepareOrder = async () => {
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
      for (const cached of (cacheResult.data ?? []) as EanCacheRow[]) {
        if (cached.ean_type !== "dfp" && cached.ean_type !== "kfp") continue;
        addEanMatch(lookup, cached.ean_code, {
          articleNumber: cached.article_number,
          type: cached.ean_type,
        });
        const types = cachedTypes.get(cached.article_number) ?? new Set<string>();
        types.add(cached.ean_type);
        cachedTypes.set(cached.article_number, types);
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
        if (types?.has("dfp") && types.has("kfp")) continue;
        try {
          const fetchedEans = await fetchEansFromProduct(row);
          for (const ean of fetchedEans) {
            addEanMatch(lookup, ean.ean_code, {
              articleNumber: ean.article_number,
              type: ean.ean_type,
            });
          }
        } catch (error) {
          const detail = getErrorMessage(error);
          eanErrors.push(`${row.articleNumber}: ${detail}`);
          console.error("[SMD-leveranscheck] Kunde inte läsa produktens EAN-koder.", {
            orderId: selectedOrder,
            articleNumber: row.articleNumber,
            error,
          });
        }
      }

      setProductLookup(lookup);
      setStep(2);
      console.info("[SMD-leveranscheck] Orderkontrollen är förberedd.", {
        orderId: selectedOrder,
        articleCount: order.orderRows.length,
        eanCount: Object.values(lookup).filter(Boolean).length,
      });
      if (eanErrors.length > 0) {
        toast.error("Vissa EAN-koder kunde inte hämtas", {
          description: eanErrors.join("\n"),
        });
      } else {
        toast.success("Orderkontrollen är klar.");
      }
    } catch (error) {
      console.error("[SMD-leveranscheck] Kunde inte förbereda orderkontrollen.", {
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

    const updated = { ...scannedAmountsRef.current, [key]: next };
    scannedAmountsRef.current = updated;
    setScannedAmounts(updated);

    const kfpPerDfp = getKfpPerDfp(pending.row.unitQuantity);
    const scannedDfp = next.dfp + (kfpPerDfp ? next.kfp / kfpPerDfp : 0);
    const write = (scanWriteQueues.current.get(key) ?? Promise.resolve())
      .then(async () => {
        const { error } = await supabase.from("smd_leveranscheck_checks").upsert(
          {
            order_id: pending.orderId,
            article_number: pending.row.articleNumber,
            expected_dfp: pending.row.deliveredAmount ?? 0,
            scanned_dfp: scannedDfp,
            scanned_kfp: next.kfp,
          },
          { onConflict: "order_id,article_number" },
        );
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

    console.info("[SMD-leveranscheck] Skannat antal bekräftat.", {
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
      toast.info("KFP har registrerats separat", {
        description:
          "Orderinformationen saknar omräkning för denna artikel. Kontrollera mängden manuellt.",
      });
    }
    closeScanDialog();
  };

  const handleScan = useCallback(
    (rawCode: string) => {
      if (step !== 2 || !selectedOrder) return;
      if (pendingScanRef.current) {
        console.warn(
          "[SMD-leveranscheck] Skanning ignorerades medan bekräftelsedialogen är öppen.",
          {
            code: rawCode,
          },
        );
        return;
      }

      const code = rawCode.trim().replace(/\s/g, "");
      const match = productLookup[code];
      if (match === null) {
        console.error("[SMD-leveranscheck] Skannad EAN-kod är tvetydig.", { code, selectedOrder });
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
        toast.error("EAN-koden matchar ingen artikel i ordern", {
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
        toast.error("Artikeln finns inte i den valda ordern", {
          description: `Artikelnummer: ${match.articleNumber}`,
        });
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
    [orderRows, productLookup, selectedOrder, step],
  );

  useEffect(() => {
    if (step !== 2) return;
    return onScan(handleScan);
  }, [handleScan, onScan, step]);

  const activeOrder = orderRows.find((order) => order.orderId === selectedOrder);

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

      {extensionStatus === "checking" ? (
        <p role="status" className="py-8 text-center text-coop-gray-600">
          Kontrollerar anslutningen till SMD …
        </p>
      ) : extensionStatus === "missing" ? (
        <section className="rounded-md border border-coop-gray-300 p-5">
          <h2 className="mb-2 text-lg font-semibold">SMD-kopplingen är inte tillgänglig</h2>
          <p className="mb-4 text-sm text-coop-gray-600">
            Öppna StoreFlow i Chrome på datorn och kontrollera att Intern Proxy Bridge-tillägget är
            installerat och aktivt. Därefter kan du hämta order från SMD.
          </p>
          <button
            type="button"
            onClick={() => navigate({ to: "/" })}
            className="rounded-md bg-green-600 px-4 py-2 text-white hover:bg-green-700"
          >
            Till startsidan
          </button>
        </section>
      ) : step === 1 ? (
        <section className="space-y-5">
          <div>
            <h2 className="mb-2 text-xl font-bold">Steg 1: Hämta och välj order</h2>
            <p className="mb-3 text-sm text-coop-gray-600">
              Välj datum och hämta orderhistoriken från SMD. Välj sedan den order som ska
              kontrolleras.
            </p>
            <label htmlFor="smd-date" className="mb-1 block text-sm font-medium">
              Orderdatum
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="smd-date"
                type="date"
                value={dateFilter}
                onChange={(event) => setDateFilter(event.target.value)}
                className="rounded-md border border-coop-gray-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => void fetchOrderHistory()}
                disabled={fetchingData}
                className="rounded-md bg-green-600 px-4 py-2 text-white transition-colors hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {fetchingData
                  ? "Hämtar order …"
                  : orderFetched
                    ? "Hämta order igen"
                    : "Hämta SMD-order"}
              </button>
            </div>
          </div>

          {orderFetched && orderRows.length === 0 && (
            <p role="status" className="rounded-md border border-coop-gray-300 p-4 text-sm">
              Inga order hittades för det valda datumet.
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
                    {order.externalOrderID} — {order.orderStatus} ({order.orderDate})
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
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-md border border-coop-gray-300 px-4 py-2 text-sm hover:bg-coop-gray-100"
            >
              Tillbaka till steg 1
            </button>
          </div>

          <div className="flex items-center gap-3 rounded-md border border-coop-gray-300 p-3">
            <BarcodeScanButton onScan={handleScan} />
            <p className="text-sm text-coop-gray-600">
              Bekräfta antal efter varje skanning. Om samma EAN skannas igen kan du lägga till antal
              eller ändra totalen.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-coop-gray-100">
                  <th className="border p-2 text-left">Artikel</th>
                  <th className="border p-2 text-center">Beställd</th>
                  <th className="border p-2 text-center">Levererad enligt SMD</th>
                  <th className="border p-2 text-center">Skannad</th>
                  <th className="border p-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {activeOrder?.orderRows.map((row) => {
                  const key = `${selectedOrder}-${row.articleNumber}`;
                  const totals = scannedAmounts[key] ?? { dfp: 0, kfp: 0 };
                  const kfpPerDfp = getKfpPerDfp(row.unitQuantity);
                  const scannedDfp = totals.dfp + (kfpPerDfp ? totals.kfp / kfpPerDfp : 0);
                  const expected = row.deliveredAmount;
                  const difference = expected === null ? null : expected - scannedDfp;
                  const status =
                    totals.dfp === 0 && totals.kfp === 0
                      ? "Ej skannad"
                      : expected === null
                        ? "Kan inte jämföra mängden"
                        : Math.abs(difference ?? 0) < 0.01
                          ? "Stämmer"
                          : totals.kfp > 0 && !kfpPerDfp
                            ? "Omräkning saknas"
                            : difference !== null && difference > 0
                              ? `Kvar att skanna: ${difference.toFixed(2)}`
                              : `Överskott: ${Math.abs(difference ?? 0).toFixed(2)}`;
                  const hasEan = Object.values(productLookup).some(
                    (match) => match?.articleNumber === row.articleNumber,
                  );
                  const scannedLabel = [
                    totals.dfp > 0 ? `${totals.dfp} DFP` : "",
                    totals.kfp > 0 ? `${totals.kfp} KFP` : "",
                  ]
                    .filter(Boolean)
                    .join(" + ");

                  return (
                    <tr key={row.articleNumber} className="border-t">
                      <td className="border p-2">
                        <span className="font-medium">{row.name}</span>
                        <br />
                        <small>Artikelnr: {row.articleNumber}</small>
                        {row.unitQuantity && (
                          <>
                            <br />
                            <small>Förpackning: {row.unitQuantity}</small>
                          </>
                        )}
                        {!hasEan && (
                          <>
                            <br />
                            <small className="text-red-700">EAN-kod saknas</small>
                          </>
                        )}
                      </td>
                      <td className="border p-2 text-center">{row.orderedQuantity}</td>
                      <td className="border p-2 text-center">
                        {expected === null ? "Uppgift saknas" : expected}
                      </td>
                      <td className="border p-2 text-center">{scannedLabel || "–"}</td>
                      <td className="border p-2 text-center">{status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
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
    </div>
  );
}
