import { useMemo, useState } from "react";
import { exportCSV } from "@/lib/csv";
import {
  summarizeSmdDeliveryHistory,
  type SmdHistoryCheck,
  type SmdHistoryOrder,
} from "@/lib/smd-leveranscheck-history";

type HistoryPeriod = "all" | "7" | "30" | "90" | "custom";
type DeliverySort = "newest" | "oldest" | "deviation";
type ArticleSort = "name" | "deviation" | "expected" | "actual";

type SmdLeveranscheckHistoryProps = {
  orders: SmdHistoryOrder[];
  checks: SmdHistoryCheck[];
  isLoading: boolean;
  error: string | null;
  storeName: string;
  onBack: () => void;
  onRetry: () => void;
};

function formatDate(date: string): string {
  const normalized = date.slice(0, 10);
  const parsed = new Date(`${normalized}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("sv-SE");
}

function formatAmount(value: number): string {
  return value.toLocaleString("sv-SE", { maximumFractionDigits: 2 });
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getPeriodBounds(period: HistoryPeriod, fromDate: string, toDate: string) {
  if (period === "custom") return { fromDate, toDate };
  if (period === "all") return { fromDate: "", toDate: "" };

  const today = new Date();
  const endDate = toDateInputValue(today);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  start.setDate(start.getDate() - Number(period) + 1);
  return { fromDate: toDateInputValue(start), toDate: endDate };
}

export function SmdLeveranscheckHistory({
  orders,
  checks,
  isLoading,
  error,
  storeName,
  onBack,
  onRetry,
}: SmdLeveranscheckHistoryProps) {
  const [period, setPeriod] = useState<HistoryPeriod>("all");
  const [customFromDate, setCustomFromDate] = useState("");
  const [customToDate, setCustomToDate] = useState("");
  const [deliverySort, setDeliverySort] = useState<DeliverySort>("newest");
  const [articleSort, setArticleSort] = useState<ArticleSort>("deviation");

  const report = useMemo(() => {
    const allDeliveries = summarizeSmdDeliveryHistory(orders, checks).deliveries;
    const bounds = getPeriodBounds(period, customFromDate, customToDate);
    const invalidCustomPeriod =
      period === "custom" &&
      Boolean(bounds.fromDate && bounds.toDate && bounds.fromDate > bounds.toDate);
    const filteredDeliveries = invalidCustomPeriod
      ? []
      : allDeliveries.filter((delivery) => {
          const date = delivery.order.orderDate.slice(0, 10);
          return (
            (!bounds.fromDate || date >= bounds.fromDate) &&
            (!bounds.toDate || date <= bounds.toDate)
          );
        });
    const sortedDeliveries = [...filteredDeliveries].sort((a, b) => {
      if (deliverySort === "deviation") {
        return (
          b.varianceMagnitudeDfp - a.varianceMagnitudeDfp ||
          b.order.orderDate.localeCompare(a.order.orderDate)
        );
      }
      const dateOrder = a.order.orderDate.localeCompare(b.order.orderDate);
      return deliverySort === "oldest" ? dateOrder : -dateOrder;
    });
    const filteredOrderIds = new Set(filteredDeliveries.map((delivery) => delivery.order.orderId));
    const filteredOrders = orders.filter((order) => filteredOrderIds.has(order.orderId));
    const articles = summarizeSmdDeliveryHistory(filteredOrders, checks).articles.sort((a, b) => {
      if (articleSort === "deviation") {
        return b.varianceMagnitudeDfp - a.varianceMagnitudeDfp || a.name.localeCompare(b.name);
      }
      if (articleSort === "expected")
        return b.expectedDfp - a.expectedDfp || a.name.localeCompare(b.name);
      if (articleSort === "actual") {
        return (
          b.actualComparableDfpEquivalent - a.actualComparableDfpEquivalent ||
          a.name.localeCompare(b.name)
        );
      }
      return a.name.localeCompare(b.name, "sv-SE");
    });

    return {
      articles,
      deliveries: sortedDeliveries,
      followUpRows: sortedDeliveries.flatMap((delivery) =>
        delivery.lines
          .map((line, lineIndex) => ({ delivery, line, lineIndex }))
          .filter(
            ({ line }) =>
              line.isDiscrepancy ||
              line.isUnverified ||
              line.isUncomparable ||
              line.isMissingExpected,
          ),
      ),
      invalidCustomPeriod,
      totalExpectedDfp: filteredDeliveries.reduce((sum, delivery) => sum + delivery.expectedDfp, 0),
      totalComparableExpectedDfp: filteredDeliveries.reduce(
        (sum, delivery) => sum + delivery.expectedComparableDfp,
        0,
      ),
      totalActualDfp: filteredDeliveries.reduce(
        (sum, delivery) => sum + delivery.actualComparableDfpEquivalent,
        0,
      ),
      discrepancyCount: filteredDeliveries.reduce(
        (sum, delivery) => sum + delivery.discrepancyCount,
        0,
      ),
      unverifiedCount: filteredDeliveries.reduce(
        (sum, delivery) => sum + delivery.unverifiedCount,
        0,
      ),
      expectedUnknownCount: filteredDeliveries.reduce(
        (sum, delivery) => sum + delivery.expectedUnknownCount,
        0,
      ),
    };
  }, [articleSort, checks, customFromDate, customToDate, deliverySort, orders, period]);

  const exportDeliveryRows = () => {
    const rows: (string | number | null)[][] = [
      [
        "Orderdatum",
        "Ordernummer",
        "SMD-status",
        "Artikelnummer",
        "Artikel",
        "Enligt SMD (DFP)",
        "Skannat DFP",
        "Skannat k-pack",
        "Skannat DFP-ekvivalent",
        "Avvikelse (DFP)",
        "Kontrollstatus",
      ],
    ];
    for (const delivery of report.deliveries) {
      for (const line of delivery.lines) {
        rows.push([
          delivery.order.orderDate,
          delivery.order.externalOrderID,
          delivery.order.orderStatus,
          line.articleNumber,
          line.articleName,
          line.expectedDfp,
          line.scannedDfp,
          line.scannedKfp,
          line.differenceDfp === null ? null : line.scannedDfpEquivalent,
          line.differenceDfp,
          line.status,
        ]);
      }
    }
    exportCSV(rows, `smd-leveransrader-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const exportArticleRows = () => {
    const rows: (string | number)[][] = [
      [
        "Artikelnummer",
        "Artikel",
        "Antal leveransrader",
        "Enligt SMD (DFP)",
        "Enligt SMD för jämförda rader (DFP)",
        "Faktiskt skannat (jämförbart DFP-ekvivalent)",
        "Avvikande leveransrader",
        "Nettoavvikelse (DFP-ekvivalent)",
        "Samlad avvikelse (DFP-ekvivalent)",
        "Skannat DFP",
        "Skannat k-pack",
        "Ej kontrollerade rader",
        "Kan inte jämföras",
        "SMD-mängd saknas",
      ],
      ...report.articles.map((article) => [
        article.articleNumber,
        article.name,
        article.deliveryCount,
        article.expectedDfp,
        article.expectedComparableDfp,
        article.actualComparableDfpEquivalent,
        article.discrepancyCount,
        article.differenceDfp,
        article.varianceMagnitudeDfp,
        article.scannedDfp,
        article.scannedKfp,
        article.unverifiedCount,
        article.uncomparableCount,
        article.expectedUnknownCount,
      ]),
    ];
    exportCSV(rows, `smd-artikelsammanstallning-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Tidigare leveranskontroller</h2>
          <p className="text-sm text-coop-gray-600">
            Orderdatum och skannade antal för {storeName}. Jämförelser visas i DFP-ekvivalenter där
            SMD anger en k-pack-omräkning.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="rounded-md border border-coop-gray-300 px-4 py-2 text-sm hover:bg-coop-gray-100"
        >
          Tillbaka
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-md border border-coop-gray-300 p-4">
        <label className="min-w-48 flex-1 text-sm font-medium">
          Period
          <select
            value={period}
            onChange={(event) => setPeriod(event.target.value as HistoryPeriod)}
            className="mt-1 block w-full rounded-md border border-coop-gray-300 p-2"
          >
            <option value="all">Alla perioder</option>
            <option value="7">Senaste 7 dagarna</option>
            <option value="30">Senaste 30 dagarna</option>
            <option value="90">Senaste 90 dagarna</option>
            <option value="custom">Anpassad period</option>
          </select>
        </label>
        {period === "custom" && (
          <>
            <label className="text-sm font-medium">
              Från
              <input
                type="date"
                value={customFromDate}
                onChange={(event) => setCustomFromDate(event.target.value)}
                className="mt-1 block rounded-md border border-coop-gray-300 p-2"
              />
            </label>
            <label className="text-sm font-medium">
              Till
              <input
                type="date"
                value={customToDate}
                onChange={(event) => setCustomToDate(event.target.value)}
                className="mt-1 block rounded-md border border-coop-gray-300 p-2"
              />
            </label>
          </>
        )}
        <label className="min-w-48 flex-1 text-sm font-medium">
          Sortera leveranser
          <select
            value={deliverySort}
            onChange={(event) => setDeliverySort(event.target.value as DeliverySort)}
            className="mt-1 block w-full rounded-md border border-coop-gray-300 p-2"
          >
            <option value="newest">Nyaste först</option>
            <option value="oldest">Äldsta först</option>
            <option value="deviation">Störst avvikelse först</option>
          </select>
        </label>
        <button
          type="button"
          onClick={exportDeliveryRows}
          disabled={isLoading || report.deliveries.length === 0}
          className="rounded-md border border-coop-gray-300 px-4 py-2 text-sm hover:bg-coop-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Exportera leveransrader (CSV)
        </button>
        <button
          type="button"
          onClick={exportArticleRows}
          disabled={isLoading || report.articles.length === 0}
          className="rounded-md bg-green-600 px-4 py-2 text-sm text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Exportera artikelsammanställning (CSV)
        </button>
      </div>

      {period === "custom" && report.invalidCustomPeriod && (
        <p role="alert" className="text-sm text-red-700">
          Startdatum måste vara före eller samma dag som slutdatum.
        </p>
      )}
      {error && (
        <div role="alert" className="rounded-md border border-red-300 p-4 text-sm text-red-800">
          <p>Kunde inte läsa in tidigare leveranskontroller: {error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 rounded-md border border-red-400 px-3 py-1.5"
          >
            Försök igen
          </button>
        </div>
      )}
      {isLoading ? (
        <p role="status" className="py-8 text-center text-coop-gray-600">
          Hämtar leveranshistorik …
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            <div className="rounded-md border border-coop-gray-300 p-4">
              <p className="text-sm text-coop-gray-600">Leveranser</p>
              <p className="text-2xl font-semibold">{report.deliveries.length}</p>
            </div>
            <div className="rounded-md border border-coop-gray-300 p-4">
              <p className="text-sm text-coop-gray-600">Enligt SMD (DFP)</p>
              <p className="text-2xl font-semibold">{formatAmount(report.totalExpectedDfp)}</p>
            </div>
            <div className="rounded-md border border-coop-gray-300 p-4">
              <p className="text-sm text-coop-gray-600">Enligt SMD, kontrollerat (DFP)</p>
              <p className="text-2xl font-semibold">
                {formatAmount(report.totalComparableExpectedDfp)}
              </p>
            </div>
            <div className="rounded-md border border-coop-gray-300 p-4">
              <p className="text-sm text-coop-gray-600">Faktiskt skannat, jämförbart (DFP)</p>
              <p className="text-2xl font-semibold">{formatAmount(report.totalActualDfp)}</p>
            </div>
            <div className="rounded-md border border-coop-gray-300 p-4">
              <p className="text-sm text-coop-gray-600">Artikelavvikelser</p>
              <p className="text-2xl font-semibold">{report.discrepancyCount}</p>
            </div>
            <div className="rounded-md border border-coop-gray-300 p-4">
              <p className="text-sm text-coop-gray-600">Ej kontrollerade rader</p>
              <p className="text-2xl font-semibold">{report.unverifiedCount}</p>
            </div>
            <div className="rounded-md border border-coop-gray-300 p-4">
              <p className="text-sm text-coop-gray-600">Rader utan SMD-mängd</p>
              <p className="text-2xl font-semibold">{report.expectedUnknownCount}</p>
            </div>
          </div>

          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold">Sammanställning per artikel</h3>
                <p className="text-sm text-coop-gray-600">
                  Historiken omfattar hämtade SMD-order. Hämta fler sidor i steg 1 för att fylla på.
                  Jämförbar faktisk mängd räknar bara kontrollerade rader med känd omräkning.
                </p>
              </div>
              <label className="text-sm font-medium">
                Sortera artiklar
                <select
                  value={articleSort}
                  onChange={(event) => setArticleSort(event.target.value as ArticleSort)}
                  className="mt-1 block rounded-md border border-coop-gray-300 p-2"
                >
                  <option value="deviation">Störst avvikelse</option>
                  <option value="expected">Störst SMD-mängd</option>
                  <option value="actual">Störst skannad mängd</option>
                  <option value="name">Artikelnamn A–Ö</option>
                </select>
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-coop-gray-100">
                    <th className="border p-2 text-left">Artikel</th>
                    <th className="border p-2 text-center">Leveransrader</th>
                    <th className="border p-2 text-center">Enligt SMD (DFP)</th>
                    <th className="border p-2 text-center">Enligt SMD, jämförda rader (DFP)</th>
                    <th className="border p-2 text-center">Skannat, jämförbart (DFP-ekv.)</th>
                    <th className="border p-2 text-center">Avvikande rader</th>
                    <th className="border p-2 text-center">Nettoavvikelse (DFP-ekv.)</th>
                    <th className="border p-2 text-center">Samlad avvikelse (DFP-ekv.)</th>
                    <th className="border p-2 text-center">Skannat DFP</th>
                    <th className="border p-2 text-center">Skannat k-pack</th>
                    <th className="border p-2 text-center">Ej kontrollerat</th>
                    <th className="border p-2 text-center">Omräkning saknas</th>
                    <th className="border p-2 text-center">SMD-mängd saknas</th>
                  </tr>
                </thead>
                <tbody>
                  {report.articles.map((article) => (
                    <tr key={article.articleNumber} className="border-t">
                      <td className="border p-2">
                        <span className="font-medium">{article.name}</span>
                        <br />
                        <small>{article.articleNumber}</small>
                      </td>
                      <td className="border p-2 text-center">{article.deliveryCount}</td>
                      <td className="border p-2 text-center">
                        {formatAmount(article.expectedDfp)}
                      </td>
                      <td className="border p-2 text-center">
                        {formatAmount(article.expectedComparableDfp)}
                      </td>
                      <td className="border p-2 text-center">
                        {formatAmount(article.actualComparableDfpEquivalent)}
                      </td>
                      <td className="border p-2 text-center">{article.discrepancyCount}</td>
                      <td className="border p-2 text-center">
                        {formatAmount(article.differenceDfp)}
                      </td>
                      <td className="border p-2 text-center">
                        {formatAmount(article.varianceMagnitudeDfp)}
                      </td>
                      <td className="border p-2 text-center">{formatAmount(article.scannedDfp)}</td>
                      <td className="border p-2 text-center">{formatAmount(article.scannedKfp)}</td>
                      <td className="border p-2 text-center">{article.unverifiedCount}</td>
                      <td className="border p-2 text-center">{article.uncomparableCount}</td>
                      <td className="border p-2 text-center">{article.expectedUnknownCount}</td>
                    </tr>
                  ))}
                  {report.articles.length === 0 && (
                    <tr>
                      <td colSpan={13} className="p-4 text-center text-coop-gray-600">
                        Ingen order hittades för den valda perioden.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-lg font-semibold">Avvikelser och rader att följa upp</h3>
            {report.followUpRows.length === 0 ? (
              <p className="rounded-md border border-coop-gray-300 p-4 text-sm text-coop-gray-600">
                Inga avvikelser eller okontrollerade rader i den valda perioden.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="bg-coop-gray-100">
                      <th className="border p-2 text-left">Order</th>
                      <th className="border p-2 text-left">Datum</th>
                      <th className="border p-2 text-left">Artikel</th>
                      <th className="border p-2 text-center">Enligt SMD (DFP)</th>
                      <th className="border p-2 text-center">Skannat</th>
                      <th className="border p-2 text-center">Avvikelse (DFP-ekv.)</th>
                      <th className="border p-2 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.followUpRows.map(({ delivery, line, lineIndex }) => (
                      <tr
                        key={`${delivery.order.orderId}-${line.articleNumber}-${lineIndex}`}
                        className={`border-t ${line.isDiscrepancy ? "bg-red-50" : ""}`}
                      >
                        <td className="border p-2">{delivery.order.externalOrderID}</td>
                        <td className="border p-2">{formatDate(delivery.order.orderDate)}</td>
                        <td className="border p-2">
                          {line.articleName}
                          <br />
                          <small>{line.articleNumber}</small>
                        </td>
                        <td className="border p-2 text-center">
                          {line.expectedDfp === null ? "Uppgift saknas" : line.expectedDfp}
                        </td>
                        <td className="border p-2 text-center">
                          {formatAmount(line.scannedDfp)} DFP + {formatAmount(line.scannedKfp)}{" "}
                          k-pack
                        </td>
                        <td className="border p-2 text-center">
                          {line.differenceDfp === null ? "–" : formatAmount(line.differenceDfp)}
                        </td>
                        <td className="border p-2">{line.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h3 className="text-lg font-semibold">Leveranser och avvikelser</h3>
            {report.deliveries.length === 0 ? (
              <p className="rounded-md border border-coop-gray-300 p-4 text-sm text-coop-gray-600">
                Ingen leveranshistorik hittades för den valda perioden.
              </p>
            ) : (
              <div className="space-y-2">
                {report.deliveries.map((delivery) => (
                  <details
                    key={delivery.order.orderId}
                    className="rounded-md border border-coop-gray-300"
                  >
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-4">
                      <span>
                        <span className="font-semibold">{delivery.order.externalOrderID}</span>
                        {" · "}
                        {formatDate(delivery.order.orderDate)}
                        {" · "}
                        {delivery.order.orderStatus}
                      </span>
                      <span className="font-medium">
                        {delivery.outcome}
                        {" · "}
                        {delivery.discrepancyCount} avvikelser
                        {" · "}
                        {delivery.unverifiedCount} ej kontrollerade
                      </span>
                    </summary>
                    <div className="space-y-3 border-t border-coop-gray-300 p-4">
                      <p className="text-sm text-coop-gray-600">
                        Enligt SMD: {formatAmount(delivery.expectedDfp)} DFP · Enligt SMD på
                        jämförda rader: {formatAmount(delivery.expectedComparableDfp)} DFP ·
                        Jämförbart skannat: {formatAmount(delivery.actualComparableDfpEquivalent)}{" "}
                        DFP-ekv. · Fysiskt skannat: {formatAmount(delivery.scannedDfp)} DFP +{" "}
                        {formatAmount(delivery.scannedKfp)} k-pack · {delivery.uncomparableCount}{" "}
                        rader kan inte jämföras.
                      </p>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-sm">
                          <thead>
                            <tr className="bg-coop-gray-100">
                              <th className="border p-2 text-left">Artikel</th>
                              <th className="border p-2 text-center">Enligt SMD (DFP)</th>
                              <th className="border p-2 text-center">Skannat DFP</th>
                              <th className="border p-2 text-center">Skannat k-pack</th>
                              <th className="border p-2 text-center">Avvikelse (DFP-ekv.)</th>
                              <th className="border p-2 text-left">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {delivery.lines.map((line) => (
                              <tr
                                key={line.articleNumber}
                                className={`border-t ${line.isDiscrepancy ? "bg-red-50" : ""}`}
                              >
                                <td className="border p-2">
                                  {line.articleName}
                                  <br />
                                  <small>{line.articleNumber}</small>
                                </td>
                                <td className="border p-2 text-center">
                                  {line.expectedDfp === null ? "Uppgift saknas" : line.expectedDfp}
                                </td>
                                <td className="border p-2 text-center">{line.scannedDfp}</td>
                                <td className="border p-2 text-center">{line.scannedKfp}</td>
                                <td className="border p-2 text-center">
                                  {line.differenceDfp === null
                                    ? "–"
                                    : formatAmount(line.differenceDfp)}
                                </td>
                                <td className="border p-2">{line.status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}
