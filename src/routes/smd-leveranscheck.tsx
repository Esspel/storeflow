import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { BarcodeScanButton } from "@/components/barcode-scan-button";
import { useBarcodeContext } from "@/lib/barcode-context";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { checkExtensionInstalled } from "@/lib/sap-proxy";

export const Route = createFileRoute("/smd-leveranscheck")({
  component: SMDLeveransCheckPage,
});

function SMDLeveransCheckPage() {
  const { onScan, openCameraScanner } = useBarcodeContext();
  const navigate = useNavigate();

  type SmdOrderRow = {
    brand: string | null;
    name: string;
    quantityString: string;
    orderedQuantity: string;
    articleNumber: string;
    deliveryId: string;
    unitQuantity: string;
    imageUrl: string;
    notDelivered: boolean;
    deliveredAmount: number;
    link: { href: string; accessibleByUser: boolean } | null;
  };
  type SmdOrder = {
    orderId: string;
    externalOrderID: string;
    orderDate: string;
    orderStatus: string;
    orderRows: SmdOrderRow[];
  };

  const [selectedOrder, setSelectedOrder] = useState<string | null>(null);
  const [orderRows, setOrderRows] = useState<SmdOrder[]>([]);
  const [productLookup, setProductLookup] = useState<Record<string, string>>({});
  const [scannedAmounts, setScannedAmounts] = useState<Record<string, number>>({}); // orderRow-key -> scanned DFP units
  const [loading, setLoading] = useState(false);
  const [fetchingData, setFetchingData] = useState(false);
  const [extensionInstalled, setExtensionInstalled] = useState(false);
  const [orderFetched, setOrderFetched] = useState(false);

  // Check if Chrome extension is installed
  useEffect(() => {
    checkExtensionInstalled().then((installed) => setExtensionInstalled(installed));
  }, []);

  // Ladda sparade skannade mängder för vald order från Supabase (persistens mellan sessioner)
  useEffect(() => {
    if (!selectedOrder) return;
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase
        .from("smd_leveranscheck_checks")
        .select("article_number, scanned_dfp")
        .eq("order_id", selectedOrder);

      if (cancelled || error) return;

      const restored: Record<string, number> = {};
      for (const row of data ?? []) {
        restored[`${selectedOrder}-${row.article_number}`] = Number(row.scanned_dfp);
      }
      setScannedAmounts((prev) => ({ ...prev, ...restored }));
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedOrder]);

  // Hämta orderhistorik från SMD (via Chrome Extension proxy som hanterar credentials: include)
  const fetchOrderHistory = async () => {
    if (!extensionInstalled) return;

    setFetchingData(true);
    try {
      const response = await fetch(
        "https://www.smdlogistics.se/api/order?pageIndex=1&showMyOrders=false&pageSize=10&customerNumber=&fromDate=&toDate=&sortDescending=true",
        {
          method: "GET",
          headers: {
            accept: "*/*",
            "accept-language": "sv,en;q=0.9,en-GB;q=0.8,en-US;q=0.7,sv-SE;q=0.6",
            "litium-request-context": JSON.stringify({
              channelSystemId: "91771005-1c99-4ff6-b5ee-3a2beae0b188",
              currentPageSystemId: "a897fc53-0c68-42a7-a520-bf4fb322605b",
            }),
            priority: "u=1, i",
          },
          credentials: "include",
        },
      );

      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const data = await response.json();
      setOrderRows(data.orders ?? []);
      setOrderFetched(true);
    } catch (error) {
      console.error("Failed to fetch order history:", error);
    } finally {
      setFetchingData(false);
    }
  };

  // Hämta EAN-koder från SMD:s produkt-sida (DFP + KFP) och cacha i Supabase
  const fetchEANFromProduct = async (href: string, articleNumber: string) => {
    try {
      const fullUrl = `https://www.smdlogistics.se${href}`;
      const response = await fetch(fullUrl, {
        method: "GET",
        headers: {
          accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
          "accept-language": "sv,en;q=0.9,en-GB;q=0.8,en-US;q=0.7,sv-SE;q=0.6",
          priority: "u=0, i",
          "upgrade-insecure-requests": "1",
        },
        credentials: "include",
      });

      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const html = await response.text();
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");

      const section = doc.querySelector(
        "section.tab__content-container h2.product-info__title",
      )?.parentElement;
      if (section) {
        // textContent slår bort <br/> så matcha mot ren text: "Ean-kod DFP 7310870771942"
        const text = section.textContent || "";
        const dfpMatch = text.match(/Ean-kod DFP[^0-9]*(\d+)/);
        const kfpMatch = text.match(/Ean-kod KFP[^0-9]*(\d+)/);

        if (dfpMatch) {
          const code = dfpMatch[1];
          setProductLookup((prev) => ({ ...prev, [`dfp-${code}`]: code }));
          await supabase
            .from("smd_leveranscheck_ean_cache")
            .upsert(
              { article_number: articleNumber, ean_type: "dfp", ean_code: code },
              { onConflict: "article_number,ean_type" },
            );
        }
        if (kfpMatch) {
          const code = kfpMatch[1];
          setProductLookup((prev) => ({ ...prev, [`kfp-${code}`]: code }));
          await supabase
            .from("smd_leveranscheck_ean_cache")
            .upsert(
              { article_number: articleNumber, ean_type: "kfp", ean_code: code },
              { onConflict: "article_number,ean_type" },
            );
        }
      }
    } catch (error) {
      console.warn("Failed to fetch EAN from product page:", error);
    }
  };

  // Hantera skannade EAN-koder (DFP eller KFP) — antas 10 KFP = 1 DFP
  const handleScan = (code: string) => {
    if (!selectedOrder) return;

    const match = matchEAN(code);
    if (!match) return;

    const orderRow = orderRows
      .find((o) => o.orderId === selectedOrder)
      ?.orderRows.find((r) => r.articleNumber?.startsWith(code));
    if (!orderRow) return;

    const key = `${selectedOrder}-${orderRow.articleNumber}`;
    // Count in KFP units (integer) to avoid floating-point drift
    const kfpMatch = orderRow.unitQuantity.match(/\((\d+)KFP\)/);
    const kfpPerDfp = kfpMatch ? Number(kfpMatch[1]) : 10;
    const added = match.type === "dfp" ? kfpPerDfp : 1; // 1 DFP = N KFP units, 1 KFP = 1 unit
    setScannedAmounts((amounts) => {
      const newAmount = (amounts[key] ?? 0) + added;
      // Persist scan to Supabase so it survives reload
      supabase
        .from("smd_leveranscheck_checks")
        .upsert(
          {
            order_id: selectedOrder,
            article_number: orderRow.articleNumber,
            expected_dfp: orderRow.deliveredAmount,
            scanned_dfp: newAmount / kfpPerDfp,
          },
          { onConflict: "order_id,article_number" },
        )
        .then(({ error }) => {
          if (error) console.error("Failed to persist scan:", error);
        });
      return { ...amounts, [key]: newAmount };
    });
  };

  // Matcha skannad kod mot cached EAN-koder (DFP/KFP)
  const matchEAN = (code: string): { type: "dfp" | "kfp"; value: string } | null => {
    const dfpKey = `dfp-${code}`;
    const kfpKey = `kfp-${code}`;

    if (productLookup[dfpKey]) return { type: "dfp", value: productLookup[dfpKey] };
    if (productLookup[kfpKey]) return { type: "kfp", value: productLookup[kfpKey] };
    return null;
  };

  // Hantera val av order
  const selectOrder = async (orderId: string) => {
    setSelectedOrder(orderId);

    // Hämta EAN-koder från varje orderrads produkt-sida
    if (extensionInstalled && orderRows.length > 0) {
      const order = orderRows.find((o) => o.orderId === orderId);
      if (order?.orderRows) {
        for (const row of order.orderRows) {
          const { data: cached } = await supabase
            .from("smd_leveranscheck_ean_cache")
            .select("ean_type, ean_code")
            .eq("article_number", row.articleNumber)
            .maybeSingle();

          if (!cached) {
            // Både DFP och KFP saknas i cachen — hämta från produkt-sidan
            await fetchEANFromProduct(row.link?.href ?? "", row.articleNumber);
          } else {
            // Cachen innehåller redan ett av typerna — se till att båda finns
            if (!cached.ean_type.includes("dfp")) {
              // Kanske redan KFP-cachad, hämta DFP
              await fetchEANFromProduct(row.link?.href ?? "", row.articleNumber);
            }
          }
        }
      }
    }
  };

  // Initial hämta
  useEffect(() => {
    if (extensionInstalled) fetchOrderHistory();
  }, [extensionInstalled]);

  if (!extensionInstalled) {
    return (
      <div className="max-w-4xl mx-auto px-5 py-8 text-center py-20">
        <div className="text-xl font-bold text-coop-gray-900 mb-2">
          Du måste gå in via chrome på datorn för att hämta dagens SMD-order
        </div>
        <div className="text-sm text-coop-gray-600 mb-4">
          Öppna StoreFlow i Chrome på datorn med Intern Proxy Bridge-tillägget installerat, sedan
          kan du hämta orderhistorik.
        </div>
        <button
          onClick={() => navigate({ to: "/" })}
          className="mt-4 bg-coop-orange-500 text-white px-4 py-2 rounded-md hover:bg-coop-orange-600 transition-colors"
        >
          Till startsidan
        </button>
      </div>
    );
  }

  if (fetchingData) {
    return (
      <div className="max-w-4xl mx-auto px-5 py-8 text-center py-20">
        <div className="text-xl font-bold text-coop-gray-900">Laddar dagens SMD-order…</div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-5 py-8">
      <PageHeader
        title="SMD-leveranscheck"
        description={
          !orderFetched
            ? "Hämta dagens orderhistorik från SMD Logistics innan du börjar avstämmningen."
            : "Kontrollera att SMD levererade varor faktiskt finns i butiken."
        }
      />

      {!orderFetched ? (
        <>
          <div className="mb-6 text-sm text-coop-gray-600">
            Orderhistorik från SMD har ännu inte hämtats idag. Klicka på "Hämta" för att hämta
            dagens order via SMD:s API.
          </div>
          <div className="mb-6">
            <button
              onClick={fetchOrderHistory}
              className="bg-coop-orange-500 text-white px-4 py-2 rounded-md hover:bg-coop-orange-600 transition-colors"
            >
              Hämta dagens SMD-order
            </button>
          </div>
        </>
      ) : (
        <>
          {/* Ready-to-check view */}
          <div className="mb-6">
            <h2 className="text-xl font-bold mb-2">Klar för leveranskontroll</h2>
            <p className="text-sm text-coop-gray-600 mb-3">
              Du kan nu öppna den här sidan på din TC52-håndscanner eller klicka på "Nästa" för att
              börja direkt i webbläsaren.
            </p>
            <button
              onClick={() => navigate({ to: "/smd-leveranscheck" })}
              className="bg-coop-orange-500 text-white px-4 py-2 rounded-md hover:bg-coop-orange-600 transition-colors"
            >
              Nästa – starta leveranskontroll
            </button>
          </div>

          <div className="mb-6">
            <BarcodeScanButton onScan={handleScan} />
            <div className="text-sm text-coop-gray-600 mt-2">
              Skanna EAN-koder för att matcha mot beställda varor (DFP/KFP). 10 KFP = 1 DFP.
            </div>
          </div>

          <div className="mb-6">
            <select
              onChange={(e) => {
                const val = e.target.value;
                if (val) selectOrder(val);
                else setSelectedOrder(null);
              }}
              className="w-full p-2 border border-coop-gray-300 rounded-md"
            >
              <option value="">Välj en order</option>
              {orderRows.map((order) => (
                <option key={order.orderId} value={order.orderId}>
                  {order.externalOrderID} — {order.orderStatus} ({order.orderDate})
                </option>
              ))}
            </select>
          </div>

          {selectedOrder && (
            <>
              <div className="mb-6">
                <h2 className="text-xl font-bold mb-2">Orderrader</h2>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-coop-gray-100">
                      <th className="border p-2 text-left">Artikel</th>
                      <th className="border p-2 text-center">Beställd</th>
                      <th className="border p-2 text-center">Levererad (SMD)</th>
                      <th className="border p-2 text-center">Skannad</th>
                      <th className="border p-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="bg-coop-gray-50">
                    {orderRows.map((order: SmdOrder) =>
                      order.orderId === selectedOrder ? (
                        <tr key={order.orderId} className="border-t border-coop-orange-500">
                          <td className="border p-2 text-left">
                            {order.orderRows.map((row: SmdOrderRow) => (
                              <div key={row.articleNumber || row.name} className="mb-1">
                                <span className="font-medium">{row.name}</span>
                                <br />
                                <small className="text-xs">Artikelnr: {row.articleNumber}</small>
                                <br />
                                <small className="text-xs">Enhet: {row.unitQuantity}</small>
                              </div>
                            ))}
                          </td>
                          <td className="border p-2 text-center">
                            {order.orderRows.map((row) => row.orderedQuantity).join(", ")}
                          </td>
                          <td className="border p-2 text-center">
                            {order.orderRows.map((row) => row.deliveredAmount).join(", ")}
                          </td>
                          <td className="border p-2 text-center">
                            {order.orderRows
                              .map((row: SmdOrderRow) => {
                                const key = `${selectedOrder}-${row.articleNumber}`;
                                const kfpMatch = row.unitQuantity.match(/\((\d+)KFP\)/);
                                const kfpPerDfp = kfpMatch ? Number(kfpMatch[1]) : 10;
                                const scannedDfp = (scannedAmounts[key] ?? 0) / kfpPerDfp;
                                if (scannedDfp > 0) return scannedDfp.toFixed(1);
                                return "-";
                              })
                              .join(", ")}
                          </td>
                          <td className="border p-2 text-center">
                            {order.orderRows
                              .map((row: SmdOrderRow) => {
                                const key = `${selectedOrder}-${row.articleNumber}`;
                                const kfpMatch = row.unitQuantity.match(/\((\d+)KFP\)/);
                                const kfpPerDfp = kfpMatch ? Number(kfpMatch[1]) : 10;
                                const scannedDfp = (scannedAmounts[key] ?? 0) / kfpPerDfp;
                                const expected = row.deliveredAmount;
                                if (scannedDfp === 0) return "";
                                if (Math.abs(scannedDfp - expected) < 0.01) return "OK";
                                return `Avvikelse ${(scannedDfp - expected).toFixed(1)}`;
                              })
                              .join(", ")}
                          </td>
                        </tr>
                      ) : null,
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mb-6">
                <h2 className="text-xl font-bold mb-2">Produktinformation</h2>
                {orderRows.length > 0 ? (
                  <div className="p-4 border border-coop-gray-300 rounded-md">
                    <p>
                      Artiklar från valda orderrader. Skanna en EAN-kod för att matcha mot
                      produktinformation från SMD:s webbplats.
                    </p>
                    <button
                      onClick={() => openCameraScanner()}
                      className="mt-2 bg-coop-orange-500 text-white px-4 py-2 rounded-md hover:bg-coop-orange-600 transition-colors"
                    >
                      Öppna kamera
                    </button>
                    <div className="mt-4 text-sm text-coop-gray-600">
                      Cachade EAN-koder:{" "}
                      {Object.entries(productLookup)
                        .map(([key, value]) => `${key}=${value}`)
                        .join(", ") || "-"}
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
