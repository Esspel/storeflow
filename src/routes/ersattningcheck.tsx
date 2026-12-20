/**
 * Ersättningscheck Route
 * Hanterar följesedelimport, hållbarhetsdatum och ersättningskrav
 * Enligt Coops datumregelverk för produktförfall
 */

import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { useState, useEffect, useMemo, useRef } from "react";
import {
  LayoutDashboard,
  Upload,
  FileSpreadsheet,
  Table as TableIcon,
  Settings,
  Download,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  ChevronRight,
  ExternalLink,
  BarChart3,
  Box,
  Package,
  TrendingDown,
  TrendingUp,
  X,
  ArrowUpDown,
  Eye,
  EyeOff,
  Coins,
  Store,
  Send,
  ChevronDown,
  Search,
  Trash2,
  Check,
  Ban,
  XCircle,
  Calendar,
  Filter,
  Plus,
  RotateCcw,
} from "@/components/icons";
// Re-export from shelfLife.ts for compatibility with existing imports
import {
  calculateShelfLifeStatus,
  filterShelfLifeRecords,
  shouldIncludeInReplacement,
  getShelfLifeStatus,
} from "@/lib/shelfLife";
import { localDateStr } from "@/lib/task-utils";
import { supabase } from "@/lib/supabase";
import {
  canIncrementallyMergeReplacementStatistics,
  mergeReplacementStatisticsRows,
  readReplacementPageCache,
  readReplacementStatisticsCache,
  writeReplacementPageCache,
  writeReplacementStatisticsCache,
  type ReplacementPageCache,
  type ReplacementStatisticsCache,
  type ReplacementStatisticsSignature,
  type ReplacementStatisticsTableCache,
} from "@/lib/replacement-statistics-cache";
import {
  aggregateStatisticsByPeriod,
  getStatisticsPeriodLabel,
  getStatisticsPeriodRange,
  type StatisticsPeriod,
} from "@/lib/replacement-statistics-period";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/page-header";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { ChartContainer, ChartTooltip, ChartLegend } from "@/components/ui/chart";
import {
  parseDeliveryNoteExcel,
  matchDeliveryNoteToProducts,
  type DeliveryNoteRow,
  type ProductMatchResult,
} from "@/lib/excel-parser";
import { exportTextAsCSV, downloadAsZip } from "@/lib/csv";
import {
  checkExtensionInstalled,
  ensureExtensionReady,
  fetchSapDeliveryNotes,
  fetchViaProxy,
  retryFetchViaProxy,
  SapDeliveryNoteFetchError,
  type SapDeliveryNoteParams,
} from "@/lib/sap-proxy";
import { isSapCooldownExpired } from "@/lib/sap-cooldown";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { runWithConcurrencySettled, chunk } from "@/lib/async-utils";
import {
  CartesianGrid,
  Line,
  LineChart,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type ShelfLifeRecord = import("@/lib/shelfLife").ShelfLifeRecord;

type DeliveryStatistic = {
  sap_article_id: string;
  product_name: string;
  brand: string;
  arrival_date: string | null;
  expiry_date: string | null;
  delivery_status: string;
  category?: string;
  total_price?: string | null;
  totalProducts?: number;
  shouldReclaim?: number;
  okCount?: number;
  shelf_lifetime_days?: number;
  hasShelfLife?: boolean;
  id?: string;
  delivery_number?: string | null;
};

type DeliveryFlow = "Färsk" | "Torrt" | "Fryst";
type ReplacementStatisticsTableName =
  "store_product_deliveries" | "reclamations" | "product_shelf_life";

type DeliveryCategoryMapping = {
  id: string;
  category: string;
  flow: DeliveryFlow;
};

type ShelfLifeSortKey =
  | "product_name"
  | "brand"
  | "shelf_lifetime_days"
  | "expiry_date"
  | "arrival_date"
  | "remaining_days";

type ReclamationSortKey =
  | "sap_article_id"
  | "product_name"
  | "brand"
  | "amount"
  | "delivery_number"
  | "best_before_date"
  | "arrival_date"
  | "status"
  | "updated_at";

type ReplacementStatistics = {
  returnedValue: number;
  pendingValue: number;
  sentCount: number;
  approvalRate: number;
  decidedCount: number;
  approvedCount: number;
  totalCount: number;
  monthly: Array<{ month: string; value: number; count: number }>;
  recurring: Array<{ sap_article_id: string; name: string; count: number }>;
  recurringBadDates: Array<{
    sap_article_id: string;
    name: string;
    badDeliveryCount: number;
    totalDeliveryCount: number;
  }>;
  flowCounts: Record<string, number>;
  categoryCounts: Record<string, number>;
  openCount: number;
  averageApprovedValue: number | null;
  allStoresReturnedValue: number;
  allStoresPendingValue: number;
  allStoresSentCount: number;
  allStoresApprovalRate: number;
  allStoresDecidedCount: number;
  allStoresApprovedCount: number;
  allStoresTotalCount: number;
  allStoresMonthly: Array<{ month: string; value: number; count: number }>;
  allStoresStoreCount: number;
  allStoresAverageApprovedValue: number | null;
};

type ReclamationStatus = "Granskas av butikssupporten" | "Löst" | "Nekad";

type Reclamation = {
  id: string;
  store_id: string;
  sap_article_id: string;
  status: ReclamationStatus;
  created_at: string;
  updated_at: string;
  notes?: string;
  delivery_number?: string | null;
  arrival_date?: string | null;
  best_before_date?: string | null;
  amount?: number | null;
};

type HanteringsItem = {
  id: string;
  reclamationId?: string;
  sap_article_id: string;
  product_name: string;
  brand: string;
  category: string;
  category_code: string;
  delivery_date: string;
  best_before_date: string;
  quantity: number;
  price: number;
  status: "Väntande" | "Skickad" | "Löst" | "Nekad";
  rawStatus: string;
  notes?: string;
  bnr: string;
  shelf_lifetime_days: number;
  delivery_number?: string | null;
};

function extractVarugrupp(category: string | undefined | null, sapId?: string): string {
  if (!category) return sapId ? sapId.slice(0, 4) : "1141";
  const match = category.match(/\((\s*\d+\s*)\)/);
  if (match) return match[1].trim();
  let hash = 0;
  for (let i = 0; i < (category?.length ?? 0); i++) {
    hash = (hash * 31 + category.charCodeAt(i)) % 9000;
  }
  return String(1000 + Math.abs(hash));
}

function isDelivered(status: string | null | undefined) {
  const normalized = String(status ?? "")
    .trim()
    .toLowerCase();
  return normalized === "levererad" || normalized === "delivered";
}

function getSapProductUrl(storeNumber: string | null | undefined, sapArticleId: string) {
  if (!storeNumber || !sapArticleId) return null;
  return `https://s4r.sap.coop.se/sap/bc/ui2/flp?sap-client=100&sap-language=SV#Article-manage&/Store/${encodeURIComponent(storeNumber)}/Product/${encodeURIComponent(sapArticleId)}`;
}

function parseSek(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return null;
  let normalized = String(value).replace(/\s/g, "");
  // Svenskt format "1.234,56": tusentalsprickar bort, komma -> punkt.
  // Utan komma ("1234.56") lämnas punkten som decimalpunkt.
  if (normalized.includes(",")) {
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  }
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function calculateReimbursement(totalPrice: string | number | null | undefined) {
  const price = parseSek(totalPrice);
  // Avrunda till öre. Saknas pris returneras null (aldrig påhittat belopp).
  return price === null ? null : Math.round(price * 100) / 100;
}

function formatSek(value: number | null) {
  return value === null
    ? "—"
    : new Intl.NumberFormat("sv-SE", { style: "currency", currency: "SEK" }).format(value);
}

// Re-export from shelfLife.ts for compatibility
export { calculateShelfLifeStatus } from "@/lib/shelfLife";

const SAP_BASE_URL = "https://s4r.sap.coop.se";

function parseSapDate(dateValue: string | null | undefined): string | null {
  if (!dateValue) return null;
  const match = dateValue.match(/Date\((\d+)\)/);
  if (match) {
    const timestamp = parseInt(match[1], 10);
    // Skydda mot overflow/ogiltiga millisekundvärden
    if (timestamp < 0 || timestamp > 86400000 * 365 * 100) return null;
    const d = new Date(timestamp);
    if (isNaN(d.getTime())) return null;
    return d.toISOString();
  }
  const parsed = new Date(dateValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function formatDeliveryDate(dateValue: string | null | undefined): string {
  if (!dateValue) return "Saknar datum";
  const dateOnlyMatch = dateValue.match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/);
  if (dateOnlyMatch) return dateOnlyMatch[1];
  return parseSapDate(dateValue)?.slice(0, 10) ?? "Ogiltigt datum";
}

function getDeliveryDateKey(dateValue: unknown): string | null {
  if (dateValue === null || dateValue === undefined || dateValue === "") return null;

  const value = String(dateValue).trim();
  const dateOnlyMatch = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (dateOnlyMatch) return dateOnlyMatch[1];

  const sapDateMatch = value.match(/Date\((\d+)\)/);
  const parsed = sapDateMatch ? new Date(Number(sapDateMatch[1])) : new Date(value);

  return Number.isNaN(parsed.getTime()) ? null : localDateStr(parsed);
}

function getMappedFlow(
  categoryMappings: DeliveryCategoryMapping[],
  category: string | null | undefined,
): DeliveryFlow {
  const normalizedCategory = String(category ?? "").trim();
  const mapped = categoryMappings.find((mapping) => mapping.category === normalizedCategory)?.flow;
  if (mapped) return mapped;
  const lowerCategory = normalizedCategory.toLowerCase();
  if (lowerCategory.includes("frys")) return "Fryst";
  if (lowerCategory.includes("färsk") || lowerCategory.includes("farsk")) return "Färsk";
  return "Torrt";
}

interface SapProductData {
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

async function fetchSapProductData(
  storeId: string,
  sapArticleId: string,
): Promise<SapProductData | null> {
  const url = `${SAP_BASE_URL}/sap/opu/odata/sap/RETAILSTORE_ORDER_PRODUCT_SRV/StoreProducts(StoreID='${encodeURIComponent(storeId)}',ProductID='${encodeURIComponent(sapArticleId)}')?$format=json`;

  try {
    const resp = await fetch(url, {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "x-csrf-token": "fetch",
      },
    });

    if (!resp.ok) {
      return null;
    }

    const json = await resp.json();
    return (json.d ?? null) as SapProductData | null;
  } catch (err) {
    console.error(`[SAP fetch] Direct error for article ${sapArticleId}:`, err);
    return null;
  }
}

function isValidUuid(v: unknown): v is string {
  return (
    typeof v === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
  );
}

async function fetchAllRows(
  supabaseClient: typeof supabase,
  table: string,
  select: string,
  eq?: { column: string; value: unknown } | { column: string; value: unknown }[],
  order?: { column: string; ascending?: boolean },
  idColumn = "id",
  batchSize = 1000,
  updatedAtFrom?: string,
): Promise<any[]> {
  const all: any[] = [];
  const isAscending = order?.ascending ?? false;
  const orderColumn = order?.column ?? idColumn;
  const eqFilters = eq ? (Array.isArray(eq) ? eq : [eq]) : [];

  // Keyset-paginering: cursor ENDAST på id (asc). Blandar man in en annan
  // sorteringskolumn i cursorn hämtas samma sida om i oändlighet, eftersom
  // gt(id) inte exkluderar föregående sidas rader när primärordningen är
  // en annan kolumn. Önskad ordning sorteras istället klientsidan nedan.
  let lastId: string | null = null;
  while (true) {
    let query = supabaseClient.from(table).select(select);
    for (const f of eqFilters) query = query.eq(f.column, f.value);
    if (updatedAtFrom) query = query.gte("updated_at", updatedAtFrom);
    query = query.order(idColumn, { ascending: true });
    if (lastId !== null && isValidUuid(lastId)) query = query.gt(idColumn, lastId);
    query = query.range(0, batchSize - 1);

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) break;

    all.push(...data);
    if (data.length < batchSize) break;
    const nextId = (data[data.length - 1] as any)[idColumn];
    if (!isValidUuid(nextId) || nextId === lastId) {
      throw new Error(`${table} pagination cursor is missing or did not advance.`);
    }
    lastId = nextId;
  }

  // Sortera klientsidan (Postgres-semantik: ASC = nulls sist, DESC = nulls först)
  if (order) {
    all.sort((a: any, b: any) => {
      const av = a[orderColumn];
      const bv = b[orderColumn];
      if (av == null || bv == null) {
        if (av == null && bv == null) return 0;
        if (av == null) return isAscending ? 1 : -1;
        return isAscending ? -1 : 1;
      }
      if (isAscending) return av < bv ? -1 : av > bv ? 1 : 0;
      return av < bv ? 1 : av > bv ? -1 : 0;
    });
  }
  return all;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutId: number | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error("Timeout")), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  });
}

interface FilterDropdownProps {
  label: string;
  options: string[];
  selected: string[];
  onSelectionChange: (values: string[]) => void;
}

function FilterDropdown({ label, options, selected, onSelectionChange }: FilterDropdownProps) {
  const [search, setSearch] = useState("");
  const filteredOptions = options.filter((option) =>
    option.toLocaleLowerCase("sv").includes(search.toLocaleLowerCase("sv")),
  );
  const isAllSelected = selected.length === 0;
  const activeCount = selected.length;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-[var(--touch-target-height)] gap-2 rounded-xl border-gray-300 bg-white px-3.5 text-sm font-medium text-gray-800 shadow-sm hover:bg-gray-50 hover:text-gray-900"
        >
          {label}
          {activeCount > 0 && (
            <Badge
              variant="secondary"
              className="h-5 min-w-[20px] rounded-full px-1.5 text-xs bg-emerald-100 text-emerald-800"
            >
              {activeCount}
            </Badge>
          )}
          <ChevronDown className="h-4 w-4 text-gray-700" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-72 rounded-2xl border border-gray-200 bg-white p-3 shadow-xl"
        align="start"
      >
        <div className="mb-2">
          <div className="relative flex items-center">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Sök bland ${label.toLowerCase()}...`}
              className="h-10 w-full rounded-xl border border-gray-900/80 bg-white pr-9 pl-3 text-sm placeholder:text-gray-400 focus-visible:ring-1 focus-visible:ring-gray-900"
            />
            <Search className="absolute right-3 h-4 w-4 text-gray-500 pointer-events-none" />
          </div>
        </div>
        <div className="py-1">
          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm text-gray-800 hover:bg-gray-100 transition-colors"
            onClick={() => onSelectionChange([])}
          >
            <span
              className={`flex h-4 w-4 items-center justify-center rounded-full border-2 ${isAllSelected ? "border-[#107c41] bg-[#107c41]" : "border-gray-400"}`}
            >
              {isAllSelected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
            </span>
            <span className="font-normal text-gray-800">Alla</span>
          </button>
        </div>
        <div className="border-t border-gray-100 max-h-[260px] overflow-y-auto pt-1 divide-y divide-gray-100">
          {filteredOptions.map((option) => {
            const isSelected = selected.includes(option);
            return (
              <button
                key={option}
                type="button"
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm text-gray-800 hover:bg-gray-100 transition-colors"
                onClick={() => {
                  if (isSelected) {
                    onSelectionChange(selected.filter((v) => v !== option));
                  } else {
                    onSelectionChange([...selected, option]);
                  }
                }}
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded border ${isSelected ? "border-[#107c41] bg-[#107c41] text-white" : "border-gray-300 bg-white"}`}
                >
                  {isSelected && <span className="text-[10px] leading-none font-bold">✓</span>}
                </span>
                <span className="truncate text-gray-800">{option}</span>
              </button>
            );
          })}
          {filteredOptions.length === 0 && (
            <p className="px-3 py-3 text-center text-sm text-gray-500">Inga resultat</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export const Route = createFileRoute("/ersattningcheck")({
  component: ErstatningsCheckPage,
});

function ErstatningsCheckPage() {
  const { user, activeStore, loading: authLoading, hasCheckedAuth } = useAuth();
  // Cache products-data per store, men invalidera vid ändringar
  // (efter följesedelimport, upsert, etc.) så vi inte läser 5000+
  // rader 3 gånger per render-cykel.
  const [productsCache, setProductsCache] = useState<any[] | null>(null);
  const [productsCacheStore, setProductsCacheStore] = useState<string | null>(null);
  const [productsCacheVersion, setProductsCacheVersion] = useState(0);
  const shelfLifeCache = useRef(new Map<string, any[]>());

  const shelfLifeColumns =
    "id, sap_article_id, shelf_lifetime_days, default_compensation_price_ore, sap_data_missing, next_sap_check";

  async function getProductsData(storeId: string, columns: string, forceRefresh = false) {
    const cacheKey = `${storeId}:${columns}:${productsCacheVersion}`;
    if (!forceRefresh && productsCache && productsCacheStore === cacheKey) {
      return productsCache;
    }
    const data = await fetchAllRows(supabase, "products", columns, [
      { column: "store_id", value: storeId },
      { column: "is_active", value: true },
    ]);
    const deduped = new Map<string, any>();
    for (const row of data ?? []) {
      const key = String(row.sap_article_id ?? row.id ?? "");
      if (!key || deduped.has(key)) continue;
      deduped.set(key, row);
    }
    const result = Array.from(deduped.values());
    setProductsCache(result);
    setProductsCacheStore(cacheKey);
    return result;
  }

  async function getShelfLifeData(columns: string, forceRefresh = false) {
    const cached = shelfLifeCache.current.get(columns);
    if (!forceRefresh && cached) {
      return cached;
    }
    const data = await fetchAllRows(supabaseClient, "product_shelf_life", columns);
    shelfLifeCache.current.set(columns, data);
    return data;
  }

  function invalidateProductsCache() {
    setProductsCacheVersion((v) => v + 1);
  }

  function mergeShelfLifeCacheUpdates(updates: Record<string, unknown>[]) {
    for (const [columns, cachedRows] of shelfLifeCache.current) {
      const rowsByArticle = new Map(cachedRows.map((row) => [String(row.sap_article_id), row]));
      for (const update of updates) {
        const sapArticleId = String(update.sap_article_id ?? "");
        if (!sapArticleId) continue;
        rowsByArticle.set(sapArticleId, {
          ...rowsByArticle.get(sapArticleId),
          ...update,
        });
      }
      shelfLifeCache.current.set(columns, Array.from(rowsByArticle.values()));
    }
  }
  const [step, setStep] = useState<
    | "dashboard"
    | "reclamations"
    | "statistics"
    | "import"
    | "shelf-life"
    | "generate"
    | "category-mapping"
  >("dashboard");

  // Vyn Hantera varor state
  const [manageGoodsStatusFilter, setManageGoodsStatusFilter] = useState<
    "ALL" | "Väntande" | "Skickad" | "Löst" | "Nekad"
  >("ALL");
  const [manageGoodsDeliveryFilter, setManageGoodsDeliveryFilter] = useState<string>("ALL");
  const [selectedManageGoodsIds, setSelectedManageGoodsIds] = useState<Set<string>>(new Set());

  // Vyn Reklamation / Inlämningslista state
  const [reclamationSearch, setReclamationSearch] = useState("");
  const [reclamationDeliveryFilter, setReclamationDeliveryFilter] = useState("ALL");
  const [reclamationCategoryFilter, setReclamationCategoryFilter] = useState("ALL");
  const [reclamationSort, setReclamationSort] = useState<
    Array<{ key: ReclamationSortKey; direction: "asc" | "desc" }>
  >([{ key: "updated_at", direction: "desc" }]);
  const [historyProduct, setHistoryProduct] = useState<HanteringsItem | null>(null);

  // Add Reclamation dialog state
  const [addReclamationOpen, setAddReclamationOpen] = useState(false);
  const [addReclamationInput, setAddReclamationInput] = useState("");
  const [addReclamationType, setAddReclamationType] = useState<"sap" | "bnr">("sap");
  const [addReclamationLoading, setAddReclamationLoading] = useState(false);
  const [addReclamationError, setAddReclamationError] = useState<string | null>(null);
  const [addReclamationFoundProduct, setAddReclamationFoundProduct] = useState<{
    sap_article_id: string;
    name: string;
    brand: string;
    bnr: string | null;
    ean: string | null;
  } | null>(null);
  const [addReclamationDeliveryDate, setAddReclamationDeliveryDate] = useState("");
  const [addReclamationExpiryDate, setAddReclamationExpiryDate] = useState("");
  const [addReclamationDeliveryNumber, setAddReclamationDeliveryNumber] = useState("");
  const [addReclamationAmount, setAddReclamationAmount] = useState("");

  // Vyn Statistik state
  const [statsMode, setStatsMode] = useState<"spotlight" | "cockpit">("spotlight");
  const [statsChartType, setStatsChartType] = useState<"line" | "bar">("line");
  const [reclamations, setReclamations] = useState<Reclamation[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNoteRow[]>([]);
  const [matchResults, setMatchResults] = useState<ProductMatchResult[]>([]);
  const [shelfLifeRecords, setShelfLifeRecords] = useState<ShelfLifeRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [editingShelfLifeId, setEditingShelfLifeId] = useState<string | null>(null);
  const [editingShelfLifeValue, setEditingShelfLifeValue] = useState("");
  const [deliveryStatistics, setDeliveryStatistics] = useState<DeliveryStatistic[]>([]);
  const [replacementStatistics, setReplacementStatistics] = useState<ReplacementStatistics | null>(
    null,
  );
  const [statisticsDataCache, setStatisticsDataCache] = useState<{
    userId: string;
    cache: ReplacementStatisticsCache;
  } | null>(null);
  const [statisticsCacheValidatedAt, setStatisticsCacheValidatedAt] = useState(0);
  const [statisticsView, setStatisticsView] = useState<"value" | "count">("value");
  const [totalProductCount, setTotalProductCount] = useState(0);
  const [showAllDeliveryNotes, setShowAllDeliveryNotes] = useState(false);
  const [statisticsPeriod, setStatisticsPeriod] = useState<StatisticsPeriod>("last30");
  const [statisticsCustomFrom, setStatisticsCustomFrom] = useState("");
  const [statisticsCustomTo, setStatisticsCustomTo] = useState("");
  const [categoryMappings, setCategoryMappings] = useState<DeliveryCategoryMapping[]>([]);
  const [deliveryCategories, setDeliveryCategories] = useState<string[]>([]);
  const [mappingLoading, setMappingLoading] = useState(false);
  const [hiddenCategories, setHiddenCategories] = useState<string[]>([]);
  const [globalHiddenCategories, setGlobalHiddenCategories] = useState<string[]>([]);
  const [testFixtureSapId, setTestFixtureSapId] = useState<string | null>(null);
  const [shelfLifeSearch, setShelfLifeSearch] = useState("");
  const [shelfLifeSort, setShelfLifeSort] = useState<
    Array<{
      key: ShelfLifeSortKey;
      direction: "asc" | "desc";
    }>
  >([]);
  const [hideOkRecords, setHideOkRecords] = useState(false);
  const [shelfLifeScrollTop, setShelfLifeScrollTop] = useState(0);
  const [importDates, setImportDates] = useState<string[]>([]);
  const [sapExtensionInstalled, setSapExtensionInstalled] = useState(false);
  const [reclamationStatuses, setReclamationStatuses] = useState<Map<string, string>>(new Map());
  const [sapExtensionChecked, setSapExtensionChecked] = useState(false);
  const [sapFetchStatus, setSapFetchStatus] = useState<{
    total: number;
    fetched: number;
    withShelfLife: number;
    withoutShelfLife: number;
    errorCount: number;
    errorMessage?: string;
    remaining: number;
    visible: boolean;
    isPreparing: boolean;
    source?: "shelf-life" | "delivery-notes";
    requestUrl?: string;
    responseDetails?: string;
    status?: number;
  } | null>(null);
  const [sapFetchDialogOpen, setSapFetchDialogOpen] = useState(false);
  const [sapImportParamsOpen, setSapImportParamsOpen] = useState(false);
  const [sapImportDc, setSapImportDc] = useState<string>("ESKILSTUNA, ENKÖPING");
  const [sapImportDateFrom, setSapImportDateFrom] = useState<string>(() => {
    const date = new Date();
    date.setDate(date.getDate() - 3);
    return localDateStr(date);
  });
  const [sapImportDateTo, setSapImportDateTo] = useState<string>(() => localDateStr(new Date()));
  const [sapImportOptionalFilters, setSapImportOptionalFilters] = useState<
    Pick<
      SapDeliveryNoteParams,
      "orderNumber" | "lineItemOfOrderNo" | "deliveryNumber" | "deliveryLineitemNo" | "palletNo"
    >
  >({});
  const sapFetchIntervalRef = useRef<(() => void) | null>(null);
  // Filter state for shelf life data (#6)
  const [shelfLifeStatusFilter, setShelfLifeStatusFilter] = useState<string[]>([]);
  const [brandFilter, setBrandFilter] = useState<string[]>([]);
  // Track SAP article IDs imported via delivery note upload for undo
  const [importedSapArticleIds, setImportedSapArticleIds] = useState<Set<string>>(new Set());
  const [categoryFilter, setCategoryFilter] = useState<string[]>([]);
  const [deliveryDateFilter, setDeliveryDateFilter] = useState("");
  const [brands, setBrands] = useState<string[]>([]);
  // Show all import dates state (#7)
  const [showAllImportDates, setShowAllImportDates] = useState(false);

  // Butiksfiltrerade reclamations för matchning
  const storeSpecificReclamations = useMemo(() => {
    if (!activeStore?.id) return [];
    return reclamations.filter((r) => r.store_id === activeStore.id);
  }, [reclamations, activeStore?.id]);

  useEffect(() => {
    if (!importSuccess) return;
    const timeoutId = window.setTimeout(() => setImportSuccess(null), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [importSuccess]);

  // Check Chrome Extension status on mount and when needed
  useEffect(() => {
    let isMounted = true;

    const checkExtension = async () => {
      if (!isMounted) return;
      setSapExtensionChecked(false);
      const installed = await checkExtensionInstalled();
      if (isMounted) {
        setSapExtensionInstalled(installed);
        setSapExtensionChecked(true);
      }
    };

    void checkExtension();
    return () => {
      isMounted = false;
    };
  }, []);

  const supabaseClient = supabase;
  const isDeliveryNoteFetch = sapFetchStatus?.source === "delivery-notes";

  function beginSapFetch() {
    setIsLoading(true);
    setSapFetchDialogOpen(true);
    setSapFetchStatus({
      total: 0,
      fetched: 0,
      withShelfLife: 0,
      withoutShelfLife: 0,
      errorCount: 0,
      remaining: 0,
      visible: true,
      isPreparing: true,
      source: "shelf-life",
    });
  }

  function clearSapFetchInterval() {
    sapFetchIntervalRef.current?.();
    sapFetchIntervalRef.current = null;
  }

  function failSapFetch(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const deliveryNoteError = error instanceof SapDeliveryNoteFetchError ? error : null;
    clearSapFetchInterval();
    setIsLoading(false);
    setSapFetchDialogOpen(true);
    setSapFetchStatus((previous) => ({
      total: previous?.total ?? 0,
      fetched: previous?.fetched ?? 0,
      withShelfLife: previous?.withShelfLife ?? 0,
      withoutShelfLife: previous?.withoutShelfLife ?? 0,
      errorCount: Math.max(previous?.errorCount ?? 0, 1),
      errorMessage: message,
      remaining: 0,
      visible: true,
      isPreparing: false,
      source: deliveryNoteError ? "delivery-notes" : (previous?.source ?? "shelf-life"),
      requestUrl: deliveryNoteError?.requestUrl ?? previous?.requestUrl,
      responseDetails: deliveryNoteError?.responseDetails ?? previous?.responseDetails,
      status: deliveryNoteError?.status ?? previous?.status,
    }));
    toast.error(`SAP-hämtningen misslyckades: ${message}`);
  }

  async function persistShelfLifeCacheUpdates(updates: Record<string, unknown>[]) {
    if (updates.length === 0) return;
    mergeShelfLifeCacheUpdates(updates);
    if (!user?.id || !activeStore?.id) return;
    const cached = await readReplacementPageCache(user.id, activeStore.id);
    if (!cached) return;

    const shelfLifeByArticle = new Map(
      cached.shelfLife.map((row) => [String(row.sap_article_id), row]),
    );
    for (const update of updates) {
      const sapArticleId = String(update.sap_article_id ?? "");
      if (!sapArticleId) continue;
      shelfLifeByArticle.set(sapArticleId, {
        ...shelfLifeByArticle.get(sapArticleId),
        ...update,
      });
    }

    await writeReplacementPageCache(user.id, activeStore.id, {
      ...cached,
      shelfLife: Array.from(shelfLifeByArticle.values()),
    });
  }

  // Hjälpfunktion för att hämta leveranser.
  // Använder keyset-paginering på id (se fetchAllRows) för att undvika statement timeout.
  // days-parametern bevaras för API-kompatibilitet men tidsfiltrering är borttaget.
  async function fetchRecentDeliveringsData(
    supabaseClient: typeof supabase,
    storeId: string,
    days: number = 30,
  ): Promise<any[]> {
    const all: any[] = [];
    const orderColumn = "arrival_date";
    const idColumn = "id";

    let lastId: string | null = null;
    while (true) {
      let query = supabaseClient
        .from("store_product_deliveries")
        .select(
          "id, sap_article_id, best_before_date, arrival_date, status, delivery_number, product_name, brand, category, total_price",
        );
      query = query.eq("store_id", storeId);
      query = query.order(idColumn, { ascending: true });
      if (lastId !== null) query = query.gt(idColumn, lastId);
      query = query.range(0, 500 - 1);

      const { data, error } = await query;
      if (error) throw error;
      if (!data || data.length === 0) break;

      all.push(...data);
      if (data.length < 500) break;
      const nextId = String((data[data.length - 1] as any)[idColumn]);
      if (!isValidUuid(nextId) || nextId === lastId) {
        throw new Error("Delivery pagination cursor did not advance.");
      }
      lastId = nextId;
    }

    // Sortera klientsidan efter arrival_date DESC (senaste först)
    all.sort((a: any, b: any) => {
      const av = a[orderColumn];
      const bv = b[orderColumn];
      if (av == null || bv == null) {
        if (av == null && bv == null) return 0;
        if (av == null) return 1; // nulls last
        return -1;
      }
      return av < bv ? 1 : av > bv ? -1 : 0;
    });
    return all;
  }

  const reclaimedProductCount = new Set(
    reclamations.map((reclamation) => reclamation.sap_article_id),
  ).size;
  const goodProductCount = Math.max(totalProductCount - reclaimedProductCount, 0);
  const productPercentage =
    totalProductCount > 0 ? ((goodProductCount / totalProductCount) * 100).toFixed(2) : "0.00";
  const reclaimedPercentage =
    totalProductCount > 0 ? ((reclaimedProductCount / totalProductCount) * 100).toFixed(2) : "0.00";
  // Filter: Only eligible records where arrival is within last 4 days (regulatory requirement)
  // Users must apply for compensation within 4 days of delivery, otherwise no compensation
  const now = Date.now();
  const eligibleShelfLifeRecords = useMemo(() => {
    const filtered = shelfLifeRecords.filter((record) => {
      if (record.sap_data_missing === true) return false;
      if (!record.arrival_date || !record.expiry_date) return false;
      // Per-delivery check: exclude if there's ANY reclamation
      // specifically for this delivery (same store + same sap_article_id + same arrival_date/delivery_number).
      // Same product delivered again is independent.
      // Status does NOT matter — any existing reclamation blocks a new one.
      const hasExistingReclamationForDelivery = storeSpecificReclamations.some(
        (r) =>
          r.sap_article_id === record.sap_article_id &&
          (r.arrival_date === record.arrival_date || r.delivery_number === record.delivery_number),
      );
      if (hasExistingReclamationForDelivery) {
        return false;
      }
      const assessment = calculateShelfLifeStatus(
        record.arrival_date,
        record.expiry_date,
        record.shelf_lifetime_days,
      );
      if (!assessment || assessment.status !== "Reklamation") {
        return false;
      }
      if (!record.arrival_date) return false;
      const arrivalMs = new Date(record.arrival_date).getTime();
      if (Number.isNaN(arrivalMs)) return false;
      const daysSinceArrival = Math.floor((now - arrivalMs) / (1000 * 60 * 60 * 24));
      return daysSinceArrival >= 0 && daysSinceArrival <= 4;
    });
    // Sort by delivery_number so articles with same delivery number are grouped together
    return filtered.sort((a, b) => {
      const numA = a.delivery_number ?? "";
      const numB = b.delivery_number ?? "";
      if (numA !== numB) return numA.localeCompare(numB);
      const zoneA = getMappedFlow(categoryMappings, a.category).toLowerCase();
      const zoneB = getMappedFlow(categoryMappings, b.category).toLowerCase();
      return zoneA.localeCompare(zoneB);
    });
  }, [shelfLifeRecords, reclamations, now, categoryMappings]);
  const hasImportedDeliveries = deliveryStatistics.length > 0;

  // Dashboard records: only articles with actual delivery data that can be assessed
  const dashboardRecords = useMemo(() => {
    return shelfLifeRecords.filter((r) => {
      if (!r.arrival_date || !r.delivery_number) return false;
      // Exclude records that can't be properly assessed (missing dates or shelf life)
      const status = getShelfLifeStatus(r);
      return status === "OK" || status === "Kräver ersättning";
    });
  }, [shelfLifeRecords]);

  // Dashboard records filtered by the selected statistics period
  const periodDashboardRecords = useMemo(() => {
    if (!deliveryStatistics.length) return dashboardRecords;
    const now = new Date();
    const { start, end } = getStatisticsPeriodRange(
      statisticsPeriod,
      now,
      statisticsCustomFrom,
      statisticsCustomTo,
    );
    return dashboardRecords.filter((r) => {
      if (!r.arrival_date) return false;
      const d = new Date(r.arrival_date);
      return d >= start && d < end;
    });
  }, [
    dashboardRecords,
    statisticsPeriod,
    statisticsCustomFrom,
    statisticsCustomTo,
    deliveryStatistics.length,
  ]);

  // Handle file upload
  const handleFileUpload = async (fileOrEvent: File | React.ChangeEvent<HTMLInputElement>) => {
    const file = fileOrEvent instanceof File ? fileOrEvent : fileOrEvent.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setImportError("Endast .xlsx-filer kan laddas upp.");
      return;
    }

    setIsLoading(true);
    setImportError(null);
    setImportSuccess(null);

    try {
      const parsed = await parseDeliveryNoteExcel(file);
      setDeliveryNotes(parsed.rows);
      const matchError = await handleMatchProducts(parsed.rows);
      if (matchError) return;

      // Track imported SAP article IDs for undo functionality
      const importedIds = new Set<string>(
        parsed.rows.filter((row) => row.sapProduktId).map((row) => String(row.sapProduktId).trim()),
      );
      setImportedSapArticleIds(importedIds);
      setImportSuccess(`Importerade och sparade ${parsed.totalRows} artiklar`);
    } catch (error) {
      console.error("Import error:", error);
      setImportError("Kunde inte importera filen. Kontrollera formatet.");
      setImportedSapArticleIds(new Set());
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch delivery notes from SAP via Chrome Extension proxy
  const handleFetchSapDeliveryNotes = async (
    supplyingDCInput: string,
    deliveryDateFrom: string,
    deliveryDateTo: string,
    optionalFilters: typeof sapImportOptionalFilters,
  ) => {
    if (!activeStore) {
      toast.error("Ingen aktiv butik vald");
      return;
    }

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDateFrom) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDateTo) ||
      deliveryDateFrom > deliveryDateTo
    ) {
      toast.error("Ange ett giltigt datumintervall (startdatum måste vara före slutdatum)");
      return;
    }

    const supplyingDCs = supplyingDCInput
      .split(",")
      .map((dc) => dc.trim())
      .filter(Boolean);

    setSapFetchDialogOpen(true);
    setSapFetchStatus({
      total: 0,
      fetched: 0,
      withShelfLife: 0,
      withoutShelfLife: 0,
      errorCount: 0,
      remaining: 0,
      visible: true,
      isPreparing: true,
      source: "delivery-notes",
    });

    // Vänta på att Chrome Extension är redo innan vi skickar SAP-begäran
    if (sapExtensionInstalled) {
      console.log("[handleFetchSapDeliveryNotes] Waiting for Chrome Extension to be ready...");
      const extensionReady = await ensureExtensionReady(10, 500);
      if (!extensionReady) {
        console.error("[handleFetchSapDeliveryNotes] Chrome Extension not ready after retries");
        failSapFetch(
          new Error(
            "Chrome Extension är inte redo. Kontrollera att 'Intern Proxy Bridge' är installerat och aktiverat.",
          ),
        );
        return;
      }
      console.log("[handleFetchSapDeliveryNotes] Chrome Extension is ready");
    }

    const storeId = String(activeStore!.sap_site_id ?? "");

    const params: SapDeliveryNoteParams = {
      receivingStore: storeId,
      deliveryDate: deliveryDateFrom,
      deliveryDatet: deliveryDateTo,
      supplyingDC: supplyingDCs,
      ...optionalFilters,
    };

    toast.info(
      `Hämtar följesedel från SAP för butik ${storeId}, DC ${
        supplyingDCs.join(", ") || "alla"
      }, datum ${deliveryDateFrom}–${deliveryDateTo}...`,
    );

    let rows: DeliveryNoteRow[];
    try {
      rows = await fetchSapDeliveryNotes(storeId, params);
    } catch (error) {
      failSapFetch(error);
      return;
    }

    if (rows.length === 0) {
      toast.info("Inga leveransrader hittades från SAP för det angivna datumet");
      setSapFetchStatus({
        total: 0,
        fetched: 0,
        withShelfLife: 0,
        withoutShelfLife: 0,
        errorCount: 0,
        remaining: 0,
        visible: true,
        isPreparing: false,
        source: "delivery-notes",
      });
      return;
    }

    // Filtrera bort leveransdatum som redan finns i databasen (butiksspecifikt).
    // Leveransdatum som redan har importerats ska inte hämtas på nytt.
    const dateSet = new Set(rows.map((r) => r.leveransdag).filter((d): d is string => d != null));
    const alreadyDelivered = new Set<string>();
    if (dateSet.size > 0) {
      const sortedDates = Array.from(dateSet).sort();
      const startDate = `${sortedDates[0]}T00:00:00.000Z`;
      const endDate = new Date(`${sortedDates[sortedDates.length - 1]}T00:00:00.000Z`);
      endDate.setUTCDate(endDate.getUTCDate() + 1);
      let lastId: string | null = null;
      const pageSize = 500;

      while (true) {
        let query = supabaseClient
          .from("store_product_deliveries")
          .select("id, arrival_date")
          .eq("store_id", activeStore!.id)
          .gte("arrival_date", startDate)
          .lt("arrival_date", endDate.toISOString())
          .order("id", { ascending: true })
          .range(0, pageSize - 1);
        if (lastId) query = query.gt("id", lastId);

        const { data, error } = await query;
        if (error) {
          failSapFetch(error);
          return;
        }

        for (const delivery of data ?? []) {
          const timestamp = new Date(delivery.arrival_date).getTime();
          if (!Number.isNaN(timestamp)) {
            alreadyDelivered.add(new Date(timestamp).toISOString().slice(0, 10));
          }
        }

        if (!data || data.length < pageSize) break;
        const nextId = String(data[data.length - 1].id);
        if (!isValidUuid(nextId) || nextId === lastId) {
          failSapFetch(new Error("Pagineringen av befintliga leveransdatum gick inte vidare."));
          return;
        }
        lastId = nextId;
      }
    }
    const newRows = rows.filter((r) => !r.leveransdag || !alreadyDelivered.has(r.leveransdag));

    if (newRows.length === 0) {
      toast.info(
        `Alla ${rows.length} leveransrader finns redan i databasen — inga nya datum att hämta`,
      );
      setSapFetchStatus({
        total: rows.length,
        fetched: 0,
        withShelfLife: 0,
        withoutShelfLife: 0,
        errorCount: 0,
        remaining: 0,
        visible: true,
        isPreparing: false,
        source: "delivery-notes",
      });
      return;
    }

    setDeliveryNotes(newRows);
    setImportError(null);
    const skipped = rows.length - newRows.length;
    setSapFetchStatus({
      total: newRows.length,
      fetched: 0,
      withShelfLife: 0,
      withoutShelfLife: 0,
      errorCount: 0,
      remaining: newRows.length,
      visible: true,
      isPreparing: true,
      source: "delivery-notes",
    });

    const matchError = await handleMatchProducts(newRows);
    if (matchError) {
      failSapFetch(
        new Error(`Hämtade följesedlar från SAP men kunde inte spara dem: ${matchError}`),
      );
      return;
    }

    toast.success(
      skipped > 0
        ? `Hämtade och sparade ${newRows.length} följesedelsrader (${skipped} rader från befintliga datum hoppades över)`
        : `Hämtade och sparade ${newRows.length} följesedelsrader`,
    );
    setSapFetchStatus({
      total: newRows.length,
      fetched: newRows.length,
      withShelfLife: 0,
      withoutShelfLife: 0,
      errorCount: 0,
      remaining: 0,
      visible: true,
      isPreparing: false,
      source: "delivery-notes",
    });
  };

  // Undo a delivery note upload: remove the imported articles' rows from
  // products and store_product_deliveries, then reset local import state.
  const undoImport = async () => {
    if (importedSapArticleIds.size === 0) return;
    const ids = Array.from(importedSapArticleIds);
    setIsLoading(true);
    try {
      const { error: deliveryDeleteError } = await supabase
        .from("store_product_deliveries")
        .delete()
        .eq("store_id", activeStore!.id)
        .in("sap_article_id", ids);
      if (deliveryDeleteError) throw deliveryDeleteError;
      const { error: productDeleteError } = await supabase
        .from("products")
        .delete()
        .eq("store_id", activeStore!.id)
        .in("sap_article_id", ids);
      if (productDeleteError) throw productDeleteError;
      setImportedSapArticleIds(new Set());
      setDeliveryNotes([]);
      setMatchResults([]);
      setImportSuccess(null);
      invalidateProductsCache();
      await loadShelfLifeData();
      toast.success(`Ångrade uppladdning av ${ids.length} artiklar.`);
    } catch (error) {
      console.error("Undo import error:", error);
      toast.error("Kunde inte ångra uppladdningen.");
    } finally {
      setIsLoading(false);
    }
  };

  // Handle product matching
  const handleMatchProducts = async (rows = deliveryNotes): Promise<string | null> => {
    if (!rows || rows.length === 0) {
      const message = "Ingen följesedel att matcha. Importera först.";
      setImportError(message);
      return message;
    }

    setIsLoading(true);
    setImportError(null);

    try {
      const results = await matchDeliveryNoteToProducts(supabase, activeStore!.id, rows);
      setMatchResults(results);

      // Auto-create unmatched products
      // Inkludera ALLA nya produkter (även utan BNR) för att undvika FK-fel vid delivery-insert
      // För BNR-användning (e.g. products_ean_unique), vi behåller ean=null om BNR saknas
      const newProducts = results
        .filter((r) => r.isNewProduct && (r.row.bnr || r.row.sapProduktId))
        .map((r) => {
          const bnr = r.row.bnr ? String(r.row.bnr).trim() : null;
          const sapId = r.row.sapProduktId ? String(r.row.sapProduktId).trim() : null;
          return {
            store_id: activeStore!.id,
            sap_article_id: sapId,
            ean: null,
            bnr: bnr && bnr.length > 0 ? bnr : null,
            name: r.row.produkt || "Okänd produkt",
            brand: r.row.varumärke || null,
            size: r.row.innehåll || null,
            unit: r.row.beställningsenhet || null,
            category: r.row.kategori || null,
            updated_at: new Date().toISOString(),
          };
        });

      if (newProducts.length > 0) {
        // Deduplicera på sap_article_id inom samma batch (förhindrar dubbletter)
        const seenKeys = new Set();
        const deduped = newProducts.filter((p) => {
          if (!p.sap_article_id) return false;
          if (seenKeys.has(p.sap_article_id)) return false;
          seenKeys.add(p.sap_article_id);
          return true;
        });

        // Batcha upsert i grupper om 500 för att hantera stora dataset
        const UPSERT_BATCH_SIZE = 500;
        for (let i = 0; i < deduped.length; i += UPSERT_BATCH_SIZE) {
          const batch = deduped.slice(i, i + UPSERT_BATCH_SIZE);
          const { error: upsertErr } = await supabase
            .from("products")
            .upsert(batch, { onConflict: "store_id,sap_article_id", ignoreDuplicates: false });

          if (upsertErr) {
            console.error("Upsert error:", upsertErr);
            throw upsertErr;
          }
        }
      }

      const deliveryRows = results
        .map((result) => ({
          sap_article_id: result.row.sapProduktId?.trim(),
          store_id: activeStore!.id,
          arrival_date: result.row.leveransdag,
          best_before_date: result.row.bastForeDatum,
          quantity: Number.parseInt(result.row.levereradKvantitet, 10) || 0,
          status: result.row.leveransstatus || "Levererad",
          delivery_number: result.row.leveransnummer || null,
          order_number: result.row.ordernummer || null,
          order_line: result.row.orderrad || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          pallet_number: result.row.pallnummer || null,
          product_name: result.row.produkt || null,
          brand: result.row.varumärke || null,
          bnr: result.row.bnr || null,
          content: result.row.innehåll || null,
          order_quantity: result.row.beställningskvantitet || null,
          order_unit: result.row.beställningsenhet || null,
          unit_conversion: result.row.enhetsomvandling || null,
          actual_weight_kg: result.row.sannViktKg || null,
          price_per_delivery_unit: result.row.prisPerLeveransenhet || null,
          total_price: result.row.totalpris || null,
          category: result.row.kategori || null,
          expected_quantity: result.row.förväntadKvantitet || null,
          delivery_status: result.row.leveransstatus || null,
        }))
        .filter((row) => row.sap_article_id);

      if (deliveryRows.length > 0) {
        // Samla leveransnummer först för delete
        const deliveryNumbers = Array.from(
          new Set(
            deliveryRows.map((r) => r.delivery_number).filter((n): n is string => Boolean(n)),
          ),
        );

        // Atomisk import: en RPC-transaktion (delete + insert) per fil
        const { error: rpcError } = await supabase.rpc("replace_store_deliveries", {
          p_store_id: activeStore!.id,
          p_delivery_numbers: deliveryNumbers,
          p_rows: deliveryRows,
        });
        if (rpcError) throw rpcError;
      }

      await loadShelfLifeData();
      invalidateProductsCache();
      setStep("shelf-life");
      setImportSuccess(
        `Matchade ${results.filter((r) => r.product).length} produkter. Skapade ${newProducts.length} nya.`,
      );
      return null;
    } catch (error) {
      console.error("Match error:", error);
      const message =
        error instanceof Error ? error.message : "Okänt fel vid matchning eller sparning.";
      setImportError(`Kunde inte matcha eller spara produkter: ${message}`);
      return message;
    } finally {
      setIsLoading(false);
    }
  };

  // Refresh reclamations when opening their management view.
  useEffect(() => {
    if (step !== "reclamations" || !activeStore?.id) return;
    fetchAllRows(supabase, "reclamations", "*", {
      column: "store_id",
      value: activeStore.id,
    })
      .then((data) => setReclamations(data as Reclamation[]))
      .catch((error) => console.error("Error loading reclamations:", error));
  }, [step, activeStore?.id]);

  async function loadPageData(forceRefresh = false) {
    if (!activeStore?.id || !user?.id) return;
    const storeId = activeStore.id;
    const userId = user.id;
    setIsLoading(true);
    try {
      const cached = forceRefresh ? null : await readReplacementPageCache(userId, storeId);
      if (cached) {
        const sharedShelfLife = shelfLifeCache.current.get(shelfLifeColumns);
        if (!sharedShelfLife) shelfLifeCache.current.set(shelfLifeColumns, cached.shelfLife);
        const pageData = sharedShelfLife ? { ...cached, shelfLife: sharedShelfLife } : cached;
        await loadShelfLifeData(30, pageData);
        if (sharedShelfLife) {
          await writeReplacementPageCache(userId, storeId, pageData);
        }
        setReclamations(cached.reclamations as Reclamation[]);
        setReclamationStatuses(createReclamationStatusMap(cached.reclamations));
        setCategoryMappings(cached.categoryMappings as DeliveryCategoryMapping[]);
        setDeliveryCategories(cached.deliveryCategories);
        setHiddenCategories(cached.hiddenCategories);
        setGlobalHiddenCategories(cached.globalHiddenCategories);
        setTotalProductCount(cached.totalProductCount);
        return;
      }

      const [
        products,
        shelfLife,
        deliveries,
        reclamationsData,
        mappings,
        hidden,
        globalHidden,
        productCountResult,
      ] = await withTimeout(
        Promise.all([
          getProductsData(storeId, "id, sap_article_id, name, brand, category", forceRefresh),
          getShelfLifeData(shelfLifeColumns, forceRefresh),
          fetchRecentDeliveringsData(supabaseClient, storeId),
          fetchAllRows(supabase, "reclamations", "*", {
            column: "store_id",
            value: storeId,
          }),
          loadCategoryMappings(),
          supabase
            .from("store_hidden_categories")
            .select("category")
            .eq("store_id", storeId)
            .eq("is_hidden", true),
          supabase.from("global_hidden_categories").select("category").eq("is_hidden", true),
          supabase
            .from("products")
            .select("id", { count: "exact", head: true })
            .eq("store_id", storeId)
            .eq("is_active", true),
        ]),
        120_000,
      );
      if (hidden.error) throw hidden.error;
      if (globalHidden.error) throw globalHidden.error;
      if (productCountResult.error) throw productCountResult.error;

      const snapshot: ReplacementPageCache = {
        products,
        shelfLife,
        deliveries,
        reclamations: reclamationsData,
        categoryMappings: mappings.categoryMappings,
        deliveryCategories: mappings.deliveryCategories,
        hiddenCategories: (hidden.data ?? []).map((row) => String(row.category)),
        globalHiddenCategories: (globalHidden.data ?? []).map((row) => String(row.category)),
        totalProductCount: productCountResult.count ?? 0,
      };
      await loadShelfLifeData(30, snapshot);
      setReclamations(snapshot.reclamations as Reclamation[]);
      setReclamationStatuses(createReclamationStatusMap(snapshot.reclamations));
      setCategoryMappings(snapshot.categoryMappings as DeliveryCategoryMapping[]);
      setDeliveryCategories(snapshot.deliveryCategories);
      setHiddenCategories(snapshot.hiddenCategories);
      setGlobalHiddenCategories(snapshot.globalHiddenCategories);
      setTotalProductCount(snapshot.totalProductCount);
      await writeReplacementPageCache(userId, storeId, snapshot);
    } catch (error) {
      console.error("Initial data load failed:", error);
      setImportError("Kunde inte ladda ersättningskontrollens data.");
    } finally {
      setIsLoading(false);
      setIsInitialLoading(false);
    }
  }

  function createReclamationStatusMap(rows: Record<string, any>[]) {
    const map = new Map<string, string>();
    for (const row of rows) {
      if (!map.has(row.sap_article_id)) {
        map.set(
          row.sap_article_id,
          row.status === "Ej skickad" ? "Granskas av butikssupporten" : row.status,
        );
      }
    }
    return map;
  }

  // Reload only when the authenticated user or active store changes.
  useEffect(() => {
    if (!activeStore?.id || !user?.id) return;
    void (async () => {
      await loadPageData();
    })();
    // Load only when the authenticated user or active store changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStore?.id, user?.id]);

  // Load shelf life data
  async function loadShelfLifeData(
    days: number = 30,
    cachedData?: Pick<ReplacementPageCache, "products" | "shelfLife" | "deliveries">,
  ) {
    setIsLoading(true);
    try {
      const [productsData, masterData, deliveriesData] = cachedData
        ? [cachedData.products, cachedData.shelfLife, cachedData.deliveries]
        : await Promise.all([
            getProductsData(activeStore!.id, "id, sap_article_id, name, brand, category"),
            getShelfLifeData(shelfLifeColumns),
            fetchRecentDeliveringsData(supabaseClient, activeStore!.id),
          ]);
      if (cachedData && !shelfLifeCache.current.has(shelfLifeColumns)) {
        shelfLifeCache.current.set(shelfLifeColumns, cachedData.shelfLife);
      }

      setImportDates(
        Array.from(
          new Set(
            (deliveriesData ?? [])
              .filter((row: any) => row.arrival_date != null)
              .map((row: any) => String(row.arrival_date)),
          ),
        ),
      );

      // Filter masterData to only articles that exist in this store's products
      const activeSapArticleIds = new Set(
        (productsData ?? []).map((p: any) => p.sap_article_id).filter(Boolean),
      );
      const filteredMasterData = (masterData ?? []).filter((m: any) =>
        activeSapArticleIds.has(m.sap_article_id),
      );

      const masterMap = new Map(
        filteredMasterData.map((record: any) => [record.sap_article_id, record]),
      );
      const deliveriesByArticle = new Map<string, any[]>();
      for (const delivery of deliveriesData ?? []) {
        const list = deliveriesByArticle.get(delivery.sap_article_id) ?? [];
        list.push(delivery);
        deliveriesByArticle.set(delivery.sap_article_id, list);
      }

      const latestDelivery = new Map<string, any>();
      for (const [sapArticleId, deliveries] of deliveriesByArticle) {
        // Arrayen är sorterad med senaste arrival_date först.
        // Prioritet: först "Levererad"-status, annars vilken som helst med arrival_date.
        let found: any = null;
        for (const d of deliveries) {
          if (d.status === "Levererad" && d.arrival_date) {
            found = d;
            break;
          }
        }
        if (!found) {
          for (const d of deliveries) {
            if (d.arrival_date) {
              found = d;
              break;
            }
          }
        }
        if (found) {
          latestDelivery.set(sapArticleId, found);
        }
      }

      const productMap = new Map(
        (productsData ?? []).map((product: any) => [product.sap_article_id, product]),
      );
      const mergedArticleIds = new Set<string>([
        ...(productsData ?? []).map((p: any) => p.sap_article_id),
        ...latestDelivery.keys(),
      ]);
      setShelfLifeRecords(
        [...mergedArticleIds].map((sapArticleId) => {
          const product = productMap.get(sapArticleId) ?? {};
          const masterRecord = masterMap.get(sapArticleId);
          const delivery = latestDelivery.get(sapArticleId) ?? {};

          // Determine if SAP data is missing (only true when explicitly set by SAP import)
          const isSapDataMissing = masterRecord?.sap_data_missing === true;

          // If no SAP data exists at all (master is undefined), set to null (not fetched yet)
          const sapDataState = masterRecord ? (isSapDataMissing ? true : null) : null;

          return {
            id: delivery.id ?? product.id ?? sapArticleId,
            sap_article_id: sapArticleId,
            shelf_lifetime_days: Number(
              masterRecord?.shelf_lifetime_days > 0 ? masterRecord.shelf_lifetime_days : 0,
            ),
            expiry_date: (delivery.best_before_date ?? "") as string,
            arrival_date: (delivery.arrival_date ?? "") as string,
            compensation_price_ore: Number(masterRecord?.default_compensation_price_ore ?? 2),
            product_name: (product.name ?? delivery.product_name ?? "Okänd produkt") as string,
            brand: (product.brand ?? delivery.brand ?? "") as string,
            product_url: getSapProductUrl(activeStore!.sap_site_id, sapArticleId),
            delivery_status: (delivery.status ?? "") as string,
            created_at: (product.created_at ?? new Date().toISOString()) as string,
            updated_at: (product.updated_at ?? new Date().toISOString()) as string,
            category: (product.category ?? delivery.category ?? "") as string,
            delivery_number: (delivery.delivery_number ?? null) as string | null,
            total_price: (delivery.total_price ?? null) as string | null,
            sap_data_missing: Boolean(sapDataState),
            next_sap_check: (masterRecord?.next_sap_check ?? null) as string | null,
          } as ShelfLifeRecord;
        }),
      );
      setDeliveryStatistics(
        Array.from(
          (deliveriesData ?? [])
            .reduce((acc: Map<string, DeliveryStatistic>, delivery: any) => {
              if (!delivery.delivery_number && !delivery.arrival_date) return acc;
              const deliveryKey =
                delivery.delivery_number ||
                `article-${delivery.sap_article_id}-${delivery.arrival_date || "no-date"}`;
              const qty = parseInt(delivery.quantity || delivery.qty || 0, 10) || 0;
              const expiry = delivery.best_before_date || "";
              const arrival = delivery.arrival_date || "";
              const shelfDays =
                delivery.shelf_lifetime_days !== undefined && delivery.shelf_lifetime_days > 0
                  ? delivery.shelf_lifetime_days
                  : delivery.master_shelf_lifetime_days || 0;
              const shouldReclaim =
                arrival && expiry && shelfDays > 0
                  ? calculateShelfLifeStatus(arrival, expiry, shelfDays)?.status === "Reklamation"
                    ? Math.ceil(qty * 0.5)
                    : 0
                  : 0;
              const okCount = Math.max(0, qty - shouldReclaim);

              const existing = acc.get(deliveryKey);
              if (existing) {
                existing.totalProducts = (existing.totalProducts ?? 0) + qty;
                existing.shouldReclaim = (existing.shouldReclaim ?? 0) + shouldReclaim;
                existing.okCount = (existing.okCount ?? 0) + okCount;
                existing.product_name =
                  existing.product_name || delivery.product_name || "Okänd produkt";
                existing.brand = existing.brand || delivery.brand || "";
                existing.category = existing.category || delivery.category || "";
                existing.arrival_date = existing.arrival_date || arrival;
                existing.expiry_date = existing.expiry_date || expiry;
                existing.delivery_status = existing.delivery_status || delivery.status || "";
                existing.hasShelfLife = existing.hasShelfLife || shelfDays > 0;
                existing.shelf_lifetime_days = existing.shelf_lifetime_days || shelfDays;
              } else {
                acc.set(deliveryKey, {
                  sap_article_id: delivery.sap_article_id,
                  product_name: delivery.product_name || "Okänd produkt",
                  brand: delivery.brand || "",
                  arrival_date: arrival,
                  expiry_date: expiry,
                  delivery_status: delivery.status || "",
                  category: delivery.category || "",
                  total_price: delivery.total_price || null,
                  totalProducts: qty,
                  shouldReclaim,
                  okCount,
                  shelf_lifetime_days: shelfDays,
                  hasShelfLife: shelfDays > 0,
                  id: delivery.id,
                  delivery_number: delivery.delivery_number || null,
                });
              }
              return acc;
            }, new Map<string, DeliveryStatistic>())
            .values(),
        )
          .sort((a: DeliveryStatistic, b: DeliveryStatistic) => {
            const aDate = a.arrival_date ? new Date(a.arrival_date).getTime() : 0;
            const bDate = b.arrival_date ? new Date(b.arrival_date).getTime() : 0;
            return bDate - aDate;
          })
          .map((stat: DeliveryStatistic) => stat),
      );
      if (!cachedData && user?.id && activeStore?.id) {
        const pageCache = await readReplacementPageCache(user.id, activeStore.id);
        if (pageCache) {
          await writeReplacementPageCache(user.id, activeStore.id, {
            ...pageCache,
            products: productsData,
            shelfLife: masterData,
            deliveries: deliveriesData,
          });
        }
      }
      return { products: productsData, shelfLife: masterData, deliveries: deliveriesData };
    } catch (error) {
      console.error("Error loading shelf life:", error);
      setImportError("Kunde inte ladda hållbarhetsdata.");
      return null;
    } finally {
      setIsLoading(false);
    }
  }

  // Admin only: fetch all articles with SAKNAS I SAP
  const fetchMissingSapArticles = async () => {
    if (!activeStore || user?.role !== "admin") {
      toast.error("Endast administratörer kan köra denna funktion.");
      return;
    }

    beginSapFetch();
    const useProxy = sapExtensionInstalled;

    // Fetch all articles from product_shelf_life with sap_data_missing = true
    // Use pagination to avoid 400 errors from too many rows
    const PAGE_SIZE = 1000;
    const allMissingSapData: any[] = [];
    let lastId: string | null = null;
    let hasMore = true;

    while (hasMore) {
      let query = supabase
        .from("product_shelf_life")
        .select("id, sap_article_id, shelf_lifetime_days, next_sap_check")
        .eq("sap_data_missing", true)
        .order("id", { ascending: true });
      if (lastId !== null) query = query.gt("id", lastId);
      query = query.range(0, PAGE_SIZE - 1);

      const { data: pageData, error: pageError } = await query;
      if (pageError) {
        console.error("Error fetching missing SAP articles:", pageError);
        failSapFetch(pageError);
        return;
      }
      if (!pageData || pageData.length === 0) {
        hasMore = false;
      } else {
        allMissingSapData.push(...pageData);
        const nextId = pageData[pageData.length - 1].id;
        if (!isValidUuid(nextId) || nextId === lastId) {
          failSapFetch(new Error("Pagineringen av SAP-artiklar gick inte vidare."));
          return;
        }
        lastId = nextId;
        if (pageData.length < PAGE_SIZE) {
          hasMore = false;
        }
      }
    }
    const now = Date.now();
    const missingSapData = allMissingSapData.filter((row) => {
      return isSapCooldownExpired(row.next_sap_check, now);
    });

    if (!missingSapData || missingSapData.length === 0) {
      setIsLoading(false);
      setSapFetchDialogOpen(false);
      toast.info("Inga artiklar med SAKNAS I SAP är redo att hämtas.");
      return;
    }

    // Remove duplicates
    const uniqueArticles = [...new Set(missingSapData.map((item) => item.sap_article_id))];

    toast.info(`Hittade ${uniqueArticles.length} artiklar med SAKNAS I SAP. Hämtar från SAP...`);

    // Vänta på att Chrome Extension är redo
    if (useProxy) {
      console.log("[fetchMissingSapArticles] Waiting for Chrome Extension to be ready...");
      const extensionReady = await ensureExtensionReady(10, 500);
      if (!extensionReady) {
        console.error("[fetchMissingSapArticles] Chrome Extension not ready after retries");
        failSapFetch(
          new Error(
            "Chrome Extension är inte redo. Kontrollera att 'Intern Proxy Bridge' är installerat och aktiverat.",
          ),
        );
        return;
      }
      console.log("[fetchMissingSapArticles] Chrome Extension is ready");
    }

    let successCount = 0;
    let errorCount = 0;
    let missingInSapCount = 0;

    const total = uniqueArticles.length;
    setSapFetchStatus({
      total,
      fetched: 0,
      withShelfLife: 0,
      withoutShelfLife: 0,
      errorCount: 0,
      remaining: total,
      visible: true,
      isPreparing: false,
    });

    const statusInterval = window.setInterval(() => {
      const total = uniqueArticles.length;
      const fetched = successCount + errorCount;
      const withShelfLife = successCount;
      const withoutShelfLife = missingInSapCount;
      const remaining = Math.max(total - fetched, 0);
      setSapFetchStatus({
        total,
        fetched,
        withShelfLife,
        withoutShelfLife,
        errorCount,
        remaining,
        visible: true,
        isPreparing: false,
      });
    }, 2000);
    sapFetchIntervalRef.current = () => window.clearInterval(statusInterval);

    // Förbered produkttabellen ( EAN-check) — hämta alla produkter som matchar
    // artiklarna vi ska hämta, så att vi tidigt kan se om artikeln redan har
    // ett EAN. Detta undviker uppdateringar av EAN som redan finns i databasen
    // och därmed unikvitetsfel från Supabase.
    const BATCH_SIZE = 100;
    const articleChunks = chunk(uniqueArticles, BATCH_SIZE);
    const existingProducts: { ean?: string | null; sap_article_id?: string; store_id?: string }[] =
      [];

    for (const articleChunk of articleChunks) {
      const { data, error } = await supabase
        .from("products")
        .select("ean, sap_article_id, store_id")
        .in("sap_article_id", articleChunk);
      if (error) throw error;
      if (data) existingProducts.push(...data);
    }
    const existingProductsByArticle = new Map<string, { ean?: string | null; store_id?: string }>();
    for (const p of existingProducts) {
      if (p.sap_article_id) {
        existingProductsByArticle.set(p.sap_article_id, p);
      }
    }

    // Build map for store-level EAN conflicts (different stores)
    const eanToStoreMap = new Map<string, string>();
    for (const p of existingProducts ?? []) {
      if (p.ean && p.store_id && p.store_id !== activeStore!.id) {
        eanToStoreMap.set(p.ean, p.store_id);
      }
    }

    // Bounded-concurrency fetch
    const CONCURRENCY = 6;
    const fetchResults = await runWithConcurrencySettled(
      uniqueArticles,
      async (sapArticleId) => {
        const fetchPromise: Promise<any> = (async () => {
          try {
            const sapData = useProxy
              ? await (async () => {
                  const proxyResponse = await retryFetchViaProxy(
                    `https://s4r.sap.coop.se/sap/opu/odata/sap/RETAILSTORE_ORDER_PRODUCT_SRV/StoreProducts(StoreID='${encodeURIComponent(activeStore!.sap_site_id ?? activeStore!.id)}',ProductID='${encodeURIComponent(sapArticleId)}')?$format=json`,
                    "GET",
                    { Accept: "application/json" },
                  );
                  // Check for unauthorized (401) - stop and show popup
                  if (proxyResponse.unauthorized) {
                    toast.error(
                      "SAP-autentisering misslyckades (401). Logga in i SAP igen eller kontakta administratör.",
                    );
                    throw new Error("UNAUTHORIZED");
                  }
                  if (!proxyResponse.success) {
                    console.error(
                      `[SAP fetch] Proxy failure for article ${sapArticleId}:`,
                      proxyResponse.error,
                    );
                    return {
                      sapArticleId,
                      error: proxyResponse.error,
                      success: false,
                      type: "proxy_failure",
                    };
                  }
                  const json = proxyResponse.data ?? "";
                  if (!json) {
                    return { sapArticleId, error: "No JSON data", success: false, type: "no_json" };
                  }
                  let parsed;
                  try {
                    parsed = JSON.parse(json);
                  } catch (e) {
                    return {
                      sapArticleId,
                      error: "JSON parse error",
                      success: false,
                      type: "parse_error",
                    };
                  }
                  const result = parsed.d || null;
                  if (parsed.error) {
                    const sapMsg =
                      parsed.error?.message?.value ?? parsed.error?.code ?? "Okänt SAP-fel";
                    console.error(
                      `[SAP fetch] SAP error for article ${sapArticleId}:`,
                      parsed.error,
                    );
                    return {
                      sapArticleId,
                      error: `SAP-fel: ${sapMsg}`,
                      success: false,
                      type: "sap_error",
                    };
                  }
                  if (!result) {
                    console.error(
                      `[SAP fetch] No data from SAP for article ${sapArticleId}`,
                      parsed,
                    );
                    return {
                      sapArticleId,
                      error: "No data from SAP",
                      success: false,
                      type: "no_data",
                    };
                  }
                  return { sapArticleId, data: result, success: true, type: "proxy_success" };
                })()
              : await fetchSapProductData(activeStore!.sap_site_id ?? activeStore!.id, sapArticleId)
                  .then((data) =>
                    data
                      ? { sapArticleId, data, success: true, type: "direct_success" }
                      : {
                          sapArticleId,
                          error: "No data from SAP",
                          success: false,
                          type: "no_data",
                        },
                  )
                  .catch((error) => {
                    console.error(`[SAP fetch] Direct error for article ${sapArticleId}:`, error);
                    return {
                      sapArticleId,
                      error: error.message,
                      success: false,
                      type: "direct_error",
                    };
                  });

            return sapData;
          } catch (err) {
            console.error(`[SAP fetch] Unexpected error for article ${sapArticleId}:`, err);
            return {
              sapArticleId,
              error: err instanceof Error ? err.message : String(err),
              success: false,
              type: "unexpected_error",
            };
          }
        })();
        const resolved = await fetchPromise;
        // Update counters incrementally so the status interval shows live progress
        if (resolved?.success === true) {
          successCount += 1;
        } else {
          errorCount += 1;
          missingInSapCount += 1;
        }
        return resolved;
      },
      { concurrency: CONCURRENCY },
    );

    // Final status update so the popup shows the correct "done" state
    // (interval ticks may not align with the last task completing).
    const fetched = successCount + errorCount;
    setSapFetchStatus((prev) =>
      prev
        ? {
            ...prev,
            fetched,
            withShelfLife: successCount,
            withoutShelfLife: missingInSapCount,
            remaining: Math.max(total - fetched, 0),
            errorCount,
            visible: true,
          }
        : null,
    );

    // Process results — collect rows first, then batch the DB writes.
    const UPSERT_BATCH_SIZE = 500;
    const shelfLifeUpserts: Record<string, unknown>[] = [];
    const eanUpdates: { sapArticleId: string; ean: string; updatedAt: string }[] = [];

    for (const result of fetchResults) {
      if (result.status === "rejected") {
        continue;
      }

      const { sapArticleId, data, success, type } = result.value;

      // Check for unauthorized error - stop all processing
      if (type === "unexpected_error" && result.value.error === "UNAUTHORIZED") {
        clearInterval(statusInterval);
        sapFetchIntervalRef.current = null;
        setIsLoading(false);
        setSapFetchStatus((previous) =>
          previous
            ? {
                ...previous,
                errorCount: Math.max(previous.errorCount, 1),
                errorMessage:
                  "SAP-autentisering misslyckades (401). Logga in i SAP igen eller kontakta administratör.",
                remaining: 0,
                isPreparing: false,
              }
            : previous,
        );
        return;
      }

      if (!success) {
        // Keep the existing SAP status and cooldown; this request did not succeed.
        continue;
      }

      if (!data) {
        // SAP returned HTTP 200 but no data (e.g. {"d":null}).
        const updatedAt = new Date().toISOString();
        const cooldownDays = Math.floor(Math.random() * (90 - 60 + 1)) + 60;
        const nextSapCheck = new Date();
        nextSapCheck.setDate(nextSapCheck.getDate() + cooldownDays);

        shelfLifeUpserts.push({
          sap_article_id: sapArticleId,
          shelf_lifetime_days: 0,
          sap_data_missing: true,
          next_sap_check: nextSapCheck.toISOString(),
          updated_at: updatedAt,
        });
        continue;
      }

      // Check if we got shelf_lifetime_days from SAP
      const shelfLifeDays = data.RemainingShelfLifeInDays
        ? parseInt(data.RemainingShelfLifeInDays, 10)
        : null;

      if (!shelfLifeDays || shelfLifeDays <= 0) {
        const updatedAt = new Date().toISOString();
        const cooldownDays = Math.floor(Math.random() * (90 - 60 + 1)) + 60;
        const nextSapCheck = new Date();
        nextSapCheck.setDate(nextSapCheck.getDate() + cooldownDays);

        shelfLifeUpserts.push({
          sap_article_id: sapArticleId,
          shelf_lifetime_days: 0,
          sap_data_missing: true,
          next_sap_check: nextSapCheck.toISOString(),
          updated_at: updatedAt,
        });
        continue;
      }

      // Valid shelf life data from SAP
      const updatedAt = new Date().toISOString();
      const nextSapCheck = new Date();
      nextSapCheck.setDate(nextSapCheck.getDate() + 14); // 2 weeks cooldown

      shelfLifeUpserts.push({
        sap_article_id: sapArticleId,
        shelf_lifetime_days: shelfLifeDays,
        sap_data_missing: false,
        next_sap_check: nextSapCheck.toISOString(),
        updated_at: updatedAt,
      });

      // Check if we need to update EAN in products table
      const existingProduct = existingProductsByArticle.get(sapArticleId);
      const sapEan = data.GlobalTradeItemNumber?.trim();
      if (sapEan && existingProduct?.ean !== sapEan) {
        // Skip if this EAN already exists in another store
        if (eanToStoreMap.has(sapEan)) {
          console.warn(
            `EAN ${sapEan} already exists in store ${eanToStoreMap.get(sapEan)}, skipping update for article ${sapArticleId}`,
          );
        } else {
          eanUpdates.push({ sapArticleId, ean: sapEan, updatedAt });
        }
      }
    }

    clearInterval(statusInterval);
    sapFetchIntervalRef.current = null;

    // Batch upsert shelf life records
    const writeErrorDetails: string[] = [];
    const savedShelfLifeRows: Record<string, unknown>[] = [];
    if (shelfLifeUpserts.length > 0) {
      for (let i = 0; i < shelfLifeUpserts.length; i += UPSERT_BATCH_SIZE) {
        const batch = shelfLifeUpserts.slice(i, i + UPSERT_BATCH_SIZE);
        const { error } = await supabase
          .from("product_shelf_life")
          .upsert(batch, { onConflict: "sap_article_id" });
        if (error) {
          console.error("Error upserting shelf life:", error);
          toast.error("Kunde inte spara hållbarhetsdata.");
          writeErrorDetails.push(error.message);
        } else {
          savedShelfLifeRows.push(...batch);
        }
      }
    }

    // Batch update EAN in products table
    if (eanUpdates.length > 0) {
      for (const update of eanUpdates) {
        const { error } = await supabase
          .from("products")
          .update({ ean: update.ean, updated_at: update.updatedAt })
          .eq("sap_article_id", update.sapArticleId)
          .eq("store_id", activeStore!.id);
        if (error) {
          console.error("Error updating EAN:", error);
          writeErrorDetails.push(error.message);
        }
      }
    }

    await persistShelfLifeCacheUpdates(savedShelfLifeRows);

    setIsLoading(false);
    // Popup never auto-closes — user dismisses manually via Dölj button
    if (errorCount > 0) {
      const firstFailedResult = fetchResults.find(
        (result) => result.status === "fulfilled" && result.value.success !== true,
      );
      const errorDetail =
        firstFailedResult?.status === "fulfilled" && firstFailedResult.value.error
          ? `: ${firstFailedResult.value.error}`
          : "";
      setSapFetchStatus((prev) =>
        prev
          ? {
              ...prev,
              visible: true,
              errorMessage: `${errorCount} artikel${errorCount === 1 ? "" : "lar"} misslyckades${errorDetail}`,
            }
          : null,
      );
    }
    if (writeErrorDetails.length > 0) {
      setSapFetchStatus((previous) =>
        previous
          ? {
              ...previous,
              errorCount: previous.errorCount + writeErrorDetails.length,
              errorMessage: [previous.errorMessage, ...writeErrorDetails.slice(0, 3)]
                .filter(Boolean)
                .join("; "),
            }
          : previous,
      );
    }

    if (errorCount > 0) {
      toast.error(
        `Hämtad ${successCount}/${uniqueArticles.length}. ${errorCount} artiklar misslyckades.`,
      );
    } else {
      toast.success(`Hämtad ${successCount}/${uniqueArticles.length} artiklar från SAP.`);
    }

    // Refresh data
    await loadShelfLifeData();
  };

  const importShelfLifeFromSap = async () => {
    if (!activeStore) {
      return;
    }

    beginSapFetch();
    const useProxy = sapExtensionInstalled;

    const now = new Date();

    // Hämta global cooldown-status (alla butiker, inte bara aktiv butik)
    const existingShelfLife = await fetchAllRows(
      supabase,
      "product_shelf_life",
      "id, sap_article_id, shelf_lifetime_days, next_sap_check, sap_data_missing",
    );
    const productsAcrossStores = await fetchAllRows(
      supabase,
      "products",
      "id, sap_article_id, store_id",
    );

    const existingMap = new Map(
      (existingShelfLife ?? []).map((r: any) => [
        r.sap_article_id,
        {
          shelf_lifetime_days: r.shelf_lifetime_days,
          next_sap_check: r.next_sap_check,
          sap_data_missing: r.sap_data_missing ?? false,
        },
      ]),
    );

    // Include products from every store; product_shelf_life is global master data,
    // so the active store must not limit which eligible article IDs are checked.
    const knownArticleIds = new Set<string>([
      ...(existingShelfLife ?? []).map((r: any) => r.sap_article_id),
      ...(productsAcrossStores ?? []).map((p: any) => p.sap_article_id),
      ...shelfLifeRecords.map((r) => r.sap_article_id),
    ]);

    // Bestäm vilka artiklar som är eligible (global cooldown per sap_article_id)
    // Filter eligible articles based on cooldown
    const eligibleByCooldown = [...knownArticleIds].filter((sapArticleId) => {
      if (typeof sapArticleId !== "string" || sapArticleId.length === 0) return false;
      const existing = existingMap.get(sapArticleId);
      return isSapCooldownExpired(existing?.next_sap_check, now.getTime());
    });

    // Prioritize: articles without valid shelf_lifetime_days (<= 0 or null) first
    const prioritizedEligible = eligibleByCooldown.sort((a, b) => {
      const existingA = existingMap.get(a);
      const existingB = existingMap.get(b);
      const hasShelfLifeA = !!existingA && existingA.shelf_lifetime_days > 0;
      const hasShelfLifeB = !!existingB && existingB.shelf_lifetime_days > 0;

      // Articles without shelf_lifetime_days should come first
      if (hasShelfLifeA && !hasShelfLifeB) return 1;
      if (!hasShelfLifeA && hasShelfLifeB) return -1;

      // Then sort by remaining shelf life (shorter first for quicker results)
      const daysA = hasShelfLifeA ? existingA.shelf_lifetime_days : 0;
      const daysB = hasShelfLifeB ? existingB.shelf_lifetime_days : 0;
      return daysA - daysB;
    });

    console.log(
      "[importShelfLifeFromSap] eligible (cooldown expired or not set):",
      prioritizedEligible.length,
      "articles",
    );
    if (prioritizedEligible.length > 0) {
      console.log("[importShelfLifeFromSap] First eligible:", prioritizedEligible[0]);
    }

    if (prioritizedEligible.length === 0) {
      setIsLoading(false);
      setSapFetchDialogOpen(false);
      toast.info("Inga artiklar att uppdatera från SAP just nu.");
      return;
    }

    // Vänta på att Chrome Extension är redo innan vi skickar artiklar
    if (useProxy) {
      console.log("[importShelfLifeFromSap] Waiting for Chrome Extension to be ready...");
      const extensionReady = await ensureExtensionReady(10, 500);
      if (!extensionReady) {
        console.error("[importShelfLifeFromSap] Chrome Extension not ready after retries");
        failSapFetch(
          new Error(
            "Chrome Extension är inte redo. Kontrollera att 'Intern Proxy Bridge' är installerat och aktiverat.",
          ),
        );
        return;
      }
      console.log("[importShelfLifeFromSap] Chrome Extension is ready");
    }

    let successCount = 0;
    let errorCount = 0;
    let firstTimeCount = 0;
    let changedCount = 0;
    let missingInSapCount = 0;

    // Uppdateringsintervall för popup (istället för console-logg)
    const statusInterval = window.setInterval(() => {
      const total = prioritizedEligible.length;
      const fetched = successCount + errorCount;
      const withShelfLife = successCount;
      const withoutShelfLife = missingInSapCount;
      const remaining = Math.max(total - fetched, 0);
      setSapFetchStatus({
        total,
        fetched,
        withShelfLife,
        withoutShelfLife,
        errorCount,
        remaining,
        visible: true,
        isPreparing: false,
      });
    }, 2000);
    sapFetchIntervalRef.current = () => window.clearInterval(statusInterval);
    const total = prioritizedEligible.length;
    const fetched = successCount + errorCount;
    const withShelfLife = successCount;
    const withoutShelfLife = missingInSapCount;
    const remaining = Math.max(total - fetched, 0);
    setSapFetchStatus({
      total,
      fetched,
      withShelfLife,
      withoutShelfLife,
      errorCount,
      remaining,
      visible: true,
      isPreparing: false,
    });

    // Förbered produkttabellen ( EAN-check) — hämta alla produkter som matchar
    // artiklarna vi ska hämta, så att vi tidigt kan se om artikeln redan har
    // ett EAN. Detta undviker uppdateringar av EAN som redan finns i databasen
    // och därmed unikvitetsfel från Supabase.
    // Batch the .in() clause to avoid URL length limits (Supabase has ~2KB limit)
    const BATCH_SIZE = 100;
    const articleChunks = chunk(prioritizedEligible, BATCH_SIZE);
    const existingProducts: { ean?: string | null; sap_article_id?: string; store_id?: string }[] =
      [];

    for (const articleChunk of articleChunks) {
      const { data, error } = await supabase
        .from("products")
        .select("ean, sap_article_id, store_id")
        .in("sap_article_id", articleChunk);
      if (error) throw error;
      if (data) existingProducts.push(...data);
    }
    const existingProductsByArticle = new Map<string, { ean?: string | null; store_id?: string }>();
    for (const p of existingProducts) {
      if (p.sap_article_id) {
        existingProductsByArticle.set(p.sap_article_id, p);
      }
    }

    // Bounded-concurrency fetch: avoids flooding the Chrome Extension message
    // port (or the browser connection pool) with thousands of simultaneous
    // requests, which previously caused timeouts and mass failures.
    const CONCURRENCY = 6;
    const fetchResults = await runWithConcurrencySettled(
      prioritizedEligible,
      async (sapArticleId) => {
        const fetchPromise: Promise<any> = (async () => {
          try {
            const sapData = useProxy
              ? await (async () => {
                  const proxyResponse = await retryFetchViaProxy(
                    `https://s4r.sap.coop.se/sap/opu/odata/sap/RETAILSTORE_ORDER_PRODUCT_SRV/StoreProducts(StoreID='${encodeURIComponent(activeStore!.sap_site_id ?? activeStore!.id)}',ProductID='${encodeURIComponent(sapArticleId)}')?$format=json`,
                    "GET",
                    { Accept: "application/json" },
                  );
                  // Check for unauthorized (401) - stop and show popup
                  if (proxyResponse.unauthorized) {
                    toast.error(
                      "SAP-autentisering misslyckades (401). Logga in i SAP igen eller kontakta administratör.",
                    );
                    throw new Error("UNAUTHORIZED");
                  }
                  if (!proxyResponse.success) {
                    console.error(
                      `[SAP fetch] Proxy failure for article ${sapArticleId}:`,
                      proxyResponse.error,
                    );
                    return {
                      sapArticleId,
                      error: proxyResponse.error,
                      success: false,
                      type: "proxy_failure",
                    };
                  }
                  const json = proxyResponse.data ?? "";
                  if (!json) {
                    return { sapArticleId, error: "No JSON data", success: false, type: "no_json" };
                  }
                  let parsed;
                  try {
                    parsed = JSON.parse(json);
                  } catch (e) {
                    return {
                      sapArticleId,
                      error: "JSON parse error",
                      success: false,
                      type: "parse_error",
                    };
                  }
                  const result = parsed.d || null;
                  if (parsed.error) {
                    const sapMsg =
                      parsed.error?.message?.value ?? parsed.error?.code ?? "Okänt SAP-fel";
                    console.error(
                      `[SAP fetch] SAP error for article ${sapArticleId}:`,
                      parsed.error,
                    );
                    return {
                      sapArticleId,
                      error: `SAP-fel: ${sapMsg}`,
                      success: false,
                      type: "sap_error",
                    };
                  }
                  if (!result) {
                    console.error(
                      `[SAP fetch] No data from SAP for article ${sapArticleId}`,
                      parsed,
                    );
                    return {
                      sapArticleId,
                      error: "No data from SAP",
                      success: false,
                      type: "no_data",
                    };
                  }
                  return { sapArticleId, data: result, success: true, type: "proxy_success" };
                })()
              : await fetchSapProductData(activeStore!.sap_site_id ?? activeStore!.id, sapArticleId)
                  .then((data) =>
                    data
                      ? { sapArticleId, data, success: true, type: "direct_success" }
                      : {
                          sapArticleId,
                          error: "No data from SAP",
                          success: false,
                          type: "no_data",
                        },
                  )
                  .catch((error) => {
                    console.error(`[SAP fetch] Direct error for article ${sapArticleId}:`, error);
                    return {
                      sapArticleId,
                      error: error.message,
                      success: false,
                      type: "direct_error",
                    };
                  });

            return sapData;
          } catch (err) {
            console.error(`[SAP fetch] Unexpected error for article ${sapArticleId}:`, err);
            return {
              sapArticleId,
              error: err instanceof Error ? err.message : String(err),
              success: false,
              type: "unexpected_error",
            };
          }
        })();
        const resolved = await fetchPromise;
        // Update counters incrementally so the status interval shows live progress
        if (resolved?.success === true) {
          successCount += 1;
        } else {
          errorCount += 1;
          missingInSapCount += 1;
        }
        return resolved;
      },
      { concurrency: CONCURRENCY },
    );

    // Final status update so the popup shows the correct "done" state
    const finalFetched = successCount + errorCount;
    setSapFetchStatus((prev) =>
      prev
        ? {
            ...prev,
            fetched: finalFetched,
            withShelfLife: successCount,
            withoutShelfLife: missingInSapCount,
            remaining: Math.max(total - finalFetched, 0),
            errorCount,
            visible: true,
          }
        : null,
    );

    // Process results — collect rows first, then batch the DB writes.
    // Per-article upserts inside the loop were a major bottleneck for large
    // article counts; batching turns N round-trips into N/500.
    const UPSERT_BATCH_SIZE = 500;
    const shelfLifeUpserts: Record<string, unknown>[] = [];
    const eanUpdates: { sapArticleId: string; ean: string; updatedAt: string }[] = [];

    for (const result of fetchResults) {
      if (result.status === "rejected") {
        continue;
      }

      const { sapArticleId, data, success, type } = result.value;

      // Check for unauthorized error - stop all processing
      if (type === "unexpected_error" && result.value.error === "UNAUTHORIZED") {
        clearInterval(statusInterval);
        sapFetchIntervalRef.current = null;
        setIsLoading(false);
        setSapFetchStatus((previous) =>
          previous
            ? {
                ...previous,
                errorCount: Math.max(previous.errorCount, 1),
                errorMessage:
                  "SAP-autentisering misslyckades (401). Logga in i SAP igen eller kontakta administratör.",
                remaining: 0,
                isPreparing: false,
              }
            : previous,
        );
        return;
      }

      if (!success) {
        // Keep the existing SAP status and cooldown; this request did not succeed.
        continue;
      }

      if (!data) {
        // SAP returned HTTP 200 but no data (e.g. {"d":null}).
        // Treat as missing — do NOT skip the article. Mark it as
        // SAKNAS I SAP and set cooldown so it isn't retried every run.
        const updatedAt = new Date().toISOString();
        const existing = existingMap.get(sapArticleId);
        const isFirstTime =
          !existing ||
          existing.shelf_lifetime_days == null ||
          Number.isNaN(existing.shelf_lifetime_days) ||
          existing.shelf_lifetime_days <= 0;
        if (isFirstTime) firstTimeCount += 1;

        const cooldownDays = Math.floor(Math.random() * (90 - 60 + 1)) + 60;
        const nextSapCheck = new Date();
        nextSapCheck.setDate(nextSapCheck.getDate() + cooldownDays);

        shelfLifeUpserts.push({
          sap_article_id: sapArticleId,
          shelf_lifetime_days: 0,
          sap_data_missing: true,
          next_sap_check: nextSapCheck.toISOString(),
          updated_at: updatedAt,
        });
        continue;
      }

      const shelfLifeDays = parseInt(data.RemainingShelfLifeInDays, 10);
      const hasValidSapData = Number.isFinite(shelfLifeDays) && shelfLifeDays > 0;
      const updatedAt = new Date().toISOString();

      const existing = existingMap.get(sapArticleId);
      const isFirstTime =
        !existing ||
        existing.shelf_lifetime_days == null ||
        Number.isNaN(existing.shelf_lifetime_days) ||
        existing.shelf_lifetime_days <= 0;
      const hasChanged =
        existing && hasValidSapData && existing.shelf_lifetime_days !== shelfLifeDays;

      if (isFirstTime) firstTimeCount += 1;
      if (hasChanged) changedCount += 1;

      let cooldownDays: number;
      if (hasValidSapData) {
        cooldownDays = Math.floor(Math.random() * (60 - 14 + 1)) + 14;
      } else {
        cooldownDays = Math.floor(Math.random() * (90 - 60 + 1)) + 60;
      }

      // Vid proxy-/parse-fel: sätt kort cooldown så artikeln försöks igen snart
      // (type från fetchResult kontrolleras inte här eftersom success=true redan filtrerat fel)

      const nextSapCheck = new Date();
      nextSapCheck.setDate(nextSapCheck.getDate() + cooldownDays);

      shelfLifeUpserts.push({
        sap_article_id: sapArticleId,
        shelf_lifetime_days: hasValidSapData ? shelfLifeDays : 0,
        sap_data_missing: !hasValidSapData,
        next_sap_check: nextSapCheck.toISOString(),
        updated_at: updatedAt,
      });

      // Uppdatera existingMap så att eligible-listan minskar korrekt
      existingMap.set(sapArticleId, {
        shelf_lifetime_days: hasValidSapData ? shelfLifeDays : 0,
        next_sap_check: nextSapCheck.toISOString(),
        sap_data_missing: !hasValidSapData,
      });

      // Update EAN from SAP data (GlobalTradeItemNumber) — only if the article
      // does not already have an EAN in the database (avoids Supabase unique conflict).
      if (data.GlobalTradeItemNumber) {
        // Check whether this article already has an EAN in the products DB.
        // If it does, skip to avoid Supabase unique-constraint errors (products_ean_unique).
        const existingProduct = existingProductsByArticle.get(sapArticleId);
        if (!existingProduct || existingProduct.ean == null) {
          eanUpdates.push({
            sapArticleId,
            ean: data.GlobalTradeItemNumber,
            updatedAt,
          });
        }
      }
    }

    // Batched writes — much fewer round-trips than one-per-article.
    const writeErrorDetails: string[] = [];
    const savedShelfLifeRows: Record<string, unknown>[] = [];
    for (const batch of chunk(shelfLifeUpserts, UPSERT_BATCH_SIZE)) {
      const { error: upsertError } = await supabase
        .from("product_shelf_life")
        .upsert(batch, { onConflict: "sap_article_id" });
      if (upsertError) {
        console.error("Error upserting shelf life batch:", upsertError);
        writeErrorDetails.push(upsertError.message);
      } else {
        savedShelfLifeRows.push(...batch);
      }
    }
    await persistShelfLifeCacheUpdates(savedShelfLifeRows);

    // EAN updates — unique per store (products_store_ean_unique), so the
    // same EAN may exist in other stores. Only skip when this store's
    // article already has an EAN.
    if (eanUpdates.length > 0) {
      const filteredEanUpdates = eanUpdates.filter((update) => {
        const existing = existingProductsByArticle.get(update.sapArticleId);
        if (existing && existing.ean != null) {
          console.warn(
            `Article ${update.sapArticleId} already has EAN ${existing.ean}, skipping update for ${update.ean}`,
          );
          return false;
        }
        return true;
      });

      for (const { sapArticleId, ean, updatedAt } of filteredEanUpdates) {
        const { error: eanError } = await supabase
          .from("products")
          .update({ ean, updated_at: updatedAt })
          .eq("sap_article_id", sapArticleId)
          .eq("store_id", activeStore!.id);
        if (eanError) {
          console.error("Error updating EAN:", eanError);
          writeErrorDetails.push(eanError.message);
        }
      }
    }

    // Progress updates (less frequent now due to parallel processing)
    const processed = successCount + errorCount;
    if (processed > 0 && processed % 10 === 0) {
      toast.info(`Hämtad ${successCount}/${prioritizedEligible.length}...`);
    }

    clearInterval(statusInterval);
    sapFetchIntervalRef.current = null;
    // Popup never auto-closes — user dismisses manually via Dölj button
    if (errorCount > 0) {
      const firstFailedResult = fetchResults.find(
        (result) => result.status === "fulfilled" && result.value.success !== true,
      );
      const errorDetail =
        firstFailedResult?.status === "fulfilled" && firstFailedResult.value.error
          ? `: ${firstFailedResult.value.error}`
          : "";
      setSapFetchStatus((prev) =>
        prev
          ? {
              ...prev,
              visible: true,
              errorMessage: `${errorCount} artikel${errorCount === 1 ? "" : "lar"} misslyckades${errorDetail}`,
            }
          : null,
      );
    }
    if (writeErrorDetails.length > 0) {
      setSapFetchStatus((previous) =>
        previous
          ? {
              ...previous,
              errorCount: previous.errorCount + writeErrorDetails.length,
              errorMessage: [previous.errorMessage, ...writeErrorDetails.slice(0, 3)]
                .filter(Boolean)
                .join("; "),
            }
          : previous,
      );
    }

    // Uppdatera shelfLifeRecords direkt från existingMap utan att läsa om
    // alla 3 tabeller från Supabase (products, product_shelf_life,
    // store_product_deliveries). loadShelfLifeData() återskapade 4397+
    // record-objekt och var en stor flaskhals.
    if (successCount > 0 || missingInSapCount > 0) {
      setShelfLifeRecords((prev) =>
        prev.map((record) => {
          const updated = existingMap.get(record.sap_article_id);
          if (!updated) return record;
          return {
            ...record,
            shelf_lifetime_days: updated.shelf_lifetime_days,
            sap_data_missing: updated.sap_data_missing,
            next_sap_check: updated.next_sap_check,
          };
        }),
      );
    }

    if (successCount > 0) {
      const parts = [`Hämtade hållbarhetsdata för ${successCount} artiklar.`];
      if (firstTimeCount > 0) parts.push(`${firstTimeCount} nya.`);
      if (changedCount > 0) parts.push(`${changedCount} uppdaterade.`);
      if (missingInSapCount > 0) parts.push(`${missingInSapCount} saknades i SAP.`);
      toast.success(parts.join(" "));
    }
    if (errorCount > 0) {
      toast.error(`Kunde inte hämta ${errorCount} artiklar (får fel från SAP).`);
    }

    setIsLoading(false);
  };

  const loadCategoryMappings = async () => {
    let mappings: DeliveryCategoryMapping[] = [];
    let categoryRowsRaw: any[] = [];
    try {
      const [mappingsResult, categoryResult] = await Promise.all([
        supabase
          .from("delivery_category_flow_mappings")
          .select("id, category, flow")
          .order("category"),
        (async () => {
          try {
            const { data, error } = await supabase.rpc("get_store_distinct_categories", {
              p_store_id: activeStore!.id,
            });
            if (error && error.code === "57014") {
              console.warn("get_store_distinct_categories timed out — using empty categories");
              return { data: [], error: null };
            }
            return { data, error };
          } catch (e) {
            console.error("Error loading distinct categories:", e);
            return { data: [], error: e };
          }
        })(),
      ]);
      if (!mappingsResult.error) {
        mappings = mappingsResult.data ?? [];
      } else {
        console.error("Error loading mappings:", mappingsResult.error);
      }
      if (!categoryResult.error) {
        categoryRowsRaw = categoryResult.data ?? [];
      } else {
        console.error("Error loading distinct categories:", categoryResult.error);
      }
    } catch (error) {
      console.error("Error loading category mappings:", error);
      toast.error("Kunde inte ladda kategorier.");
    }
    setCategoryMappings(mappings);
    const seen = new Map<string, string>();
    const merged: string[] = [];
    for (const row of categoryRowsRaw) {
      const raw = String(row.category ?? "").trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, raw);
        merged.push(raw);
      }
    }
    merged.sort((a, b) => a.localeCompare(b, "sv"));
    setDeliveryCategories(merged);
    return { categoryMappings: mappings, deliveryCategories: merged };
  };

  const saveCategoryMapping = async (category: string, flow: DeliveryFlow) => {
    setMappingLoading(true);
    try {
      const { data, error } = await supabase
        .from("delivery_category_flow_mappings")
        .upsert(
          { category, flow, updated_at: new Date().toISOString() },
          { onConflict: "category" },
        )
        .select("id, category, flow")
        .single();
      if (error) throw error;
      setCategoryMappings((current) =>
        [
          ...current.filter((mapping) => mapping.category !== category),
          data as DeliveryCategoryMapping,
        ].sort((a, b) => a.category.localeCompare(b.category, "sv")),
      );
      toast.success(`Kategorin ${category} kopplades till ${flow}.`);
    } catch (error) {
      console.error("Error saving category mapping:", error);
      toast.error("Kunde inte spara flödesmappningen.");
    } finally {
      setMappingLoading(false);
    }
  };

  const createAdminTestFixture = async (includeReclamation: boolean) => {
    if (user!.role !== "admin") return null;
    setIsLoading(true);
    const sapArticleId = `TEST-${Date.now()}`;
    try {
      const { error: productError } = await supabase.from("products").insert({
        store_id: activeStore!.id,
        sap_article_id: sapArticleId,
        bnr: `TEST-${Date.now()}`,
        name: "TEST - Ersättningsartikel",
        brand: "StoreFlow test",
        category: "TEST",
        is_active: true,
      });
      if (productError) throw productError;

      const arrivalDate = new Date();
      const expiryDate = new Date(arrivalDate);
      expiryDate.setDate(expiryDate.getDate() + 30);
      const nextSapCheck = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
      const updatedAt = new Date().toISOString();
      const { error: deliveryError } = await supabase.from("store_product_deliveries").insert({
        store_id: activeStore!.id,
        sap_article_id: sapArticleId,
        arrival_date: arrivalDate.toISOString(),
        best_before_date: expiryDate.toISOString(),
        quantity: 1,
        status: "Levererad",
        delivery_number: `TEST-${Date.now()}`,
        product_name: "TEST - Ersättningsartikel",
        brand: "StoreFlow test",
        bnr: `TEST-${Date.now()}`,
        category: "TEST",
        total_price: "100.00",
      });
      if (deliveryError) throw deliveryError;

      const { error: shelfLifeError } = await supabase.from("product_shelf_life").upsert(
        {
          sap_article_id: sapArticleId,
          shelf_lifetime_days: 365,
          sap_data_missing: false,
          next_sap_check: nextSapCheck,
          updated_at: updatedAt,
        },
        { onConflict: "sap_article_id" },
      );
      if (shelfLifeError) throw shelfLifeError;
      mergeShelfLifeCacheUpdates([
        {
          sap_article_id: sapArticleId,
          shelf_lifetime_days: 365,
          sap_data_missing: false,
          next_sap_check: nextSapCheck,
          updated_at: updatedAt,
        },
      ]);

      if (includeReclamation) {
        const { error: reclamationError } = await supabase.from("reclamations").insert({
          store_id: activeStore!.id,
          sap_article_id: sapArticleId,
          status: "Granskas av butikssupporten",
          notes: "TESTDATA - kan tas bort från testsidan",
        });
        if (reclamationError) throw reclamationError;
      }

      setTestFixtureSapId(sapArticleId);
      await loadShelfLifeData();
      if (includeReclamation) {
        const data = await fetchAllRows(supabase, "reclamations", "*", {
          column: "store_id",
          value: activeStore!.id,
        });
        setReclamations(data as Reclamation[]);
      }
      toast.success("Testdata skapad. Den är märkt TESTDATA och kan rensas från testsidan.");
      return sapArticleId;
    } catch (error) {
      console.error("Error creating admin test fixture:", error);
      toast.error("Kunde inte skapa testdata.");
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const removeAdminTestFixture = async () => {
    if (user!.role !== "admin") return;
    setIsLoading(true);
    try {
      const { data: testProducts, error: productsError } = await supabase
        .from("products")
        .select("sap_article_id")
        .eq("store_id", activeStore!.id)
        .like("sap_article_id", "TEST-%");
      if (productsError) throw productsError;
      const testSapIds = (testProducts ?? []).map((p: any) => p.sap_article_id);
      if (testSapIds.length === 0) {
        toast.info("Ingen testdata hittades.");
        return;
      }
      const { error: reclamationsError } = await supabase
        .from("reclamations")
        .delete()
        .eq("store_id", activeStore!.id)
        .in("sap_article_id", testSapIds);
      if (reclamationsError) throw reclamationsError;
      const { error: deliveriesError } = await supabase
        .from("store_product_deliveries")
        .delete()
        .eq("store_id", activeStore!.id)
        .in("sap_article_id", testSapIds);
      if (deliveriesError) throw deliveriesError;
      const { error: shelfLifeError } = await supabase
        .from("product_shelf_life")
        .delete()
        .in("sap_article_id", testSapIds);
      if (shelfLifeError) throw shelfLifeError;
      shelfLifeCache.current.clear();
      const { error: productsDeleteError } = await supabase
        .from("products")
        .delete()
        .eq("store_id", activeStore!.id)
        .in("sap_article_id", testSapIds);
      if (productsDeleteError) throw productsDeleteError;
      setTestFixtureSapId(null);
      await loadShelfLifeData();
      setReclamations((current) =>
        current.filter((item) => !testSapIds.includes(item.sap_article_id)),
      );
      toast.success(`Rensade ${testSapIds.length} testartiklar.`);
    } catch (error) {
      console.error("Error removing admin test fixtures:", error);
      toast.error("Kunde inte rensa testdata.");
    } finally {
      setIsLoading(false);
    }
  };

  const testCompensationGeneration = async () => {
    const sapArticleId = await createAdminTestFixture(false);
    if (!sapArticleId) return;
    await generateCompensationZip();
    await removeAdminTestFixture();
  };

  const loadDeliveryStatistics = async (
    period: StatisticsPeriod = statisticsPeriod,
    refreshCache = false,
  ) => {
    setIsLoading(true);
    try {
      if (!user?.id || !activeStore?.id) throw new Error("Missing user or active store");

      const cacheIsFresh = (
        cached: ReplacementStatisticsTableCache | undefined,
        current: ReplacementStatisticsSignature,
      ) =>
        cached?.signature.count === current.count &&
        cached.signature.updatedAt === current.updatedAt &&
        cached.signature.id === current.id;
      let nextCache = statisticsDataCache?.userId === user.id ? statisticsDataCache.cache : null;
      if (
        !nextCache ||
        (refreshCache && Date.now() - statisticsCacheValidatedAt >= 5 * 60 * 1000)
      ) {
        const cachedData = nextCache ?? (await readReplacementStatisticsCache(user.id));
        const [deliverySignature, reclamationSignature, shelfLifeSignature] = await Promise.all([
          getReplacementStatisticsSignature("store_product_deliveries"),
          getReplacementStatisticsSignature("reclamations"),
          getReplacementStatisticsSignature("product_shelf_life"),
        ]);
        const [deliveriesSnapshot, reclamationsSnapshot, shelfLifeSnapshot] = await Promise.all([
          getReplacementStatisticsTable(
            "store_product_deliveries",
            "id, store_id, sap_article_id, product_name, brand, category, total_price, arrival_date, best_before_date, status",
            deliverySignature,
            cachedData?.deliveries,
            cacheIsFresh,
          ),
          getReplacementStatisticsTable(
            "reclamations",
            "id, store_id, sap_article_id, status, created_at",
            reclamationSignature,
            cachedData?.reclamations,
            cacheIsFresh,
          ),
          getReplacementStatisticsTable(
            "product_shelf_life",
            "id, sap_article_id, shelf_lifetime_days, default_compensation_price_ore",
            shelfLifeSignature,
            cachedData?.shelfLife,
            cacheIsFresh,
          ),
        ]);
        nextCache = {
          deliveries: deliveriesSnapshot,
          reclamations: reclamationsSnapshot,
          shelfLife: shelfLifeSnapshot,
        };
        setStatisticsDataCache({ userId: user.id, cache: nextCache });
        setStatisticsCacheValidatedAt(Date.now());
        void writeReplacementStatisticsCache(user.id, nextCache);
      }

      const allDeliveriesData = nextCache.deliveries.data;
      const allReclamationsData = nextCache.reclamations.data;
      const masterData = nextCache.shelfLife.data;
      const deliveriesData = allDeliveriesData.filter((row) => row.store_id === activeStore.id);
      const reclamationData = allReclamationsData.filter((row) => row.store_id === activeStore.id);
      if (!deliveriesData) throw new Error("No delivery data returned");
      setDeliveryStatistics(
        (deliveriesData ?? []).map((row: any) => ({
          sap_article_id: row.sap_article_id,
          product_name: row.product_name || "Okänd produkt",
          brand: row.brand || "",
          arrival_date: row.arrival_date,
          expiry_date: row.best_before_date,
          delivery_status: row.status || "",
          category: row.category || "Okänd",
          total_price: row.total_price || null,
        })),
      );
      const now = new Date();
      const { start: periodStart, end: periodEnd } = getStatisticsPeriodRange(
        period,
        now,
        statisticsCustomFrom,
        statisticsCustomTo,
      );
      const reclamationsForPeriod = (reclamationData ?? []).filter((row: any) => {
        const d = new Date(row.created_at);
        return d >= periodStart && d < periodEnd;
      });
      const deliveriesByArticle = new Map<string, any[]>();
      for (const delivery of deliveriesData ?? []) {
        const deliveries = deliveriesByArticle.get(delivery.sap_article_id) ?? [];
        deliveries.push(delivery);
        deliveriesByArticle.set(delivery.sap_article_id, deliveries);
      }
      const allDeliveriesByArticle = new Map<string, any[]>();
      for (const delivery of allDeliveriesData ?? []) {
        const deliveries = allDeliveriesByArticle.get(delivery.sap_article_id) ?? [];
        deliveries.push(delivery);
        allDeliveriesByArticle.set(delivery.sap_article_id, deliveries);
      }
      const getReclamationAmount = (reclamation: any) => {
        const deliveries = deliveriesByArticle.get(reclamation.sap_article_id) ?? [];
        const createdAt = new Date(reclamation.created_at).getTime();
        const matchingDelivery =
          deliveries.find((delivery) => new Date(delivery.arrival_date).getTime() <= createdAt) ??
          deliveries[0];
        return calculateReimbursement(matchingDelivery?.total_price) ?? 0;
      };
      const getAllStoresReclamationAmount = (reclamation: any) => {
        const deliveries = allDeliveriesByArticle.get(reclamation.sap_article_id) ?? [];
        const createdAt = new Date(reclamation.created_at).getTime();
        const storeFiltered = deliveries.filter((d: any) => d.store_id === reclamation.store_id);
        const matchingDelivery =
          storeFiltered.find(
            (delivery: any) => new Date(delivery.arrival_date).getTime() <= createdAt,
          ) ??
          storeFiltered[0] ??
          deliveries[0];
        return calculateReimbursement(matchingDelivery?.total_price) ?? 0;
      };
      const totalCount = reclamationsForPeriod.length;
      const sentCount = reclamationsForPeriod.filter(
        (row: any) => row.status === "Granskas av butikssupporten",
      ).length;
      const decidedCount = reclamationsForPeriod.filter((row: any) =>
        ["Löst", "Nekad"].includes(row.status),
      ).length;
      const approvedCount = reclamationsForPeriod.filter(
        (row: any) => row.status === "Löst",
      ).length;
      const returnedValue = reclamationsForPeriod
        .filter((row: any) => row.status === "Löst")
        .reduce((sum: number, row: any) => sum + getReclamationAmount(row), 0);
      const pendingValue = reclamationsForPeriod
        .filter((row: any) => !["Löst", "Nekad"].includes(row.status))
        .reduce((sum: number, row: any) => sum + getReclamationAmount(row), 0);
      const monthly = aggregateStatisticsByPeriod(
        reclamationsForPeriod,
        period,
        { start: periodStart, end: periodEnd },
        getReclamationAmount,
      );
      const recurringMap = new Map<
        string,
        { sap_article_id: string; name: string; count: number }
      >();
      for (const row of reclamationsForPeriod) {
        const current = recurringMap.get(row.sap_article_id) ?? {
          sap_article_id: row.sap_article_id,
          name: row.sap_article_id,
          count: 0,
        };
        current.count += 1;
        recurringMap.set(row.sap_article_id, current);
      }
      const deliveryMap = new Map(
        (deliveriesData ?? []).map((row: any) => [row.sap_article_id, row]),
      );
      const recurring = [...recurringMap.values()]
        .map((item) => ({
          ...item,
          name: deliveryMap.get(item.sap_article_id)?.product_name || item.name,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);
      const flowCounts: Record<string, number> = { Färsk: 0, Fryst: 0, Torrt: 0 };
      for (const reclamation of reclamationsForPeriod) {
        const flow = getMappedFlow(
          categoryMappings,
          deliveryMap.get(reclamation.sap_article_id)?.category,
        );
        flowCounts[flow] += 1;
      }
      const categoryCounts: Record<string, number> = {};
      for (const reclamation of reclamationsForPeriod) {
        if (reclamation.status === "Löst") {
          const category = deliveryMap.get(reclamation.sap_article_id)?.category || "Okänd";
          categoryCounts[category] = (categoryCounts[category] || 0) + 1;
        }
      }
      const masterMap = new Map((masterData ?? []).map((row: any) => [row.sap_article_id, row]));
      const recurringBadDatesMap = new Map<
        string,
        {
          sap_article_id: string;
          name: string;
          badDeliveryCount: number;
          totalDeliveryCount: number;
        }
      >();
      for (const delivery of deliveriesData ?? []) {
        const master = masterMap.get(delivery.sap_article_id);
        const assessment = calculateShelfLifeStatus(
          delivery.arrival_date,
          delivery.best_before_date,
          master?.shelf_lifetime_days ?? 0,
        );
        if (assessment?.status !== "Reklamation") continue;
        const current = recurringBadDatesMap.get(delivery.sap_article_id) ?? {
          sap_article_id: delivery.sap_article_id,
          name: delivery.product_name || "Okänd produkt",
          badDeliveryCount: 0,
          totalDeliveryCount: 0,
        };
        current.totalDeliveryCount += 1;
        current.badDeliveryCount += 1;
        recurringBadDatesMap.set(delivery.sap_article_id, current);
      }
      for (const [sapArticleId, deliveries] of deliveriesByArticle) {
        if (recurringBadDatesMap.has(sapArticleId)) continue;
        let badCount = 0;
        for (const delivery of deliveries) {
          const master = masterMap.get(delivery.sap_article_id);
          const assessment = calculateShelfLifeStatus(
            delivery.arrival_date,
            delivery.best_before_date,
            master?.shelf_lifetime_days ?? 0,
          );
          if (assessment?.status === "Reklamation") badCount += 1;
        }
        if (badCount > 0) {
          const current = recurringBadDatesMap.get(sapArticleId) ?? {
            sap_article_id: sapArticleId,
            name: deliveries[0]?.product_name || "Okänd produkt",
            badDeliveryCount: 0,
            totalDeliveryCount: 0,
          };
          current.totalDeliveryCount = deliveries.length;
          current.badDeliveryCount = badCount;
          recurringBadDatesMap.set(sapArticleId, current);
        }
      }
      const recurringBadDates = [...recurringBadDatesMap.values()]
        .filter((item) => item.badDeliveryCount >= 2)
        .sort((a, b) => b.badDeliveryCount - a.badDeliveryCount)
        .slice(0, 5);

      const allReclamations = (allReclamationsData ?? []).filter(
        (row: any) => row.store_id != null,
      );
      const allStoresReclamationsForPeriod = allReclamations.filter((row: any) => {
        const d = new Date(row.created_at);
        return d >= periodStart && d < periodEnd;
      });
      // Use stores with reclamations in the period for "Snitt per butik"
      // (avoids an inflated denominator from delivery-only stores)
      const storesWithReclamations = new Set(
        allStoresReclamationsForPeriod.map((r: any) => r.store_id).filter(Boolean),
      );
      const allStoresStoreCount = Math.max(storesWithReclamations.size, 1);
      const allStoresTotalCount = allStoresReclamationsForPeriod.length;
      const allStoresSentCount = allStoresReclamationsForPeriod.filter(
        (row: any) => row.status === "Granskas av butikssupporten",
      ).length;
      const allStoresDecidedCount = allStoresReclamationsForPeriod.filter((row: any) =>
        ["Löst", "Nekad"].includes(row.status),
      ).length;
      const allStoresApprovedCount = allStoresReclamationsForPeriod.filter(
        (row: any) => row.status === "Löst",
      ).length;
      const allStoresReturnedValue = allStoresReclamationsForPeriod
        .filter((row: any) => row.status === "Löst")
        .reduce((sum: number, row: any) => sum + getAllStoresReclamationAmount(row), 0);
      const allStoresPendingValue = allStoresReclamationsForPeriod
        .filter((row: any) => !["Löst", "Nekad"].includes(row.status))
        .reduce((sum: number, row: any) => sum + getAllStoresReclamationAmount(row), 0);
      const allStoresApprovalRate =
        allStoresDecidedCount === 0
          ? 0
          : Math.round((allStoresApprovedCount / allStoresDecidedCount) * 100);
      const allStoresAverageApprovedValue =
        allStoresApprovedCount > 0 ? allStoresReturnedValue / allStoresApprovedCount : null;
      const allStoresMonthly = aggregateStatisticsByPeriod(
        allStoresReclamationsForPeriod,
        period,
        { start: periodStart, end: periodEnd },
        getAllStoresReclamationAmount,
      );

      setReplacementStatistics({
        returnedValue,
        pendingValue,
        sentCount,
        approvalRate: decidedCount === 0 ? 0 : Math.round((approvedCount / decidedCount) * 100),
        decidedCount,
        approvedCount,
        totalCount,
        monthly,
        recurring,
        recurringBadDates,
        flowCounts,
        categoryCounts,
        openCount: reclamationsForPeriod.filter(
          (row: any) => !["Löst", "Nekad"].includes(row.status),
        ).length,
        averageApprovedValue: approvedCount > 0 ? returnedValue / approvedCount : null,
        allStoresReturnedValue,
        allStoresPendingValue,
        allStoresSentCount,
        allStoresApprovalRate,
        allStoresDecidedCount,
        allStoresApprovedCount,
        allStoresTotalCount,
        allStoresMonthly,
        allStoresStoreCount,
        allStoresAverageApprovedValue,
      });
      setStep("statistics");
    } catch (error) {
      console.error("Error loading delivery statistics:", error);
      setImportError("Kunde inte ladda leveranshistoriken.");
    } finally {
      setIsLoading(false);
    }
  };

  async function getReplacementStatisticsSignature(
    table: ReplacementStatisticsTableName,
  ): Promise<ReplacementStatisticsSignature> {
    const { data, error } = await supabaseClient
      .from(table)
      .select("id, updated_at")
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1);
    if (error) throw error;
    return {
      count: null,
      updatedAt: data?.[0]?.updated_at ?? null,
      id: data?.[0]?.id ?? null,
    };
  }

  async function getReplacementStatisticsTable(
    table: ReplacementStatisticsTableName,
    columns: string,
    signature: ReplacementStatisticsSignature,
    cached: ReplacementStatisticsTableCache | undefined,
    isFresh: (
      cached: ReplacementStatisticsTableCache | undefined,
      current: ReplacementStatisticsSignature,
    ) => boolean,
  ): Promise<ReplacementStatisticsTableCache> {
    if (cached && isFresh(cached, signature)) return cached;
    if (signature.count === null) {
      return fetchFullReplacementStatisticsTable(table, columns, signature);
    }

    if (
      !canIncrementallyMergeReplacementStatistics(cached, signature) ||
      !cached ||
      !cached.signature.updatedAt
    ) {
      return fetchFullReplacementStatisticsTable(table, columns, signature);
    }

    const changedRows = await fetchAllRows(
      supabaseClient,
      table,
      columns,
      undefined,
      undefined,
      "id",
      1000,
      cached.signature.updatedAt,
    );
    const mergedSnapshot = mergeReplacementStatisticsRows(cached, changedRows, signature);
    if (!mergedSnapshot) {
      return fetchFullReplacementStatisticsTable(table, columns, signature);
    }
    return mergedSnapshot;
  }

  async function fetchFullReplacementStatisticsTable(
    table: ReplacementStatisticsTableName,
    columns: string,
    signature: ReplacementStatisticsSignature,
  ): Promise<ReplacementStatisticsTableCache> {
    const data = await fetchAllRows(supabaseClient, table, columns);
    return {
      signature,
      data: data as Record<string, any>[],
    };
  }

  // Save weekly shelf-life updates directly to DB
  const saveWeeklyShelfLife = async (
    updates: Array<{ id: string; shelf_lifetime_days: number; expiry_date: string }>,
  ) => {
    setIsLoading(true);
    try {
      // Batch storlek: max 100 rader per batch för att undvika timeout/häng
      const BATCH_SIZE = 100;
      const batches = [];
      for (let i = 0; i < updates.length; i += BATCH_SIZE) {
        batches.push(updates.slice(i, i + BATCH_SIZE));
      }

      for (const batch of batches) {
        // Skapa produkter som saknas innan vi infogar leveransrader
        const articleIds = batch.map((u) => u.id);
        const { data: existingProducts, error: productError } = await supabase
          .from("products")
          .select("sap_article_id")
          .in("sap_article_id", articleIds)
          .eq("store_id", activeStore!.id);

        if (productError) throw productError;

        const existingSapIds = new Set((existingProducts ?? []).map((p: any) => p.sap_article_id));

        // Skapa produkter som saknas
        const newProducts = batch
          .filter((u) => !existingSapIds.has(u.id))
          .map((u) => ({
            store_id: activeStore!.id,
            sap_article_id: u.id,
            bnr: `TEMP-${u.id}`, // Temporärt BNR tills produkt uppdateras
            name: `Produkt ${u.id}`,
            category: "Drift",
            is_active: true,
          }));

        if (newProducts.length > 0) {
          const { error: newProductError } = await supabase
            .from("products")
            .upsert(newProducts, { onConflict: "store_id,sap_article_id" });
          if (newProductError) throw newProductError;
        }

        // Nu infoga leveransrader för denna batch (en insert + en upsert)
        const nextSapCheckDate = new Date();
        nextSapCheckDate.setDate(nextSapCheckDate.getDate() + 14);
        const nextSapCheck = nextSapCheckDate.toISOString();
        const nowIso = new Date().toISOString();
        const { error: deliveryError } = await supabase.from("store_product_deliveries").insert(
          batch.map((u) => ({
            sap_article_id: u.id,
            store_id: activeStore!.id,
            arrival_date: nowIso,
            best_before_date: u.expiry_date,
            quantity: 0,
            status: "Levererad",
            created_at: nowIso,
            updated_at: nowIso,
          })),
        );
        if (deliveryError) throw deliveryError;
        const { error: shelfLifeError } = await supabase.from("product_shelf_life").upsert(
          batch.map((u) => ({
            store_id: activeStore!.id,
            sap_article_id: u.id,
            shelf_lifetime_days: u.shelf_lifetime_days,
            sap_data_missing: false,
            next_sap_check: nextSapCheck,
            updated_at: nowIso,
          })),
          { onConflict: "sap_article_id" },
        );
        if (shelfLifeError) throw shelfLifeError;
        mergeShelfLifeCacheUpdates(
          batch.map((u) => ({
            sap_article_id: u.id,
            shelf_lifetime_days: u.shelf_lifetime_days,
            sap_data_missing: false,
            next_sap_check: nextSapCheck,
            updated_at: nowIso,
          })),
        );
      }
    } catch (error) {
      console.error("Error saving weekly shelf-life data:", error);
      toast.error("Kunde inte spara hållbarhetsdata.");
    } finally {
      setIsLoading(false);
    }
  };

  // Save shelf life data
  const saveShelfLife = async (record: { sap_article_id: string; shelf_lifetime_days: number }) => {
    setIsLoading(true);
    try {
      const nextSapCheck = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
      const updatedAt = new Date().toISOString();
      const { error: upsertErr } = await supabase.from("product_shelf_life").upsert(
        {
          store_id: activeStore!.id,
          sap_article_id: record.sap_article_id,
          shelf_lifetime_days: record.shelf_lifetime_days,
          sap_data_missing: false,
          next_sap_check: nextSapCheck,
          updated_at: updatedAt,
        },
        { onConflict: "sap_article_id" },
      );
      if (upsertErr) throw upsertErr;
      mergeShelfLifeCacheUpdates([
        {
          sap_article_id: record.sap_article_id,
          shelf_lifetime_days: record.shelf_lifetime_days,
          sap_data_missing: false,
          next_sap_check: nextSapCheck,
          updated_at: updatedAt,
        },
      ]);

      return true;
    } catch (error) {
      console.error("Error saving shelf life:", error);
      setImportError("Kunde inte spara hållbarhetsdata.");
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const saveInlineShelfLife = async (record: ShelfLifeRecord, value: string) => {
    const days = Number.parseInt(value, 10);
    if (!Number.isInteger(days) || days <= 0) {
      toast.error("Ange ett heltal större än 0.");
      return;
    }
    const ok = await saveShelfLife({
      sap_article_id: record.sap_article_id,
      shelf_lifetime_days: days,
    });
    if (ok) {
      setShelfLifeRecords((prev) =>
        prev.map((r) =>
          r.sap_article_id === record.sap_article_id
            ? {
                ...r,
                shelf_lifetime_days: days,
                sap_data_missing: false,
                updated_at: new Date().toISOString(),
              }
            : r,
        ),
      );
      toast.success("Hållbarhetsdata sparad.");
    }
    setEditingShelfLifeId((currentId) => (currentId === record.id ? null : currentId));
  };

  // Normaliserar datum till ISO-format för databasen
  const normalizeDate = (date: string | null | undefined): string | null => {
    if (!date) return null;
    const d = new Date(date);
    return isNaN(d.getTime()) ? null : d.toISOString();
  };

  // Send a single product to Butikssupport for reimbursement
  const sendToButikssupport = async (record: ShelfLifeRecord) => {
    if (!activeStore?.id) return;
    setIsLoading(true);
    try {
      // Beräkna ersättningsbelopp: använd total_price från leverans (delivery) som primär källa,
      // fallback till compensation_price_ore om den finns.
      const totalPrice = calculateReimbursement(record.total_price);
      const compensationPrice = record.compensation_price_ore
        ? record.compensation_price_ore / 100
        : null;
      const amount = totalPrice !== null ? totalPrice : compensationPrice;
      const { error } = await supabase.from("reclamations").insert({
        store_id: activeStore!.id,
        sap_article_id: record.sap_article_id,
        status: "Granskas av butikssupporten",
        notes: `Automatiskt genererad: ${new Date().toISOString()}`,
        arrival_date: normalizeDate(record.arrival_date),
        best_before_date: normalizeDate(record.expiry_date),
        delivery_number: (record.delivery_number as string) || null,
        amount: amount,
      });
      if (error) {
        // 23505 = DB-unikt index (butik + artikel + leverans) träffat — redan skickad.
        if ((error as { code?: string }).code === "23505") {
          toast.info("Reklamationen finns redan för denna leverans.");
        } else {
          throw error;
        }
      } else {
        setReclamationStatuses((prev) =>
          new Map(prev).set(record.sap_article_id, "Granskas av butikssupporten"),
        );
      }
      // Uppdatera reclamations-arrayen så att eligibleShelfLifeRecords återberäknas
      // och artikeln inte längre visas under "Generera ersättningsansökan".
      setReclamations((prev) => [
        ...prev,
        {
          id: `auto-${record.sap_article_id}-${Date.now()}`,
          store_id: activeStore!.id,
          sap_article_id: record.sap_article_id,
          status: "Granskas av butikssupporten",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          notes: `Automatiskt genererad: ${new Date().toISOString()}`,
          arrival_date: normalizeDate(record.arrival_date),
          best_before_date: normalizeDate(record.expiry_date),
          delivery_number: (record.delivery_number as string) || null,
          amount: amount,
        },
      ]);
      toast.success("Artikeln har markerats som skickat till butikssupport.");
    } catch (error) {
      console.error("Error sending to Butikssupport:", error);
      toast.error("Kunde inte skicka artikel till Butikssupport.");
    } finally {
      setIsLoading(false);
    }
  };

  // Generate compensation zip (.txt per leverans + temperaturzon)
  const generateCompensationZip = async () => {
    setIsLoading(true);
    try {
      // Läs leveranshistorik från store_product_deliveries (inte masterdata-tabellen)
      const shelfData = await fetchAllRows(
        supabaseClient,
        "store_product_deliveries",
        "sap_article_id, bnr, best_before_date, arrival_date, quantity, status, delivery_number, product_name, brand, category, total_price",
        { column: "store_id", value: activeStore!.id },
        { column: "arrival_date", ascending: false },
      );

      const deliveriesByArticle = new Map<string, any[]>();
      for (const delivery of shelfData ?? []) {
        const list = deliveriesByArticle.get(delivery.sap_article_id) ?? [];
        list.push(delivery);
        deliveriesByArticle.set(delivery.sap_article_id, list);
      }

      const latestByArticle = new Map<string, any>();
      for (const [, deliveries] of deliveriesByArticle) {
        const delivered = deliveries.filter((d) => d.status === "Levererad" && d.arrival_date);
        if (delivered.length > 0) {
          latestByArticle.set(delivered[0].sap_article_id, delivered[0]);
          continue;
        }
        const withArrival = deliveries.filter((d) => d.arrival_date);
        if (withArrival.length > 0) {
          latestByArticle.set(withArrival[0].sap_article_id, withArrival[0]);
        }
      }

      // Hämta reklamationsdata för att kontrollera vilka artiklar som redan är reklamerade
      // (paginera med range; behåll or()-filtret för butik/null)
      const reclamations: Array<{
        sap_article_id: string;
        status: string;
        arrival_date?: string | null;
        delivery_number?: string | null;
      }> = [];
      {
        const PAGE = 1000;
        let lastId: string | null = null;
        while (true) {
          let query = supabase
            .from("reclamations")
            .select("sap_article_id, status, arrival_date, delivery_number, store_id")
            .or(`store_id.eq.${activeStore!.id},store_id.is.null`)
            .order("id", { ascending: true });
          if (lastId !== null) query = query.gt("id", lastId);
          query = query.range(0, PAGE - 1);
          const { data, error } = await query;
          if (error) throw error;
          if (!data || data.length === 0) break;
          reclamations.push(...(data as any));
          if (data.length < PAGE) break;
          lastId = String((data[data.length - 1] as any).id);
        }
      }

      // Hämta masterdata för shelf_lifetime_days och temperature_zone
      const masterData = await fetchAllRows(
        supabase,
        "product_shelf_life",
        "id, sap_article_id, shelf_lifetime_days, temperature_zone, sap_data_missing",
      );
      const masterMap = new Map((masterData ?? []).map((m: any) => [m.sap_article_id, m]));
      const products = await fetchAllRows(
        supabaseClient,
        "products",
        "sap_article_id, name, brand, bnr",
        { column: "store_id", value: activeStore!.id },
      );
      const productMap = new Map(products.map((p: any) => [p.sap_article_id, p]));
      const flagged = Array.from(latestByArticle.values())
        .sort((a, b) => {
          const numA = a.delivery_number ?? "";
          const numB = b.delivery_number ?? "";
          if (numA !== numB) return numA.localeCompare(numB);
          const zoneA = getMappedFlow(categoryMappings, a.category).toLowerCase();
          const zoneB = getMappedFlow(categoryMappings, b.category).toLowerCase();
          return zoneA.localeCompare(zoneB);
        })
        .map((delivery) => ({
          delivery,
          assessment: calculateShelfLifeStatus(
            delivery.arrival_date,
            delivery.best_before_date,
            masterMap.get(delivery.sap_article_id)?.shelf_lifetime_days ?? 0,
          ),
        }))
        .filter((item) => {
          const delivery = item.delivery;
          // Exkludera artiklar utan bäst-före-datum (krav: endast artiklar med datum ska begäras ersättning)
          if (
            !delivery.best_before_date ||
            delivery.best_before_date === "" ||
            delivery.best_before_date === "null"
          )
            return false;
          const master = masterMap.get(delivery.sap_article_id) || {};
          return shouldIncludeInReplacement(
            {
              id: delivery.id ?? delivery.sap_article_id ?? "",
              sap_article_id: delivery.sap_article_id,
              shelf_lifetime_days: master.shelf_lifetime_days > 0 ? master.shelf_lifetime_days : 0,
              expiry_date: delivery.best_before_date ?? "",
              arrival_date: delivery.arrival_date ?? "",
              compensation_price_ore: master.default_compensation_price_ore ?? 2,
              product_name: delivery.product_name ?? "Okänd artikel",
              brand: delivery.brand ?? "",
              category: delivery.category ?? "Övrigt",
              created_at: delivery.created_at ?? new Date().toISOString(),
              updated_at: delivery.updated_at ?? new Date().toISOString(),
              product_url: null,
              delivery_status: delivery.status ?? "",
              delivery_number: delivery.delivery_number ?? null,
              total_price: delivery.total_price ?? null,
              sap_data_missing: master.sap_data_missing ?? false,
              next_sap_check: master.next_sap_check ?? null,
            },
            storeSpecificReclamations, // Använd den butiksfiltrerade versionen
          );
        })
        .map((item) => item.delivery);
      if (flagged.length === 0) {
        const totalArticles = latestByArticle.size;
        const reason =
          totalArticles === 0
            ? "Inga leveranser hittades i store_product_deliveries för denna butik."
            : `Inga av de ${totalArticles} senaste leveranserna understiger Coop:s hållbarhetskrav (50% / 9 månader).`;
        setImportSuccess(reason);
        return;
      }

      // Gruppera per leveransnummer + temperaturzon
      const groups: Record<string, Array<any>> = {};
      for (const r of flagged) {
        const master = masterMap.get(r.sap_article_id) || {};
        const leverans = r.delivery_number ? String(r.delivery_number) : "okand";
        const zon =
          (master as any)?.temperature_zone ||
          getMappedFlow(categoryMappings, r.category).toLowerCase();
        const shelfDays = (master as any)?.shelf_lifetime_days || 0;
        const assessment = calculateShelfLifeStatus(r.arrival_date, r.best_before_date, shelfDays);
        const product = productMap.get(r.sap_article_id) || {};
        const key = `${leverans}__${zon}`;
        if (!groups[key]) groups[key] = [];
        groups[key].push({
          ...r,
          shelf_lifetime_days: shelfDays,
          temperature_zone: zon,
          product_name: product.name || r.product_name || "Okänd produkt",
          brand: product.brand || r.brand || "",
          bnr: r.bnr || product.bnr || "",
          reason: `Kvarvarande ${assessment?.remainingDays ?? 0} dagar < minsta ${assessment?.requiredDays ?? 0} dagar enligt Coop:s regelverk`,
        });
      }

      const files = Object.entries(groups).map(([key, rows]) => {
        const [leverans, zon] = key.split("__");
        const content = [
          `LEVERANS: ${leverans}`,
          `TEMPERATURZON: ${zon}`,
          `SAP_ARTIKEL_ID|BNR|LEVERANSNUMMER|LEVERANSDATUM|KATEGORI|PRODUKT|VARUMARKE|HALLBARHET_DAGAR|UTGANGSDATUM|ANLEDNING`,
          ...rows.map((row: any) =>
            [
              row.sap_article_id,
              row.bnr,
              row.delivery_number || "",
              row.arrival_date?.split("T")[0] || row.arrival_date || "",
              row.category || "",
              row.product_name,
              row.brand,
              row.shelf_lifetime_days,
              row.best_before_date?.split("T")[0] || row.best_before_date,
              row.reason,
            ].join("|"),
          ),
        ].join("\n");
        return { name: `ersattning_${leverans}_${zon}.txt`, content };
      });

      await downloadAsZip(
        files,
        `ersattningsansokan_${new Date().toISOString().split("T")[0]}.zip`,
      );
      setImportSuccess(`Genererade ersättningsfil med ${files.length} produkter.`);
    } catch (error) {
      console.error("Error generating zip:", error);
      setImportError("Kunde inte generera ersättningsfil.");
    } finally {
      setIsLoading(false);
    }
  };

  const filteredShelfLifeRecords = useMemo(() => {
    const search = shelfLifeSearch.trim().toLocaleLowerCase("sv");

    const autoHiddenCategories = new Set([
      ...hiddenCategories.map((c) => c.toLowerCase()),
      ...globalHiddenCategories.map((c) => c.toLowerCase()),
    ]);

    const withStatus = shelfLifeRecords.map((record) => ({
      record,
      status: getShelfLifeStatus(record),
      remainingDays:
        record.arrival_date && record.expiry_date
          ? calculateShelfLifeStatus(
              record.arrival_date,
              record.expiry_date,
              record.shelf_lifetime_days,
            ).remainingDays
          : null,
    }));

    const filtered = withStatus
      .filter(({ record, status }) => {
        // Visa artiklar utan bäst-före-datum endast om statusen återspeglar saknad data
        if (!record.expiry_date) {
          if (!(
            status === "Datum saknas" ||
            status === "SAKNAS I SAP" ||
            status === "Hållbarhet saknas"
          )) {
            return false;
          }
        }
        // Tillämpa sökning på ALLA record, inklusive de med saknade datum
        if (!search) return true;
        return [
          record.sap_article_id,
          record.product_name,
          record.brand,
          String(record.shelf_lifetime_days ?? ""),
          record.expiry_date,
          record.arrival_date,
          status,
        ].some((value) =>
          String(value ?? "")
            .toLocaleLowerCase("sv")
            .includes(search),
        );
      })
      .filter(({ record, status }) => {
        const recordCategory = String(record.category ?? "").trim();
        const lowerCategory = recordCategory.toLowerCase();
        const recordStatus = getShelfLifeStatus(record);
        const isHiddenCategory = autoHiddenCategories.has(lowerCategory);

        // Dolda kategorier visas bara om användaren aktivt filtrerar på "SAKNAS I SAP"
        // och record har sap_data_missing === true
        if (isHiddenCategory) {
          const showMissingInSap = shelfLifeStatusFilter.includes("SAKNAS I SAP");
          if (!(record.sap_data_missing === true && showMissingInSap)) return false;
        }

        // Filter by status (multi-select) - applies to ALL records including hidden categories
        if (shelfLifeStatusFilter.length > 0 && !shelfLifeStatusFilter.includes(recordStatus))
          return false;

        // SAKNAS I SAP-artiklar ska bara visas när användaren aktivt väljer
        // "SAKNAS I SAP" i statusfiltret (eller söker aktivt efter en artikel)
        if (
          recordStatus === "SAKNAS I SAP" &&
          !shelfLifeStatusFilter.includes("SAKNAS I SAP") &&
          !search
        ) {
          return false;
        }

        // Visa artiklar utan minsta godkända hållbarhet vid leverans (dagar) oavsett kategori/filter
        if (
          !record.shelf_lifetime_days ||
          Number.isNaN(record.shelf_lifetime_days) ||
          record.shelf_lifetime_days <= 0
        ) {
          return true;
        }

        // Filter by brand (multi-select) - applies to ALL records
        if (brandFilter.length > 0 && !brandFilter.includes(record.brand)) return false;

        // Filter by category (multi-select) - applies to ALL records
        if (categoryFilter.length > 0 && !categoryFilter.includes(recordCategory)) return false;

        // Filter by delivery date
        if (deliveryDateFilter) {
          const arrival = record.arrival_date;
          if (!arrival) {
            if (deliveryDateFilter !== "alla") return false;
          } else {
            const arrivalDate = new Date(String(arrival));
            const now = new Date();
            const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const weekStart = new Date(todayStart);
            weekStart.setDate(weekStart.getDate() - todayStart.getDay());
            const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
            switch (deliveryDateFilter) {
              case "idag":
                if (!(
                  arrivalDate >= todayStart &&
                  arrivalDate < new Date(todayStart.getTime() + 86400000)
                ))
                  return false;
                break;
              case "denna_vecka":
                if (!(
                  arrivalDate >= weekStart &&
                  arrivalDate < new Date(weekStart.getTime() + 604800000)
                ))
                  return false;
                break;
              case "denna_månad":
                if (!(
                  arrivalDate >= monthStart &&
                  arrivalDate < new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1)
                ))
                  return false;
                break;
            }
          }
        }
        return true;
      })
      .filter(({ status }) => {
        if (!hideOkRecords) return true;
        return status !== "OK";
      });

    filtered.sort((a, b) => {
      const leftMissing =
        a.record.shelf_lifetime_days == null ||
        Number.isNaN(a.record.shelf_lifetime_days) ||
        a.record.shelf_lifetime_days <= 0
          ? 0
          : 1;
      const rightMissing =
        b.record.shelf_lifetime_days == null ||
        Number.isNaN(b.record.shelf_lifetime_days) ||
        b.record.shelf_lifetime_days <= 0
          ? 0
          : 1;
      if (leftMissing !== rightMissing) return leftMissing - rightMissing;
      for (const sort of shelfLifeSort) {
        const leftRaw =
          sort.key === "remaining_days" ? (a.remainingDays ?? "") : (a.record[sort.key] ?? "");
        const rightRaw =
          sort.key === "remaining_days" ? (b.remainingDays ?? "") : (b.record[sort.key] ?? "");

        let comparison: number;

        if (sort.key === "expiry_date" || sort.key === "arrival_date") {
          // Handle date fields that may be null/undefined (shelves with missing dates)
          const leftDate = leftRaw ? new Date(String(leftRaw)).getTime() : 0;
          const rightDate = rightRaw ? new Date(String(rightRaw)).getTime() : 0;
          // Empty/missing dates should sort to bottom, dates with values sort properly
          const hasLeft = !!leftRaw && !isNaN(leftDate) && leftDate > 0;
          const hasRight = !!rightRaw && !isNaN(rightDate) && rightDate > 0;
          if (hasLeft && !hasRight)
            comparison = 1; // Has date comes after missing
          else if (!hasLeft && hasRight) comparison = -1;
          else if (!hasLeft && !hasRight) comparison = 0;
          else comparison = leftDate - rightDate;
        } else if (sort.key === "shelf_lifetime_days" || sort.key === "remaining_days") {
          // Numeric sort: treat "Ej angiven" (null/0/NaN) as lowest so numbers come first
          const aNum = leftRaw;
          const bNum = rightRaw;
          const aIsEmpty = aNum === "" || Number.isNaN(Number(aNum));
          const bIsEmpty = bNum === "" || Number.isNaN(Number(bNum));

          if (aIsEmpty && !bIsEmpty) comparison = -1;
          else if (!aIsEmpty && bIsEmpty) comparison = 1;
          else comparison = Number(aNum) - Number(bNum);
        } else {
          comparison = String(leftRaw).localeCompare(String(rightRaw), "sv", {
            numeric: true,
            sensitivity: "base",
          });
        }

        if (comparison !== 0) {
          return sort.direction === "asc" ? comparison : -comparison;
        }
      }
      return 0;
    });

    return filtered.map((item) => item.record);
  }, [
    shelfLifeRecords,
    shelfLifeSearch,
    hiddenCategories,
    globalHiddenCategories,
    hideOkRecords,
    shelfLifeSort,
    shelfLifeStatusFilter,
    brandFilter,
    categoryFilter,
    deliveryDateFilter,
  ]);

  // Derive unique values for filter dropdowns from the full (unfiltered) dataset
  const uniqueBrands = useMemo(() => {
    const set = new Set<string>();
    for (const record of shelfLifeRecords) {
      const b = (record.brand ?? "").trim();
      if (b) set.add(b);
    }
    return [...set].sort((a, b) => a.localeCompare(b, "sv"));
  }, [shelfLifeRecords]);

  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    for (const record of shelfLifeRecords) {
      const c = (record.category ?? "").trim();
      if (c) set.add(c);
    }
    return [...set].sort((a, b) => a.localeCompare(b, "sv"));
  }, [shelfLifeRecords]);

  const uniqueStatuses = useMemo(() => {
    const set = new Set<string>();
    for (const record of shelfLifeRecords) {
      const s = getShelfLifeStatus(record);
      if (s) set.add(s);
    }
    return [...set].sort((a, b) => a.localeCompare(b, "sv"));
  }, [shelfLifeRecords]);

  const toggleShelfLifeSort = (key: ShelfLifeSortKey, shiftKey = false) => {
    setShelfLifeSort((current) => {
      const existingIndex = current.findIndex((s) => s.key === key);

      if (existingIndex >= 0) {
        // Column exists - toggle direction
        const newDirection = current[existingIndex].direction === "asc" ? "desc" : "asc";
        const updated = [...current];
        updated[existingIndex] = { ...updated[existingIndex], direction: newDirection };
        return updated;
      }

      // Column doesn't exist - add with asc direction
      if (!shiftKey) {
        // No shift key: only this column should be sorted
        return [{ key, direction: "asc" }];
      }
      // Shift key: add to existing sort array
      return [...current, { key, direction: "asc" }];
    });
  };

  const moveSortToFront = (key: ShelfLifeSortKey) => {
    setShelfLifeSort((current) => {
      const entry = current.find((s) => s.key === key);
      if (!entry) return current;
      const others = current.filter((s) => s.key !== key);
      return [{ ...entry }, ...others];
    });
  };

  const removeShelfLifeSort = (key: ShelfLifeSortKey) => {
    setShelfLifeSort((current) => current.filter((s) => s.key !== key));
  };

  const toggleReclamationSort = (key: ReclamationSortKey, shiftKey = false) => {
    setReclamationSort((current) => {
      const existingIndex = current.findIndex((s) => s.key === key);

      if (existingIndex >= 0) {
        // Column exists - toggle direction
        const newDirection = current[existingIndex].direction === "asc" ? "desc" : "asc";
        const updated = [...current];
        updated[existingIndex] = { ...updated[existingIndex], direction: newDirection };
        return updated;
      }

      // Column doesn't exist - add with asc direction
      if (!shiftKey) {
        // No shift key: only this column should be sorted
        return [{ key, direction: "asc" }];
      }
      // Shift key: add to existing sort array
      return [...current, { key, direction: "asc" }];
    });
  };

  const moveReclamationSortToFront = (key: ReclamationSortKey) => {
    setReclamationSort((current) => {
      const entry = current.find((s) => s.key === key);
      if (!entry) return current;
      const others = current.filter((s) => s.key !== key);
      return [{ ...entry }, ...others];
    });
  };

  const removeReclamationSort = (key: ReclamationSortKey) => {
    setReclamationSort((current) => current.filter((s) => s.key !== key));
  };

  const renderReclamationSortIcon = (key: ReclamationSortKey) => {
    const active = reclamationSort.find((s) => s.key === key);
    if (!active) return null;
    const priority = reclamationSort.indexOf(active) + 1;
    return (
      <span className="ml-1 inline-flex items-center text-[10px]">
        {active.direction === "asc" ? "▲" : "▼"}
        {reclamationSort.length > 1 && (
          <span className="ml-0.5 rounded bg-coop-gray-200 px-1 text-[9px]">{priority}</span>
        )}
      </span>
    );
  };

  const toggleHiddenCategory = async (category: string) => {
    setMappingLoading(true);
    try {
      const isLocal = hiddenCategories.some((c) => c.toLowerCase() === category.toLowerCase());
      const isGlobal = globalHiddenCategories.some(
        (c) => c.toLowerCase() === category.toLowerCase(),
      );

      // Determine which scope(s) the category belongs to
      const inLocalScope = hiddenCategories.some((c) => c.toLowerCase() === category.toLowerCase());
      const inGlobalScope = globalHiddenCategories.some(
        (c) => c.toLowerCase() === category.toLowerCase(),
      );

      if (inLocalScope && inGlobalScope) {
        // Category is in both scopes - remove from both
        const { error: localError } = await supabase.from("store_hidden_categories").upsert(
          {
            store_id: activeStore!.id,
            category,
            is_hidden: false,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "store_id,category" },
        );
        if (localError) throw localError;
        const { error: globalError } = await supabase
          .from("global_hidden_categories")
          .upsert(
            { category, is_hidden: false, updated_at: new Date().toISOString() },
            { onConflict: "category" },
          );
        if (globalError) throw globalError;
        setHiddenCategories((current) =>
          current.filter((c) => c.toLowerCase() !== category.toLowerCase()),
        );
        setGlobalHiddenCategories((current) =>
          current.filter((c) => c.toLowerCase() !== category.toLowerCase()),
        );
      } else if (inLocalScope) {
        // Remove from local scope only
        const { error } = await supabase.from("store_hidden_categories").upsert(
          {
            store_id: activeStore!.id,
            category,
            is_hidden: false,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "store_id,category" },
        );
        if (error) throw error;
        setHiddenCategories((current) =>
          current.filter((c) => c.toLowerCase() !== category.toLowerCase()),
        );
      } else if (inGlobalScope) {
        // Remove from global scope only
        const { error } = await supabase
          .from("global_hidden_categories")
          .upsert(
            { category, is_hidden: false, updated_at: new Date().toISOString() },
            { onConflict: "category" },
          );
        if (error) throw error;
        setGlobalHiddenCategories((current) =>
          current.filter((c) => c.toLowerCase() !== category.toLowerCase()),
        );
      } else {
        // Category not in any scope - add to local scope (store-specific)
        const { error } = await supabase.from("store_hidden_categories").upsert(
          {
            store_id: activeStore!.id,
            category,
            is_hidden: true,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "store_id,category" },
        );
        if (error) throw error;
        setHiddenCategories((current) => [...current, category]);
      }
    } catch (error) {
      console.error("Error toggling hidden category:", error);
      toast.error("Kunde inte uppdatera dold kategorival.");
    } finally {
      setMappingLoading(false);
    }
  };

  // Data for Hantera varor, Reklamation and Produktkatalog
  const hanteringsItems = useMemo<HanteringsItem[]>(() => {
    const items: HanteringsItem[] = [];
    const processedSapIds = new Set<string>();

    const deliveryMap = new Map<string, any>();
    for (const d of deliveryStatistics) {
      if (!deliveryMap.has(d.sap_article_id)) {
        deliveryMap.set(d.sap_article_id, d);
      }
    }
    const shelfMap = new Map<string, ShelfLifeRecord>();
    for (const s of shelfLifeRecords) {
      shelfMap.set(s.sap_article_id, s);
    }

    // 1. From existing reclamations
    for (const rec of reclamations) {
      const shelf = shelfMap.get(rec.sap_article_id);
      const del = deliveryMap.get(rec.sap_article_id);

      let normStatus: "Väntande" | "Skickad" | "Löst" | "Nekad";
      if (rec.status === "Löst") normStatus = "Löst";
      else if (rec.status === "Nekad") normStatus = "Nekad";
      else if (rec.status === "Granskas av butikssupporten") normStatus = "Skickad";
      else normStatus = "Väntande";

      const arrivalDate =
        rec.arrival_date || shelf?.arrival_date || del?.arrival_date || rec.created_at;
      const expiryDate = rec.best_before_date || shelf?.expiry_date || del?.expiry_date || "";
      const productName = shelf?.product_name || del?.product_name || rec.sap_article_id;
      const brandVal = shelf?.brand || del?.brand || "";
      const category = shelf?.category || del?.category || "Övrigt";
      const deliveryNumber =
        rec.delivery_number || shelf?.delivery_number || del?.delivery_number || null;
      const rawPrice =
        rec.amount !== null && rec.amount !== undefined
          ? rec.amount
          : (parseSek(del?.total_price) ??
            (shelf?.compensation_price_ore ? shelf.compensation_price_ore / 100 : null));
      const price =
        rec.amount !== null && rec.amount !== undefined
          ? (rawPrice ?? 0)
          : (calculateReimbursement(parseSek(del?.total_price)) ??
            calculateReimbursement(rawPrice) ??
            0);

      items.push({
        id: rec.id,
        reclamationId: rec.id,
        sap_article_id: rec.sap_article_id,
        product_name: productName,
        brand: brandVal,
        category,
        category_code: extractVarugrupp(category, rec.sap_article_id),
        delivery_date: arrivalDate ? localDateStr(new Date(arrivalDate)) : "—",
        best_before_date: expiryDate ? localDateStr(new Date(expiryDate)) : "—",
        quantity: del?.quantity ?? 0,
        price,
        status: normStatus,
        rawStatus: rec.status,
        notes: rec.notes,
        bnr: del?.bnr || "BNR-" + rec.sap_article_id.slice(-4),
        shelf_lifetime_days: shelf?.shelf_lifetime_days ?? 180,
        delivery_number: deliveryNumber,
      });
      processedSapIds.add(rec.sap_article_id);
    }

    // 2. Add flagged items from shelf life records that are eligible for compensation
    for (const shelf of shelfLifeRecords) {
      if (processedSapIds.has(shelf.sap_article_id)) continue;
      const assessment = calculateShelfLifeStatus(
        shelf.arrival_date,
        shelf.expiry_date,
        shelf.shelf_lifetime_days,
      );
      if (assessment?.status === "Reklamation") {
        const del = deliveryMap.get(shelf.sap_article_id);
        const rawPrice =
          del?.total_price ??
          (shelf?.compensation_price_ore ? shelf.compensation_price_ore / 100 : null);
        const price = calculateReimbursement(rawPrice) ?? 0;
        items.push({
          id: `gen-${shelf.id}`,
          reclamationId: undefined,
          sap_article_id: shelf.sap_article_id,
          product_name: shelf.product_name,
          brand: shelf.brand || del?.brand || "",
          category: shelf.category || del?.category || "Övrigt",
          category_code: extractVarugrupp(shelf.category, shelf.sap_article_id),
          delivery_date: shelf.arrival_date ? localDateStr(new Date(shelf.arrival_date)) : "—",
          best_before_date: shelf.expiry_date ? localDateStr(new Date(shelf.expiry_date)) : "—",
          quantity: del?.quantity ?? 0,
          price,
          status: "Väntande",
          rawStatus: "Granskas av butikssupporten",
          notes: "Automatiskt identifierad enligt datumregelverk",
          bnr: del?.bnr || "BNR-" + shelf.sap_article_id.slice(-4),
          shelf_lifetime_days: shelf.shelf_lifetime_days,
          delivery_number: shelf.delivery_number || del?.delivery_number || null,
        });
        processedSapIds.add(shelf.sap_article_id);
      }
    }

    return items;
  }, [reclamations, shelfLifeRecords, deliveryStatistics]);

  // Counts for status cards in Hantera varor
  const waitingCount = useMemo(
    () => hanteringsItems.filter((i) => i.status === "Väntande").length,
    [hanteringsItems],
  );
  const sentCount = useMemo(
    () => hanteringsItems.filter((i) => i.status === "Skickad").length,
    [hanteringsItems],
  );
  const resolvedCount = useMemo(
    () => hanteringsItems.filter((i) => i.status === "Löst").length,
    [hanteringsItems],
  );
  const rejectedCount = useMemo(
    () => hanteringsItems.filter((i) => i.status === "Nekad").length,
    [hanteringsItems],
  );
  const totalActiveCases = useMemo(() => waitingCount + sentCount, [waitingCount, sentCount]);

  // Unique delivery dates for dropdowns
  const uniqueHanteringsDeliveryDates = useMemo(() => {
    const set = new Set<string>();
    for (const item of hanteringsItems) {
      if (item.delivery_date && item.delivery_date !== "—") set.add(item.delivery_date);
    }
    for (const d of deliveryStatistics) {
      if (d.arrival_date) set.add(localDateStr(new Date(d.arrival_date)));
    }
    return Array.from(set).sort().reverse();
  }, [hanteringsItems, deliveryStatistics]);

  // Unique categories for dropdowns
  const uniqueCategoryNames = useMemo(() => {
    const set = new Set<string>();
    for (const item of hanteringsItems) {
      if (item.category) set.add(item.category);
    }
    for (const s of shelfLifeRecords) {
      if (s.category) set.add(s.category);
    }
    return Array.from(set).sort();
  }, [hanteringsItems, shelfLifeRecords]);

  // Visible items in Hantera varor table
  const visibleHanteringsItems = useMemo(() => {
    return hanteringsItems.filter((item) => {
      if (manageGoodsStatusFilter !== "ALL" && item.status !== manageGoodsStatusFilter)
        return false;
      if (manageGoodsDeliveryFilter !== "ALL" && item.delivery_date !== manageGoodsDeliveryFilter)
        return false;
      return true;
    });
  }, [hanteringsItems, manageGoodsStatusFilter, manageGoodsDeliveryFilter]);

  // Active price sum for metadata row
  const activeSumPrice = useMemo(() => {
    if (selectedManageGoodsIds.size > 0) {
      return visibleHanteringsItems
        .filter((i) => selectedManageGoodsIds.has(i.id))
        .reduce((sum, i) => sum + i.price, 0);
    }
    return visibleHanteringsItems.reduce((sum, i) => sum + i.price, 0);
  }, [visibleHanteringsItems, selectedManageGoodsIds]);

  // Bulk selection toggles
  const allVisibleSelected = useMemo(
    () =>
      visibleHanteringsItems.length > 0 &&
      visibleHanteringsItems.every((i) => selectedManageGoodsIds.has(i.id)),
    [visibleHanteringsItems, selectedManageGoodsIds],
  );

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedManageGoodsIds((prev) => {
        const next = new Set(prev);
        for (const item of visibleHanteringsItems) next.delete(item.id);
        return next;
      });
    } else {
      setSelectedManageGoodsIds((prev) => {
        const next = new Set(prev);
        for (const item of visibleHanteringsItems) next.add(item.id);
        return next;
      });
    }
  };

  const toggleSelectOne = (id: string, checked: boolean) => {
    setSelectedManageGoodsIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  // Status update handler for Hantera varor
  const updateItemStatus = async (
    item: HanteringsItem,
    newStatus: "Väntande" | "Skickad" | "Löst" | "Nekad",
    showSuccessToast = true,
  ): Promise<boolean> => {
    if (!activeStore?.id) return false;
    try {
      const dbStatus: ReclamationStatus =
        newStatus === "Skickad" || newStatus === "Väntande"
          ? "Granskas av butikssupporten"
          : newStatus;

      if (item.reclamationId) {
        const { error } = await supabase
          .from("reclamations")
          .update({ status: dbStatus, updated_at: new Date().toISOString() })
          .eq("id", item.reclamationId);
        if (error) throw error;
      } else {
        const { data, error: insertError } = await supabase
          .from("reclamations")
          .insert({
            store_id: activeStore!.id,
            sap_article_id: item.sap_article_id,
            status: dbStatus,
            notes: `Hanterad via Hantera varor: ${new Date().toISOString()}`,
            arrival_date: item.delivery_date ? localDateStr(new Date(item.delivery_date)) : null,
            best_before_date: item.best_before_date
              ? localDateStr(new Date(item.best_before_date))
              : null,
            delivery_number: item.delivery_number || null,
            amount: item.price || null,
          })
          .select()
          .single();
        if (insertError) {
          if ((insertError as { code?: string }).code === "23505") {
            toast.info("Reklamationen finns redan för denna leverans.");
            return false;
          }
          throw insertError;
        }
        if (data) item.reclamationId = data.id;
      }

      setReclamations((prev) => {
        const exists = prev.some((r) => r.sap_article_id === item.sap_article_id);
        if (exists) {
          return prev.map((r) =>
            r.sap_article_id === item.sap_article_id
              ? { ...r, status: dbStatus, updated_at: new Date().toISOString() }
              : r,
          );
        }
        return [
          ...prev,
          {
            id: item.reclamationId || `rec-${Date.now()}`,
            store_id: activeStore?.id ?? "",
            sap_article_id: item.sap_article_id,
            status: dbStatus,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ];
      });
      setReclamationStatuses((prev) => new Map(prev).set(item.sap_article_id, dbStatus));
      if (showSuccessToast) {
        toast.success(`Artikel ${item.sap_article_id} markerad som ${newStatus}.`);
      }
      return true;
    } catch (err) {
      console.error(err);
      toast.error("Kunde inte uppdatera status.");
      return false;
    }
  };

  // Export to Excel with automatic Skickad marking
  const exportHanteraVarorToExcel = async (itemsToExport: HanteringsItem[]) => {
    if (itemsToExport.length === 0) {
      toast.error("Inga artiklar att exportera.");
      return;
    }

    const excelRows = itemsToExport.map((item) => ({
      Leveransdatum: item.delivery_date,
      "SAP-ID": item.sap_article_id,
      Produktnamn: item.product_name,
      Varumärke: item.brand,
      Varugrupp: `${item.category} (${item.category_code})`,
      Antal: item.quantity,
      "Bäst-före": item.best_before_date,
      "Belopp (SEK)": item.price,
      Status: "Skickad",
      BNR: item.bnr,
    }));

    const worksheet = XLSX.utils.json_to_sheet(excelRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Reklamationer");
    XLSX.writeFile(workbook, `reklamationer_${new Date().toISOString().split("T")[0]}.xlsx`);

    // Auto mark exported rows as Skickade
    const statusUpdates = await Promise.all(
      itemsToExport.map((item) => updateItemStatus(item, "Skickad", false)),
    );
    const failedUpdates = statusUpdates.filter((success) => !success).length;
    if (failedUpdates > 0) {
      toast.error(
        `Excel-filen exporterades, men ${failedUpdates} av ${itemsToExport.length} statusuppdateringar misslyckades.`,
      );
    } else {
      toast.success(
        `${itemsToExport.length} rader har exporterats till Excel och markerats som Skickade.`,
      );
    }
  };

  // Delete reclamation item from list
  const deleteReclamationItem = async (item: HanteringsItem) => {
    if (!activeStore?.id) return;
    try {
      if (item.reclamationId) {
        const { error } = await supabase.from("reclamations").delete().eq("id", item.reclamationId);
        if (error) throw error;
      }
      setReclamations((prev) => prev.filter((r) => r.sap_article_id !== item.sap_article_id));
      setReclamationStatuses((prev) => {
        const next = new Map(prev);
        next.delete(item.sap_article_id);
        return next;
      });
      toast.success(`Artikeln ${item.sap_article_id} togs bort.`);
    } catch (err) {
      console.error(err);
      toast.error("Kunde inte ta bort artikeln.");
    }
  };

  // Look up product by SAP article ID (materialnummer) or BNR
  const lookupProductForReclamation = async (
    identifier: string,
    type: "sap" | "bnr",
  ): Promise<{
    sap_article_id: string;
    name: string;
    brand: string;
    bnr: string | null;
    ean: string | null;
  } | null> => {
    if (!activeStore?.id) return null;

    try {
      let query = supabase
        .from("products")
        .select("sap_article_id, name, brand, bnr, ean")
        .eq("store_id", activeStore!.id)
        .eq("is_active", true);

      if (type === "sap") {
        query = query.eq("sap_article_id", identifier.trim());
      } else {
        query = query.eq("bnr", identifier.trim());
      }

      const { data, error } = await query.maybeSingle();
      if (error) throw error;
      if (!data) return null;

      return {
        sap_article_id: data.sap_article_id,
        name: data.name,
        brand: data.brand || "",
        bnr: data.bnr,
        ean: data.ean,
      };
    } catch (error) {
      console.error("Error looking up product:", error);
      return null;
    }
  };

  // Add a new reclamation manually
  const addManualReclamation = async () => {
    if (!activeStore?.id) return;
    if (!addReclamationInput.trim()) {
      setAddReclamationError("Ange materialnummer eller BNR");
      return;
    }

    setAddReclamationLoading(true);
    setAddReclamationError(null);

    try {
      const product = await lookupProductForReclamation(addReclamationInput, addReclamationType);

      if (!product) {
        setAddReclamationError(
          `Ingen produkt hittades med ${addReclamationType === "sap" ? "materialnummer" : "BNR"}: ${addReclamationInput}`,
        );
        return;
      }

      // Check if reclamation already exists for this delivery (same delivery number)
      const deliveryNumberFilter = addReclamationDeliveryNumber.trim()
        ? supabase
            .from("reclamations")
            .select("id")
            .eq("store_id", activeStore!.id)
            .eq("sap_article_id", product.sap_article_id)
            .eq("delivery_number", addReclamationDeliveryNumber.trim())
            .maybeSingle()
        : { data: null };

      const { data: existing } = await deliveryNumberFilter;

      if (existing) {
        setAddReclamationError(
          `Reklamation för denna leverans (${addReclamationDeliveryNumber}) finns redan.`,
        );
        return;
      }

      // Matcha leverans mot rätt leveransdatum OCH/ORDER leveransnummer (om angetts)
      // för att få rätt total_price från just den leveransen av artikeln
      let matchedDelivery: any = null;
      const deliveryNumber = addReclamationDeliveryNumber.trim();
      const deliveryDate = addReclamationDeliveryDate.trim();

      if (deliveryNumber) {
        const { data: deliveriesByNumber } = await supabase
          .from("store_product_deliveries")
          .select("id, total_price, arrival_date, delivery_number, product_name, brand, category")
          .eq("store_id", activeStore!.id)
          .eq("sap_article_id", product.sap_article_id)
          .eq("delivery_number", deliveryNumber)
          .maybeSingle();
        matchedDelivery = deliveriesByNumber ?? null;
      }

      if (!matchedDelivery && deliveryDate) {
        const { data: deliveries } = await supabase
          .from("store_product_deliveries")
          .select("id, total_price, arrival_date, delivery_number, product_name, brand, category")
          .eq("store_id", activeStore!.id)
          .eq("sap_article_id", product.sap_article_id)
          .eq("arrival_date", deliveryDate)
          .maybeSingle();
        matchedDelivery = deliveries ?? null;
      }

      // Create the reclamation
      const amountValue = addReclamationAmount.trim()
        ? parseSek(addReclamationAmount)
        : parseSek(matchedDelivery?.total_price);
      const { error } = await supabase.from("reclamations").insert({
        store_id: activeStore!.id,
        sap_article_id: product.sap_article_id,
        status: "Granskas av butikssupporten",
        notes: `Manuellt tillagd via ${addReclamationType === "sap" ? "materialnummer" : "BNR"}: ${addReclamationInput}`,
        delivery_number:
          addReclamationDeliveryNumber.trim() || matchedDelivery?.delivery_number || null,
        arrival_date: normalizeDate(addReclamationDeliveryDate),
        best_before_date: normalizeDate(addReclamationExpiryDate),
        amount: amountValue,
      });

      if (error) {
        if ((error as { code?: string }).code === "23505") {
          setAddReclamationError("Reklamationen finns redan för denna artikel och leverans.");
          return;
        }
        throw error;
      }

      // Refresh reclamations list
      const data = await fetchAllRows(supabase, "reclamations", "*", {
        column: "store_id",
        value: activeStore!.id,
      });
      setReclamations(data as Reclamation[]);

      // Reset form and close dialog
      setAddReclamationInput("");
      setAddReclamationFoundProduct(null);
      setAddReclamationDeliveryDate("");
      setAddReclamationExpiryDate("");
      setAddReclamationDeliveryNumber("");
      setAddReclamationAmount("");
      setAddReclamationOpen(false);
      toast.success(`Reklamation skapad för ${product.sap_article_id} (${product.name})`);
    } catch (error) {
      console.error("Error adding reclamation:", error);
      setAddReclamationError("Kunde inte skapa reklamation. Försök igen.");
    } finally {
      setAddReclamationLoading(false);
    }
  };

  // Handle input change in add reclamation dialog - auto-lookup product
  const handleAddReclamationInputChange = async (value: string) => {
    setAddReclamationInput(value);
    setAddReclamationError(null);

    if (value.trim().length >= 3) {
      const product = await lookupProductForReclamation(value, addReclamationType);
      setAddReclamationFoundProduct(product);
    } else {
      setAddReclamationFoundProduct(null);
    }
  };

  // Filtered list for Reklamationsvyn (View 2)
  const filteredReclamationList = useMemo(() => {
    return hanteringsItems.filter((item) => {
      if (reclamationSearch) {
        const q = reclamationSearch.toLowerCase();
        const match =
          item.sap_article_id.toLowerCase().includes(q) ||
          item.product_name.toLowerCase().includes(q) ||
          item.brand.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (reclamationDeliveryFilter !== "ALL" && item.delivery_date !== reclamationDeliveryFilter) {
        return false;
      }
      if (reclamationCategoryFilter !== "ALL" && item.category !== reclamationCategoryFilter) {
        return false;
      }
      return true;
    });
  }, [hanteringsItems, reclamationSearch, reclamationDeliveryFilter, reclamationCategoryFilter]);

  // Sorted list for Reklamationsstatus-tabellen (standard: senast uppdaterad högst upp)
  const sortedReclamations = useMemo(() => {
    const list = [...reclamations];
    const dMap = new Map<string, any>();
    for (const d of deliveryStatistics) {
      if (!dMap.has(d.sap_article_id)) dMap.set(d.sap_article_id, d);
    }
    const shelfMap = new Map<string, ShelfLifeRecord>();
    for (const s of shelfLifeRecords) {
      if (!shelfMap.has(s.sap_article_id)) shelfMap.set(s.sap_article_id, s);
    }
    list.sort((a, b) => {
      for (const sort of reclamationSort) {
        let left: any;
        let right: any;
        switch (sort.key) {
          case "sap_article_id":
            left = a.sap_article_id;
            right = b.sap_article_id;
            break;
          case "product_name":
            left =
              dMap.get(a.sap_article_id)?.product_name ||
              shelfMap.get(a.sap_article_id)?.product_name ||
              a.sap_article_id;
            right =
              dMap.get(b.sap_article_id)?.product_name ||
              shelfMap.get(b.sap_article_id)?.product_name ||
              b.sap_article_id;
            break;
          case "brand":
            left = dMap.get(a.sap_article_id)?.brand || shelfMap.get(a.sap_article_id)?.brand || "";
            right =
              dMap.get(b.sap_article_id)?.brand || shelfMap.get(b.sap_article_id)?.brand || "";
            break;
          case "amount": {
            const leftPrice = a.amount
              ? a.amount
              : parseSek(dMap.get(a.sap_article_id)?.total_price);
            const rightPrice = b.amount
              ? b.amount
              : parseSek(dMap.get(b.sap_article_id)?.total_price);
            const lv = leftPrice !== null && leftPrice !== undefined ? leftPrice : 0;
            const rv = rightPrice !== null && rightPrice !== undefined ? rightPrice : 0;
            left = lv;
            right = rv;
            break;
          }
          case "best_before_date":
            left =
              a.best_before_date ||
              dMap.get(a.sap_article_id)?.expiry_date ||
              shelfMap.get(a.sap_article_id)?.expiry_date ||
              "";
            right =
              b.best_before_date ||
              dMap.get(b.sap_article_id)?.expiry_date ||
              shelfMap.get(b.sap_article_id)?.expiry_date ||
              "";
            break;
          case "arrival_date":
            left =
              a.arrival_date ||
              dMap.get(a.sap_article_id)?.arrival_date ||
              shelfMap.get(a.sap_article_id)?.arrival_date ||
              "";
            right =
              b.arrival_date ||
              dMap.get(b.sap_article_id)?.arrival_date ||
              shelfMap.get(b.sap_article_id)?.arrival_date ||
              "";
            break;
          case "delivery_number":
            left =
              a.delivery_number ||
              dMap.get(a.sap_article_id)?.delivery_number ||
              shelfMap.get(a.sap_article_id)?.delivery_number ||
              "";
            right =
              b.delivery_number ||
              dMap.get(b.sap_article_id)?.delivery_number ||
              shelfMap.get(b.sap_article_id)?.delivery_number ||
              "";
            break;
          case "status":
            left = a.status;
            right = b.status;
            break;
          case "updated_at":
            left = a.updated_at;
            right = b.updated_at;
            break;
        }
        let comparison: number;
        if (sort.key === "amount") {
          comparison = (left as number) - (right as number);
        } else if (
          sort.key === "best_before_date" ||
          sort.key === "arrival_date" ||
          sort.key === "updated_at"
        ) {
          const leftDate = left ? new Date(String(left)).getTime() : 0;
          const rightDate = right ? new Date(String(right)).getTime() : 0;
          const hasLeft = !!left && !isNaN(leftDate) && leftDate > 0;
          const hasRight = !!right && !isNaN(rightDate) && rightDate > 0;
          if (hasLeft && !hasRight) comparison = 1;
          else if (!hasLeft && hasRight) comparison = -1;
          else if (!hasLeft && !hasRight) comparison = 0;
          else comparison = leftDate - rightDate;
        } else if (sort.key === "status") {
          const statusOrder: Record<string, number> = {
            "Granskas av butikssupporten": 0,
            Löst: 1,
            Nekad: 2,
          };
          comparison = (statusOrder[left as string] ?? 99) - (statusOrder[right as string] ?? 99);
        } else {
          comparison = String(left).localeCompare(String(right), "sv", {
            numeric: true,
            sensitivity: "base",
          });
        }
        if (comparison !== 0) return sort.direction === "asc" ? comparison : -comparison;
      }
      return 0;
    });
    return list;
  }, [reclamations, reclamationSort, deliveryStatistics, shelfLifeRecords]);

  if (authLoading && !hasCheckedAuth) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-coop-gray-900 mb-2">Inloggning krävs</h2>
          <p className="text-coop-gray-900">
            Du måste vara inloggad för att komma åt ersättnings-kontrollen.
          </p>
        </div>
      </div>
    );
  }

  if (!activeStore) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-coop-gray-900 mb-2">Ingen aktiv butik</h2>
          <p className="text-coop-gray-900">Välj en butik för att fortsätta.</p>
        </div>
      </div>
    );
  }

  // Laddningsmeny som visas när produkterna hämtas från databasen vid sidöppning
  if (isInitialLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-coop-blue-500 mb-3" />
          <h2 className="text-lg font-semibold text-coop-gray-900 mb-2">Laddar produkter…</h2>
          <p className="text-coop-gray-900">
            Hämtar produktdata från databasen, vänta ett ögonblick.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 max-w-7xl">
      <PageHeader
        title="Ersättningskontroll"
        description="Sida för hantering av korta-datum vid leverans"
      />

      {/* Step navigation */}
      <div className="flex gap-2 mb-6 flex-wrap items-center">
        <Button
          variant={step === "dashboard" ? "default" : "outline"}
          onClick={() => setStep("dashboard")}
          className="flex items-center gap-2 font-medium"
        >
          <LayoutDashboard size={16} />
          Dashboard
        </Button>
        <Button
          variant={step === "import" ? "default" : "outline"}
          onClick={() => setStep("import")}
          className="flex items-center gap-1.5 text-xs text-gray-600"
          size="sm"
        >
          <Upload size={14} />
          Importera följesedel
        </Button>
        <Button
          variant={step === "shelf-life" ? "default" : "outline"}
          onClick={() => setStep("shelf-life")}
          className="flex items-center gap-2 font-medium"
        >
          <FileSpreadsheet size={16} />
          Hantera hållbarhetsdata
        </Button>
        <Button
          variant={step === "generate" ? "default" : "outline"}
          onClick={() => setStep("generate")}
          className="flex items-center gap-2 font-medium"
        >
          <Download size={16} />
          Generera ersättning
        </Button>
        <Button
          variant={step === "reclamations" ? "default" : "outline"}
          onClick={() => setStep("reclamations")}
          className="flex items-center gap-2 font-medium"
        >
          <AlertTriangle size={16} />
          Reklamationsstatus
        </Button>
        <Button
          variant={step === "statistics" ? "default" : "outline"}
          onClick={() => {
            setStep("statistics");
            void loadDeliveryStatistics(statisticsPeriod, true);
          }}
          className="flex items-center gap-2 font-medium"
        >
          <BarChart3 size={16} />
          Statistik
        </Button>
        <Button
          variant={step === "category-mapping" ? "default" : "outline"}
          onClick={() => {
            void loadCategoryMappings();
            setStep("category-mapping");
          }}
          className="flex items-center gap-2"
        >
          <Settings size={16} />
          Koppla flöden
        </Button>
        <Button
          variant="outline"
          onClick={() => void loadPageData(true)}
          disabled={isLoading}
          className="ml-auto flex items-center gap-2"
        >
          <RotateCcw size={16} />
          Uppdatera data
        </Button>
      </div>

      {/* Alerts */}
      {importError && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle className="h-4 w-4" />
          <div className="flex items-start justify-between gap-3">
            <AlertDescription className="flex-1">{importError}</AlertDescription>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="-mr-2 -mt-2 shrink-0"
              onClick={() => setImportError(null)}
              aria-label="Stäng meddelande"
              title="Stäng meddelande"
            >
              <X size={16} />
            </Button>
          </div>
        </Alert>
      )}
      {importSuccess && (
        <Alert className="mb-4">
          <CheckCircle2 className="h-4 w-4" />
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1">
              <AlertDescription>{importSuccess}</AlertDescription>
              {importedSapArticleIds.size > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2 flex items-center gap-1"
                  onClick={() => void undoImport()}
                  disabled={isLoading}
                >
                  <RotateCcw size={14} />
                  Ångra uppladdning
                </Button>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="-mr-2 -mt-2 shrink-0"
              onClick={() => setImportSuccess(null)}
              aria-label="Stäng meddelande"
              title="Stäng meddelande"
            >
              <X size={16} />
            </Button>
          </div>
        </Alert>
      )}

      {/* SAP Fetch Status Popup */}
      {sapFetchDialogOpen && sapFetchStatus && (
        <Dialog open={sapFetchDialogOpen} onOpenChange={setSapFetchDialogOpen}>
          <DialogContent
            className={
              isDeliveryNoteFetch ? "max-h-[85vh] overflow-y-auto sm:max-w-2xl" : "sm:max-w-md"
            }
          >
            <DialogHeader>
              <DialogTitle>
                {sapFetchStatus.isPreparing
                  ? isDeliveryNoteFetch
                    ? "Hämtar följesedlar från SAP"
                    : "Förbereder hämtning från SAP"
                  : sapFetchStatus.errorCount > 0
                    ? isDeliveryNoteFetch
                      ? "Fel vid följesedelshämtning"
                      : "Problem vid SAP-hämtning"
                    : isDeliveryNoteFetch
                      ? sapFetchStatus.total === 0
                        ? "Inga följesedelsrader hittades"
                        : "Följesedelsrader hämtade"
                      : sapFetchStatus.remaining === 0
                        ? "Klar"
                        : "Hämtar artiklar från SAP"}
              </DialogTitle>
              <DialogDescription>
                {sapFetchStatus.isPreparing
                  ? isDeliveryNoteFetch
                    ? sapFetchStatus.total > 0
                      ? "Matchar följesedelsrader och sparar dem i databasen..."
                      : "Hämtar leveransrader och kontrollerar redan importerade datum..."
                    : "Läser in artiklar att kontrollera..."
                  : sapFetchStatus.total === 0 && sapFetchStatus.errorCount > 0
                    ? isDeliveryNoteFetch
                      ? "Hämtningen av följesedlar misslyckades. Teknisk information visas nedan."
                      : "Hämtningen kunde inte startas."
                    : isDeliveryNoteFetch
                      ? sapFetchStatus.total === 0
                        ? "Inga rader matchade valt datumintervall och filter."
                        : `${sapFetchStatus.fetched} / ${sapFetchStatus.total} följesedelsrader hämtade`
                      : `${sapFetchStatus.fetched} / ${sapFetchStatus.total} artiklar hämtade`}
              </DialogDescription>
            </DialogHeader>
            {sapFetchStatus.errorCount > 0 && (
              <Alert variant="destructive">
                <AlertDescription>
                  {isDeliveryNoteFetch
                    ? `Följesedelshämtningen misslyckades: ${sapFetchStatus.errorMessage ?? ""}`
                    : `${sapFetchStatus.errorCount} artikel${
                        sapFetchStatus.errorCount === 1 ? "" : "lar"
                      } misslyckades. ${sapFetchStatus.errorMessage ?? ""}`}
                </AlertDescription>
              </Alert>
            )}
            {isDeliveryNoteFetch && sapFetchStatus.errorCount > 0 && (
              <div className="space-y-3 text-sm">
                {sapFetchStatus.status !== undefined && (
                  <p className="text-coop-gray-600">HTTP-status: {sapFetchStatus.status}</p>
                )}
                {sapFetchStatus.requestUrl && (
                  <div>
                    <div className="mb-1 font-medium">Begärd URL</div>
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-coop-gray-50 p-3 text-xs">
                      {sapFetchStatus.requestUrl}
                    </pre>
                  </div>
                )}
                {sapFetchStatus.responseDetails && (
                  <div>
                    <div className="mb-1 font-medium">SAP-svar / fortsättningslänk</div>
                    <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-coop-gray-50 p-3 text-xs">
                      {sapFetchStatus.responseDetails}
                    </pre>
                  </div>
                )}
              </div>
            )}
            {!sapFetchStatus.isPreparing &&
              sapFetchStatus.total > 0 &&
              sapFetchStatus.remaining === 0 &&
              sapFetchStatus.errorCount === 0 && (
                <Alert>
                  <AlertDescription>
                    {isDeliveryNoteFetch
                      ? sapFetchStatus.fetched === 0
                        ? `Alla ${sapFetchStatus.total} rader tillhör datum som redan finns i databasen.`
                        : `${sapFetchStatus.fetched} nya följesedelsrader har hämtats.`
                      : `Alla ${sapFetchStatus.total} artiklar är hämtade.`}
                  </AlertDescription>
                </Alert>
              )}
            <div className="space-y-3">
              {sapFetchStatus.isPreparing || sapFetchStatus.remaining > 0 ? (
                <div className="flex items-center gap-2">
                  <Loader2 className="h-5 w-5 animate-spin text-coop-blue-500" />
                  <span className="text-sm text-coop-gray-700">
                    {isDeliveryNoteFetch
                      ? sapFetchStatus.total > 0
                        ? "Sparar följesedelsrader i databasen..."
                        : "Hämtar följesedelsrader från SAP..."
                      : "Hämtar från SAP..."}
                  </span>
                </div>
              ) : sapFetchStatus.errorCount > 0 ? (
                <div className="flex items-center gap-2">
                  <XCircle className="h-5 w-5 text-red-500" />
                  <span className="text-sm text-red-600">Hämtningen misslyckades.</span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                  <span className="text-sm text-emerald-600">Färdig</span>
                </div>
              )}
              {!isDeliveryNoteFetch && (
                <>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div className="bg-coop-gray-50 rounded-lg p-3 text-center">
                      <div className="font-semibold text-coop-blue-600">
                        {sapFetchStatus.withShelfLife}
                      </div>
                      <div className="text-coop-gray-600">Med hållbarhetsdata</div>
                    </div>
                    <div className="bg-coop-gray-50 rounded-lg p-3 text-center">
                      <div className="font-semibold text-orange-600">
                        {sapFetchStatus.withoutShelfLife}
                      </div>
                      <div className="text-coop-gray-600">SAKNAS I SAP</div>
                    </div>
                  </div>
                  {sapFetchStatus.errorCount > 0 && (
                    <div className="bg-red-50 rounded-lg p-3 text-center">
                      <div className="font-semibold text-red-600">{sapFetchStatus.errorCount}</div>
                      <div className="text-coop-gray-600">Misslyckade</div>
                    </div>
                  )}
                  <div className="bg-coop-gray-50 rounded-lg p-3 text-center text-sm">
                    <div className="font-semibold text-coop-gray-700">
                      {sapFetchStatus.remaining}
                    </div>
                    <div className="text-coop-gray-600">Återstår</div>
                  </div>
                </>
              )}
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setSapFetchDialogOpen(false)}
                disabled={sapFetchStatus.isPreparing}
              >
                Dölj
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {step === "dashboard" && (
        <div className="space-y-6">
          <div>
            <h2 className="mt-2 text-4xl font-semibold">Hej!</h2>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="pb-3">
                <CardDescription>REKLAMATION</CardDescription>
                <CardTitle className="flex items-center gap-2 text-3xl text-red-600">
                  {reclaimedProductCount} <TrendingDown size={20} />
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between text-sm text-coop-gray-900">
                <span>{reclaimedPercentage}% av totalt</span>
                <Button
                  variant="link"
                  className="h-auto p-0"
                  onClick={() => setStep("reclamations")}
                >
                  Hantera <ChevronRight size={14} />
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardDescription>BRA VAROR</CardDescription>
                <CardTitle className="flex items-center gap-2 text-3xl text-emerald-600">
                  {goodProductCount} <TrendingUp size={20} />
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-coop-gray-900">
                {productPercentage}% av totalt
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardDescription>TOTALT</CardDescription>
                <CardTitle className="flex items-center gap-2 text-3xl">
                  {totalProductCount} <Box size={20} />
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-coop-gray-900">
                Alla aktiva produkter
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-1">
            <Card className="min-h-64">
              <CardHeader>
                <CardTitle>Fördelning</CardTitle>
                <CardDescription>OK vs Reklamation</CardDescription>
              </CardHeader>
              <CardContent>
                {(() => {
                  const okCount = periodDashboardRecords.filter(
                    (r) => getShelfLifeStatus(r) === "OK",
                  ).length;
                  const reclaimCount = periodDashboardRecords.filter(
                    (r) => getShelfLifeStatus(r) === "Kräver ersättning",
                  ).length;
                  const donutData = [
                    { name: "OK", value: okCount, color: "#107c41" },
                    { name: "Reklamation", value: reclaimCount, color: "#d13d3d" },
                  ];
                  return donutData.some((d) => d.value > 0) ? (
                    <ChartContainer
                      config={{
                        OK: { label: "OK", color: "#107c41" },
                        Reklamation: { label: "Reklamation", color: "#d13d3d" },
                      }}
                      className="mx-auto aspect-square max-h-[420px]"
                    >
                      <PieChart>
                        <Pie
                          data={donutData}
                          cx="50%"
                          cy="50%"
                          labelLine={false}
                          label={({ name, percent }: any) =>
                            `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
                          }
                          outerRadius={90}
                          innerRadius={50}
                          dataKey="value"
                        >
                          {donutData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ChartContainer>
                  ) : (
                    <div className="flex min-h-40 flex-col items-center justify-center text-center text-coop-gray-900">
                      <Package size={34} className="mb-3 opacity-50" />
                      <p>Ingen data ännu</p>
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Step 1: Import */}
      {step === "import" && (
        <Card>
          <CardHeader>
            <CardTitle>Importera följesedel</CardTitle>
            <CardDescription>
              Ladda upp följesedelsfilen (.xlsx) från leveransen. Systemet matchar automatiskt mot
              befintliga produkter och skapar nya om det behövs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="delivery-file">Välj följesedelsfil</Label>
              <div
                className="border-2 border-dashed rounded-xl p-6 text-center cursor-pointer hover:border-blue-400 transition-colors bg-muted/30"
                onDrop={async (e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) await handleFileUpload(file);
                }}
                onDragOver={(e) => e.preventDefault()}
                onClick={() => document.getElementById("delivery-file")?.click()}
              >
                <Upload className="w-8 h-8 mx-auto text-coop-gray-900 mb-2" />
                <p className="text-sm font-medium">Dra och släpp Excel-filen här</p>
                <p className="text-xs text-coop-gray-900 mt-1">eller klicka för att välja .xlsx</p>
              </div>
              <input
                id="delivery-file"
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={handleFileUpload}
                disabled={isLoading}
              />
              {sapExtensionChecked && sapExtensionInstalled && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3 h-9 rounded-xl border-gray-300 px-3.5 text-sm font-medium"
                    onClick={() => setSapImportParamsOpen(true)}
                    disabled={isLoading}
                    title="Ändra SAP-hämningsparametrar"
                  >
                    <Settings size={14} className="mr-1" /> Parametrar
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3 h-9 rounded-xl border-gray-300 px-3.5 text-sm font-medium ml-2"
                    onClick={() =>
                      void handleFetchSapDeliveryNotes(
                        sapImportDc,
                        sapImportDateFrom,
                        sapImportDateTo,
                        sapImportOptionalFilters,
                      ).catch(() => {})
                    }
                    disabled={isLoading || sapImportParamsOpen}
                    title="Hämta följesedlar från SAP"
                  >
                    Hämta från SAP
                  </Button>
                </>
              )}
            </div>

            {importDates.length > 0 && (
              <div className="mb-4">
                <Label className="text-sm font-medium text-coop-gray-900">
                  Senaste importerade leveransdatum
                </Label>
                <div className="mt-1 flex flex-wrap gap-2">
                  {importDates.slice(0, showAllImportDates ? undefined : 5).map((date) => (
                    <Button
                      key={date}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="font-mono text-xs"
                      onClick={() => setShelfLifeSearch(date)}
                    >
                      {formatDeliveryDate(date)}
                    </Button>
                  ))}
                </div>
                {importDates.length > 5 && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {showAllImportDates ? (
                      <span className="text-xs text-coop-gray-600">
                        Alla {importDates.length} datum
                      </span>
                    ) : (
                      <>
                        <span className="text-xs text-coop-gray-600">
                          Visar 5 av {importDates.length} datum
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setShowAllImportDates(true)}
                        >
                          Visa alla
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {deliveryNotes.length > 0 && (
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="font-medium">Importerade {deliveryNotes.length} rader</h3>
                </div>

                <div className="border rounded-lg overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Pallnummer</TableHead>
                        <TableHead>SAP Produkt-ID</TableHead>
                        <TableHead>BNR</TableHead>
                        <TableHead>Produkt</TableHead>
                        <TableHead>Varumärke</TableHead>
                        <TableHead>Innehåll</TableHead>
                        <TableHead>Beställningskvantitet</TableHead>
                        <TableHead>Beställningsenhet</TableHead>
                        <TableHead>Enhetsomvandling</TableHead>
                        <TableHead>Levererad kvantitet</TableHead>
                        <TableHead>Sann vikt (KG)</TableHead>
                        <TableHead>Leveransdag</TableHead>
                        <TableHead>Bäst-före-datum</TableHead>
                        <TableHead>Leveransstatus</TableHead>
                        <TableHead>Pris per enhet (SEK)</TableHead>
                        <TableHead>Totalpris (SEK)</TableHead>
                        <TableHead>Kategori</TableHead>
                        <TableHead>Förväntad kvantitet</TableHead>
                        <TableHead>Orderrad</TableHead>
                        <TableHead>Ordernummer</TableHead>
                        <TableHead>Leveransnummer</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {deliveryNotes
                        .slice(0, showAllDeliveryNotes ? undefined : 5)
                        .map((row, i) => (
                          <TableRow key={i}>
                            <TableCell className="whitespace-nowrap">{row.pallnummer}</TableCell>
                            <TableCell className="font-mono text-sm whitespace-nowrap">
                              {row.sapProduktId}
                            </TableCell>
                            <TableCell className="font-mono text-sm whitespace-nowrap">
                              {row.bnr}
                            </TableCell>
                            <TableCell className="whitespace-nowrap max-w-[200px] truncate">
                              {row.produkt}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{row.varumärke}</TableCell>
                            <TableCell className="whitespace-nowrap">{row.innehåll}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              {row.beställningskvantitet}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {row.beställningsenhet}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {row.enhetsomvandling}
                            </TableCell>
                            <TableCell align="right" className="whitespace-nowrap">
                              {row.levereradKvantitet}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{row.sannViktKg}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              {formatDeliveryDate(row.leveransdag)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{row.bastForeDatum}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              {row.leveransstatus}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {row.prisPerLeveransenhet}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{row.totalpris}</TableCell>
                            <TableCell className="whitespace-nowrap">{row.kategori}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              {row.förväntadKvantitet}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{row.orderrad}</TableCell>
                            <TableCell className="whitespace-nowrap">{row.ordernummer}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              {row.leveransnummer}
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                  {deliveryNotes.length > 10 && (
                    <>
                      {!showAllDeliveryNotes ? (
                        <div className="flex flex-col items-center gap-2 py-3">
                          <p className="text-sm text-coop-gray-600 text-center">
                            Visar 10 av {deliveryNotes.length} rader
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setShowAllDeliveryNotes(true)}
                          >
                            Visa alla
                          </Button>
                        </div>
                      ) : (
                        <p className="text-sm text-coop-gray-600 text-center py-2">
                          Alla {deliveryNotes.length} rader
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Popup med SAP-parametrar och radfilter. */}
      <Dialog open={sapImportParamsOpen} onOpenChange={setSapImportParamsOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Hämta följesedlar från SAP</DialogTitle>
            <DialogDescription>
              Butiken hämtas från den aktiva butiken. Välj DC och datumintervall; övriga fält är
              valfria filter.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[65vh] space-y-4 overflow-y-auto">
            <div>
              <Label htmlFor="sap-import-store">Mottagande butik</Label>
              <Input
                id="sap-import-store"
                value={String(activeStore?.sap_site_id ?? "")}
                readOnly
              />
            </div>
            <div>
              <Label htmlFor="sap-import-dc">Distribution center (DC)</Label>
              <Input
                id="sap-import-dc"
                value={sapImportDc}
                onChange={(e) => setSapImportDc(e.target.value)}
                placeholder="ESKILSTUNA, ENKÖPING"
              />
            </div>
            <div>
              <Label htmlFor="sap-import-from">Startdatum</Label>
              <Input
                id="sap-import-from"
                type="date"
                value={sapImportDateFrom}
                onChange={(e) => setSapImportDateFrom(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="sap-import-to">Slutdatum</Label>
              <Input
                id="sap-import-to"
                type="date"
                value={sapImportDateTo}
                onChange={(e) => setSapImportDateTo(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="sap-import-order-number">Inköpsdokument</Label>
              <Input
                id="sap-import-order-number"
                value={sapImportOptionalFilters.orderNumber ?? ""}
                onChange={(e) =>
                  setSapImportOptionalFilters((current) => ({
                    ...current,
                    orderNumber: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <Label htmlFor="sap-import-order-item">Position</Label>
              <Input
                id="sap-import-order-item"
                value={sapImportOptionalFilters.lineItemOfOrderNo ?? ""}
                onChange={(e) =>
                  setSapImportOptionalFilters((current) => ({
                    ...current,
                    lineItemOfOrderNo: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <Label htmlFor="sap-import-delivery-number">Leveransnummer</Label>
              <Input
                id="sap-import-delivery-number"
                value={sapImportOptionalFilters.deliveryNumber ?? ""}
                onChange={(e) =>
                  setSapImportOptionalFilters((current) => ({
                    ...current,
                    deliveryNumber: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <Label htmlFor="sap-import-delivery-item">Leveransposition</Label>
              <Input
                id="sap-import-delivery-item"
                value={sapImportOptionalFilters.deliveryLineitemNo ?? ""}
                onChange={(e) =>
                  setSapImportOptionalFilters((current) => ({
                    ...current,
                    deliveryLineitemNo: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <Label htmlFor="sap-import-pallet">Pallnummer</Label>
              <Input
                id="sap-import-pallet"
                value={sapImportOptionalFilters.palletNo ?? ""}
                onChange={(e) =>
                  setSapImportOptionalFilters((current) => ({
                    ...current,
                    palletNo: e.target.value,
                  }))
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSapImportParamsOpen(false)}>
              Avbryt
            </Button>
            <Button
              type="button"
              onClick={() => {
                setSapImportParamsOpen(false);
                void handleFetchSapDeliveryNotes(
                  sapImportDc,
                  sapImportDateFrom,
                  sapImportDateTo,
                  sapImportOptionalFilters,
                ).catch(() => {});
              }}
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Step 2: Manage shelf life */}
      {step === "shelf-life" && (
        <Card>
          <CardHeader>
            <CardTitle>Hantera hållbarhetsdata</CardTitle>
            <CardDescription>
              Ange hållbarhetsdagar per artikel. Systemet beräknar automatiskt om produkter omfattas
              av datumregelverket för ersättning.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              value={shelfLifeSearch}
              onChange={(event) => setShelfLifeSearch(event.target.value)}
              placeholder="Sök produkt, varumärke, hållbarhet, datum eller status..."
              aria-label="Sök i hållbarhetsdata"
            />
            <p className="text-sm text-coop-gray-900">
              Visar {filteredShelfLifeRecords.length} av {shelfLifeRecords.length} artiklar
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <FilterDropdown
                label="Varumärke"
                options={uniqueBrands}
                selected={brandFilter}
                onSelectionChange={setBrandFilter}
              />
              <FilterDropdown
                label="Kategori"
                options={uniqueCategories}
                selected={categoryFilter}
                onSelectionChange={setCategoryFilter}
              />
              <FilterDropdown
                label="Status"
                options={uniqueStatuses}
                selected={shelfLifeStatusFilter}
                onSelectionChange={setShelfLifeStatusFilter}
              />
              <Select
                value={deliveryDateFilter}
                onValueChange={(value) => setDeliveryDateFilter(value)}
              >
                <SelectTrigger className="h-[var(--touch-target-height)] w-40 rounded-xl border-gray-300 bg-white">
                  <SelectValue placeholder="Leveransdatum" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Alla</SelectItem>
                  <SelectItem value="idag">Idag</SelectItem>
                  <SelectItem value="denna_vecka">Denna vecka</SelectItem>
                  <SelectItem value="denna_månad">Denna månad</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant={hideOkRecords ? "default" : "outline"}
                size="sm"
                className="h-9 rounded-xl border-gray-300 px-3.5 text-sm font-medium"
                onClick={() => setHideOkRecords(!hideOkRecords)}
              >
                {hideOkRecords ? "Visa OK" : "Dölj OK"}
              </Button>
              {(brandFilter.length > 0 ||
                categoryFilter.length > 0 ||
                shelfLifeStatusFilter.length > 0 ||
                deliveryDateFilter) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 rounded-xl px-3 text-sm text-gray-500 hover:text-gray-900"
                  onClick={() => {
                    setBrandFilter([]);
                    setCategoryFilter([]);
                    setShelfLifeStatusFilter([]);
                    setDeliveryDateFilter("");
                  }}
                >
                  Rensa filter
                </Button>
              )}
              {shelfLifeSort.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-xl border-gray-300 px-3.5 text-sm font-medium"
                  onClick={() => setShelfLifeSort([])}
                >
                  Rensa sortering
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 rounded-xl border-gray-300 px-3.5 text-sm font-medium"
                onClick={() => loadShelfLifeData()}
                disabled={isLoading}
                title="Ladda om tabellen från databasen"
              >
                ⟳ Reload
              </Button>
              {sapExtensionChecked && sapExtensionInstalled && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-xl border-gray-300 px-3.5 text-sm font-medium"
                  onClick={() => void importShelfLifeFromSap().catch(failSapFetch)}
                  disabled={isLoading}
                >
                  Hämta från SAP
                </Button>
              )}
              {sapExtensionChecked && sapExtensionInstalled && user?.role === "admin" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-xl border-gray-300 px-3.5 text-sm font-medium"
                  onClick={() => void fetchMissingSapArticles().catch(failSapFetch)}
                  disabled={isLoading}
                  title="Hämta alla artiklar med SAKNAS I SAP"
                >
                  Hämta SAKNAS I SAP
                </Button>
              )}
            </div>
            {shelfLifeSort.length > 0 && (
              <div className="mt-2 text-xs text-coop-gray-900 flex flex-wrap items-center gap-2">
                <span className="font-medium text-coop-gray-900">Sortering:</span>
                {shelfLifeSort.map((entry, i) => (
                  <span
                    key={`${entry.key}-${i}`}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium bg-blue-100 text-blue-800"
                  >
                    <span>{entry.direction === "asc" ? "↑" : "↓"}</span>
                    <span>
                      {entry.key === "shelf_lifetime_days"
                        ? "Hållbarhet"
                        : entry.key === "remaining_days"
                          ? "Kvarvarande dagar"
                          : entry.key === "expiry_date"
                            ? "Bäst-före"
                            : entry.key === "arrival_date"
                              ? "Leverans"
                              : entry.key === "product_name"
                                ? "Produkt"
                                : entry.key === "brand"
                                  ? "Varumärke"
                                  : entry.key}
                    </span>
                    <span className="ml-0.5 text-[10px] font-bold">{i + 1}</span>
                  </span>
                ))}
              </div>
            )}
            {shelfLifeRecords.length > 0 ? (
              <div className="border rounded-lg overflow-hidden" style={{ height: "500px" }}>
                <div
                  className="overflow-auto h-full"
                  onScroll={(e) => setShelfLifeScrollTop(e.currentTarget.scrollTop)}
                >
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>SAP Produkt-ID</TableHead>
                        {(
                          [
                            ["Produkt", "product_name"],
                            ["Varumärke", "brand"],
                            [
                              "Minsta godkända hållbarhet vid leverans (dagar)",
                              "shelf_lifetime_days",
                            ],
                            ["Bäst-före-datum", "expiry_date"],
                            ["Leveransdatum", "arrival_date"],
                            ["Kvarvarande dagar vid leverans", "remaining_days"],
                          ] as [string, ShelfLifeSortKey][]
                        ).map(([label, key]) => {
                          const sortEntry = shelfLifeSort.find((s) => s.key === key);
                          const sortOrder = shelfLifeSort.findIndex((s) => s.key === key);
                          return (
                            <TableHead key={key}>
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-auto border-0 px-0 font-medium"
                                  onClick={(e) => {
                                    if (e.shiftKey) {
                                      e.preventDefault();
                                      if (sortEntry) {
                                        moveSortToFront(key);
                                      } else {
                                        toggleShelfLifeSort(key, true);
                                      }
                                    } else {
                                      toggleShelfLifeSort(key, false);
                                    }
                                  }}
                                >
                                  {label}
                                  {sortEntry ? (
                                    sortEntry.direction === "asc" ? (
                                      <TrendingUp size={14} className="ml-1" />
                                    ) : (
                                      <TrendingDown size={14} className="ml-1" />
                                    )
                                  ) : (
                                    <ArrowUpDown size={14} className="ml-1 opacity-30" />
                                  )}
                                  {sortOrder >= 0 && (
                                    <Badge
                                      variant="outline"
                                      className="ml-1 h-5 w-5 p-0 text-xs rounded-full justify-center items-center leading-none"
                                    >
                                      {sortOrder + 1}
                                    </Badge>
                                  )}
                                </Button>
                                {sortEntry && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-auto w-auto border-0 p-0 opacity-50 hover:opacity-100"
                                    onClick={() => removeShelfLifeSort(key)}
                                    title="Ta bort sortering"
                                  >
                                    <X size={12} />
                                  </Button>
                                )}
                              </div>
                            </TableHead>
                          );
                        })}
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredShelfLifeRecords.map((record, idx) => {
                        const _bufferStart = Math.max(0, Math.floor(shelfLifeScrollTop / 36) - 10);
                        const _bufferEnd = Math.min(
                          filteredShelfLifeRecords.length,
                          Math.floor(shelfLifeScrollTop / 36) + Math.ceil(500 / 36) + 10,
                        );
                        if (idx < _bufferStart || idx > _bufferEnd) {
                          return (
                            <TableRow key={record.id} className="h-[36px]">
                              <TableCell colSpan={8} className="py-0" />
                            </TableRow>
                          );
                        }
                        const arrivalDate = record.arrival_date
                          ? new Date(record.arrival_date)
                          : null;
                        const expiryDate = record.expiry_date ? new Date(record.expiry_date) : null;
                        const hasValidDates =
                          arrivalDate !== null &&
                          expiryDate !== null &&
                          !Number.isNaN(arrivalDate.getTime()) &&
                          !Number.isNaN(expiryDate.getTime());
                        const hasShelfLife =
                          Number.isFinite(record.shelf_lifetime_days) &&
                          record.shelf_lifetime_days > 0;
                        const assessment = hasValidDates
                          ? calculateShelfLifeStatus(
                              record.arrival_date!,
                              record.expiry_date!,
                              record.shelf_lifetime_days,
                            )
                          : null;
                        const isFlagged = assessment?.status === "Reklamation";

                        return (
                          <TableRow key={record.id}>
                            <TableCell className="font-mono text-sm">
                              {record.product_url ? (
                                <a
                                  href={record.product_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                                >
                                  {record.sap_article_id}
                                  <ExternalLink size={13} />
                                </a>
                              ) : (
                                record.sap_article_id
                              )}
                            </TableCell>
                            <TableCell>{record.product_name}</TableCell>
                            <TableCell>{record.brand || "-"}</TableCell>
                            <TableCell
                              onDoubleClick={() => {
                                setEditingShelfLifeId(record.id);
                                setEditingShelfLifeValue(String(record.shelf_lifetime_days || ""));
                              }}
                              className="cursor-text"
                              title="Dubbelklicka för att ändra"
                            >
                              {editingShelfLifeId === record.id ? (
                                <Input
                                  autoFocus
                                  type="number"
                                  min="1"
                                  value={editingShelfLifeValue}
                                  onChange={(event) => setEditingShelfLifeValue(event.target.value)}
                                  onBlur={() =>
                                    void saveInlineShelfLife(record, editingShelfLifeValue)
                                  }
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter") event.currentTarget.blur();
                                    if (event.key === "Escape") setEditingShelfLifeId(null);
                                  }}
                                  className="h-8 w-28"
                                />
                              ) : record.shelf_lifetime_days > 0 ? (
                                <span className="inline-flex items-center gap-2">
                                  {record.shelf_lifetime_days}
                                  {record.shelf_lifetime_days > 18 * 30 && (
                                    <Badge
                                      variant="outline"
                                      className="inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Calendar size={13} aria-hidden="true" />
                                      18 månaders artikel
                                    </Badge>
                                  )}
                                </span>
                              ) : (
                                "Ej angiven"
                              )}
                            </TableCell>
                            <TableCell>
                              {record.expiry_date
                                ? new Date(record.expiry_date).toLocaleDateString("sv-SE")
                                : "Ej registrerat"}
                            </TableCell>
                            <TableCell>
                              {record.arrival_date
                                ? new Date(record.arrival_date).toLocaleDateString("sv-SE")
                                : "Ej registrerat"}
                            </TableCell>
                            <TableCell className="font-mono text-sm">
                              {record.shelf_lifetime_days > 0 &&
                              record.arrival_date &&
                              record.expiry_date ? (
                                (() => {
                                  const assessment = calculateShelfLifeStatus(
                                    record.arrival_date,
                                    record.expiry_date,
                                    record.shelf_lifetime_days,
                                  );
                                  return (
                                    <span
                                      className={
                                        assessment.status === "Reklamation"
                                          ? "text-red-700 font-semibold"
                                          : "text-emerald-700"
                                      }
                                    >
                                      {assessment.remainingDays} av {record.shelf_lifetime_days}{" "}
                                      dagar
                                      {assessment.status === "Reklamation" &&
                                        " (minst " + assessment.requiredDays + " dagar)"}
                                    </span>
                                  );
                                })()
                              ) : (
                                <span className="text-gray-400">—</span>
                              )}
                            </TableCell>
                            <TableCell>
                              {record.sap_data_missing === true ? (
                                <Badge variant="outline">SAKNAS I SAP</Badge>
                              ) : !hasValidDates ? (
                                <Badge variant="outline">Datum saknas</Badge>
                              ) : !hasShelfLife ? (
                                <Badge variant="outline">Hållbarhet saknas</Badge>
                              ) : isFlagged ? (
                                <Badge variant="destructive" className="flex items-center gap-1">
                                  <AlertTriangle size={12} />
                                  Kräver ersättning
                                </Badge>
                              ) : (
                                <Badge variant="secondary">OK</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  {filteredShelfLifeRecords.length === 0 && (
                    <p className="py-8 text-center text-sm text-coop-gray-900">
                      Inga artiklar matchar sökningen.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-center py-8 text-coop-gray-900">
                <Clock size={48} className="mx-auto mb-4 opacity-50" />
                <p>Ingen hållbarhetsdata registrerad ännu.</p>
                <p className="text-sm mt-2">
                  Importera följesedel först för att få produkter att hantera.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 3: Generate compensation */}
      {step === "generate" && (
        <Card>
          <CardHeader>
            <CardTitle>Generera ersättningsansökan</CardTitle>
            <CardDescription>
              Skapa en ersättningsansökan med produkter som omfattas av datumregelverket för
              ersättning hos Butikssupport.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="mb-4 rounded-lg border p-4">
                <h3 className="mb-2 font-medium">Aktuella artiklar för ersättning</h3>
                <p className="text-sm text-coop-gray-900">
                  Dessa artiklar uppfyller inte Coop:s hållbarhetskrav och bör reklameras. Ange
                  artiklarna i Butikssupportportalen och klicka på "Skickat till Butikssupport" när
                  du gjort detta.
                </p>
              </div>
              {eligibleShelfLifeRecords.length > 0 ? (
                <div className="max-h-64 overflow-y-auto text-sm">
                  {eligibleShelfLifeRecords.map((record) => {
                    const assessment = calculateShelfLifeStatus(
                      record.arrival_date,
                      record.expiry_date,
                      record.shelf_lifetime_days,
                    );
                    const isOneDayBelowMinimum =
                      assessment.remainingDays === assessment.requiredDays - 1 &&
                      record.shelf_lifetime_days <= 18 * 30;
                    const arrivalDateText = record.arrival_date
                      ? new Date(record.arrival_date).toLocaleDateString("sv-SE")
                      : "—";
                    return (
                      <div
                        key={record.id}
                        className="flex items-center justify-between gap-4 border-b py-2 last:border-0"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-medium">
                            {record.product_name} {record.brand && `- ${record.brand}`}
                          </div>
                          <div className="font-mono text-xs">{record.sap_article_id}</div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-coop-gray-900">
                            <span>
                              <span className="font-medium">Leveransnr:</span>{" "}
                              {record.delivery_number || "—"}
                            </span>
                            <span>
                              <span className="font-medium">Leveransdatum:</span> {arrivalDateText}
                            </span>
                            <span>
                              <span className="font-medium">Kategori:</span>{" "}
                              {record.category || "—"}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right text-coop-gray-900">
                            <div>
                              Bäst före:{" "}
                              {record.expiry_date
                                ? (() => {
                                    const d = new Date(record.expiry_date);
                                    return Number.isNaN(d.getTime())
                                      ? "—"
                                      : d.toLocaleDateString("sv-SE");
                                  })()
                                : "—"}
                            </div>
                            <div className="flex items-center justify-end gap-1 text-xs">
                              {isOneDayBelowMinimum && (
                                <span
                                  title="En dag under miniminivån – kontrollera bedömningen"
                                  className="shrink-0"
                                >
                                  <AlertTriangle
                                    size={13}
                                    className="text-amber-600"
                                    aria-label="En dag under miniminivån – kontrollera bedömningen"
                                  />
                                </span>
                              )}
                              {assessment?.status === "Reklamation"
                                ? `Anledning: Kvarvarande ${assessment?.remainingDays ?? "—"} dagar är under miniminivån ${assessment?.requiredDays ?? "—"} dagar`
                                : assessment?.status === "OK"
                                  ? `Kvarvarande ${assessment?.remainingDays ?? "—"} dagar`
                                  : "—"}
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="default"
                            disabled={isLoading}
                            onClick={() => void sendToButikssupport(record)}
                          >
                            <Send size={14} /> Skickat till Butikssupport
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : hasImportedDeliveries ? (
                <p className="text-sm text-coop-gray-900">
                  Inga leveranser understiger Coop:s hållbarhetskrav just nu.
                </p>
              ) : (
                <p className="text-sm text-coop-gray-900">Ingen leverans är importerad ännu.</p>
              )}
            </div>
            <Alert className="mb-4">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                Enligt Coop:s regelverk:
                <ul className="list-disc list-inside mt-2 space-y-1">
                  <li>
                    Varor med högst 18 månaders hållbarhet måste ha minst den minsta godkända
                    hållbarheten kvar vid leverans
                  </li>
                  <li>
                    Varor med över 18 månaders hållbarhet måste ha minst 9 månader kvar vid leverans
                  </li>
                  <li>Undantagsartiklar med kortare hållbarhet hanteras separat</li>
                </ul>
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      )}

      {step === "statistics" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight">Statistik</h2>
              <p className="text-coop-gray-900">
                Din butiks reklamationer och återförda värden över tid.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Select
                value={statisticsPeriod}
                onValueChange={(value) => {
                  const nextPeriod = value as typeof statisticsPeriod;
                  setStatisticsPeriod(nextPeriod);
                  void loadDeliveryStatistics(nextPeriod, false);
                }}
              >
                <SelectTrigger className="w-40" disabled={isLoading}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="thisMonth">Den här månaden</SelectItem>
                  <SelectItem value="lastMonth">Föregående månad</SelectItem>
                  <SelectItem value="thisQuarter">Det här kvartalet</SelectItem>
                  <SelectItem value="ytd">Hittills i år</SelectItem>
                  <SelectItem value="last30">Senaste 30 dagarna</SelectItem>
                  <SelectItem value="last12">Senaste 12 månaderna</SelectItem>
                  <SelectItem value="week">Denna vecka</SelectItem>
                  <SelectItem value="all">Alla tider</SelectItem>
                  <SelectItem value="custom">Anpassad</SelectItem>
                </SelectContent>
              </Select>
              {statisticsPeriod === "custom" && (
                <div className="flex items-center gap-2">
                  <Input
                    type="date"
                    value={statisticsCustomFrom}
                    onChange={(e) => setStatisticsCustomFrom(e.target.value)}
                    className="h-[var(--touch-target-height)] w-36 rounded-full text-sm"
                    placeholder="Från"
                  />
                  <Input
                    type="date"
                    value={statisticsCustomTo}
                    onChange={(e) => setStatisticsCustomTo(e.target.value)}
                    className="h-[var(--touch-target-height)] w-36 rounded-full text-sm"
                    placeholder="Till"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void loadDeliveryStatistics("custom");
                    }}
                  >
                    Visa
                  </Button>
                </div>
              )}
              <Button
                className="bg-emerald-600 hover:bg-emerald-700"
                onClick={() =>
                  exportTextAsCSV(
                    "statistik.csv",
                    `period,totalt,skickade,avgjorda,godkanda\n${statisticsPeriod},${replacementStatistics?.totalCount ?? 0},${replacementStatistics?.sentCount ?? 0},${replacementStatistics?.decidedCount ?? 0},${replacementStatistics?.approvedCount ?? 0}`,
                  )
                }
              >
                <Download size={16} /> Exportera
              </Button>
            </div>
          </div>
          {isLoading && (
            <div className="grid gap-4 md:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <Card key={i} className="p-6">
                  <div className="h-4 w-24 bg-coop-gray-200 rounded animate-pulse mb-3" />
                  <div className="h-8 w-32 bg-coop-gray-200 rounded animate-pulse mb-3" />
                  <div className="h-3 w-full bg-coop-gray-200 rounded animate-pulse" />
                </Card>
              ))}
            </div>
          )}

          {replacementStatistics && (
            <>
              <h3 className="text-xl font-semibold tracking-tight">Totalt för alla butiker</h3>
              <div className="grid gap-4 md:grid-cols-3">
                <Card className="border-emerald-200 bg-emerald-50/70">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardDescription className="text-base">ÅTERFÖRT VÄRDE</CardDescription>
                      <Coins className="h-5 w-5 text-emerald-600" />
                    </div>
                    <CardTitle className="text-3xl text-emerald-700">
                      {formatSek(replacementStatistics.allStoresReturnedValue)}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-coop-gray-900">
                    Godkända reklamationer
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardDescription className="text-base">
                        EJ FÄRDIGA REKLAMATIONERS VÄRDE
                      </CardDescription>
                      <TrendingUp className="h-5 w-5 text-blue-600" />
                    </div>
                    <CardTitle className="text-3xl">
                      {formatSek(replacementStatistics.allStoresPendingValue)}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-coop-gray-900">
                    {replacementStatistics.allStoresSentCount} skickade
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardDescription className="text-base">GODKÄNNANDEGRAD</CardDescription>
                      <CardTitle className="text-3xl">
                        {replacementStatistics.allStoresApprovalRate}%
                      </CardTitle>
                    </div>
                    <CardContent className="text-sm text-coop-gray-900">
                      {replacementStatistics.allStoresApprovedCount} av{" "}
                      {replacementStatistics.allStoresDecidedCount} avgjorda
                    </CardContent>
                  </CardHeader>
                </Card>
              </div>

              <h3 className="text-xl font-semibold tracking-tight">Snitt per butik</h3>
              <div className="grid gap-4 md:grid-cols-3">
                <Card className="border-emerald-200 bg-emerald-50/70">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardDescription className="text-base">ÅTERFÖRT VÄRDE</CardDescription>
                      <Coins className="h-5 w-5 text-emerald-600" />
                    </div>
                    <CardTitle className="text-3xl text-emerald-700">
                      {replacementStatistics.allStoresStoreCount > 0
                        ? formatSek(
                            replacementStatistics.allStoresReturnedValue /
                              replacementStatistics.allStoresStoreCount,
                          )
                        : "—"}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-coop-gray-900">Snitt per butik</CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardDescription className="text-base">
                        EJ FÄRDIGA REKLAMATIONERS VÄRDE
                      </CardDescription>
                      <TrendingUp className="h-5 w-5 text-blue-600" />
                    </div>
                    <CardTitle className="text-3xl">
                      {replacementStatistics.allStoresStoreCount > 0
                        ? formatSek(
                            replacementStatistics.allStoresPendingValue /
                              replacementStatistics.allStoresStoreCount,
                          )
                        : "—"}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-coop-gray-900">Snitt per butik</CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardDescription className="text-base">GODKÄNNANDEGRAD</CardDescription>
                      <CardTitle className="text-3xl">
                        {replacementStatistics.allStoresApprovalRate}%
                      </CardTitle>
                    </div>
                    <CardContent className="text-sm text-coop-gray-900">
                      Snitt över {replacementStatistics.allStoresStoreCount} butiker
                    </CardContent>
                  </CardHeader>
                </Card>
              </div>

              <h3 className="text-xl font-semibold tracking-tight">Min butik</h3>
              <div className="grid gap-4 md:grid-cols-3">
                <Card className="border-emerald-200 bg-emerald-50/70">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardDescription className="text-base">ÅTERFÖRT VÄRDE</CardDescription>
                      <Coins className="h-5 w-5 text-emerald-600" />
                    </div>
                    <CardTitle className="text-3xl text-emerald-700">
                      {formatSek(replacementStatistics.returnedValue)}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-coop-gray-900">
                    Godkända reklamationer
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardDescription className="text-base">
                        EJ FÄRDIGA REKLAMATIONERS VÄRDE
                      </CardDescription>
                      <TrendingUp className="h-5 w-5 text-blue-600" />
                    </div>
                    <CardTitle className="text-3xl">
                      {formatSek(replacementStatistics.pendingValue)}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-coop-gray-900">
                    {replacementStatistics.sentCount} skickade
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardDescription className="text-base">GODKÄNNANDEGRAD</CardDescription>
                      <CardTitle className="text-3xl">
                        {replacementStatistics.approvalRate.toFixed(2)}%
                      </CardTitle>
                    </div>
                    <CardContent className="text-sm text-coop-gray-900">
                      {replacementStatistics.approvedCount} av {replacementStatistics.decidedCount}{" "}
                      avgjorda
                    </CardContent>
                  </CardHeader>
                </Card>
              </div>

              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <div>
                    <CardTitle>Återfört över tid</CardTitle>
                    <CardDescription>Godkänt värde per dag eller månad</CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant={statisticsView === "value" ? "default" : "outline"}
                      onClick={() => setStatisticsView("value")}
                    >
                      Värde
                    </Button>
                    <Button
                      size="sm"
                      variant={statisticsView === "count" ? "default" : "outline"}
                      onClick={() => setStatisticsView("count")}
                    >
                      Antal
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={replacementStatistics?.allStoresMonthly ?? []}
                        margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="month" />
                        <YAxis allowDecimals={false} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey={statisticsView}
                          stroke="#008A14"
                          strokeWidth={3}
                          dot={{ r: 3 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <p className="text-sm text-coop-gray-900">
                    Vald period: {getStatisticsPeriodLabel(statisticsPeriod)}
                  </p>
                </CardContent>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Fördelning per flöde</CardTitle>
                    <CardDescription>
                      Färskvaru • Fryst • Torrt • {getStatisticsPeriodLabel(statisticsPeriod)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {Object.entries(replacementStatistics.flowCounts).map(([flow, count]) => (
                      <div key={flow} className="flex justify-between text-sm">
                        <span>{flow}</span>
                        <strong>{count}</strong>
                      </div>
                    ))}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>Återfört per kategori</CardTitle>
                    <CardDescription>
                      Fördelat på{" "}
                      {
                        Object.keys(replacementStatistics.categoryCounts).filter(
                          (c) => c !== "Övrigt" && c !== "Okänd" && c !== "",
                        ).length
                      }{" "}
                      varugrupper
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {Object.entries(replacementStatistics.categoryCounts).filter(
                      ([category]) =>
                        category !== "Övrigt" && category !== "Okänd" && category !== "",
                    ).length > 0 ? (
                      Object.entries(replacementStatistics.categoryCounts)
                        .filter(
                          ([category]) =>
                            category !== "Övrigt" && category !== "Okänd" && category !== "",
                        )
                        .map(([category, count]) => (
                          <div key={category} className="flex justify-between text-sm">
                            <span>{category}</span>
                            <strong>{count}</strong>
                          </div>
                        ))
                    ) : (
                      <p className="text-sm text-coop-gray-900">
                        Inga godkända reklamationer i perioden.
                      </p>
                    )}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>Återkommande varor</CardTitle>
                    <CardDescription>Produkter du reklamerar oftast</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {replacementStatistics.recurring.length > 0 ? (
                      replacementStatistics.recurring.map((item) => (
                        <div
                          key={item.sap_article_id}
                          className="flex justify-between gap-4 text-sm"
                        >
                          <span>{item.name}</span>
                          <strong>{item.count} st</strong>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-coop-gray-900">Inga återkommande varor ännu.</p>
                    )}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>Väntar på svar</CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-coop-gray-900">
                    {replacementStatistics.openCount > 0
                      ? `${replacementStatistics.openCount} öppna reklamationer`
                      : "Inga öppna reklamationer."}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      )}

      {step === "category-mapping" && user!.role === "admin" && (
        <Card>
          <CardHeader>
            <CardTitle>Koppla följesedelskategorier till flöden</CardTitle>
            <CardDescription>
              Välj vilket ersättningsflöde varje kategori från följesedlar ska tillhöra. Mappningen
              används i statistik och när ersättningsfiler skapas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {deliveryCategories.length > 0 ? (
              <div className="space-y-3">
                {deliveryCategories.map((category) => {
                  const mapping = categoryMappings.find((item) => item.category === category);
                  const isHidden = hiddenCategories.some(
                    (c) => c.toLowerCase() === category.toLowerCase(),
                  );
                  return (
                    <div
                      key={category}
                      className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => toggleHiddenCategory(category)}
                          title={
                            isHidden
                              ? "Visa produkter utan hållbarhetsdata"
                              : "Dölj produkter utan hållbarhetsdata"
                          }
                        >
                          {isHidden ? <EyeOff size={16} /> : <Eye size={16} />}
                        </Button>
                        <span className="font-medium">{category}</span>
                      </div>
                      <Select
                        value={mapping?.flow ?? "unmapped"}
                        onValueChange={(value) => {
                          if (value !== "unmapped") {
                            void saveCategoryMapping(category, value as DeliveryFlow);
                          }
                        }}
                        disabled={mappingLoading}
                      >
                        <SelectTrigger className="w-full sm:w-44">
                          <SelectValue placeholder="Välj flöde" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="unmapped">Ej kopplad</SelectItem>
                          <SelectItem value="Färsk">Färsk</SelectItem>
                          <SelectItem value="Torrt">Torrt</SelectItem>
                          <SelectItem value="Fryst">Fryst</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 text-center text-coop-gray-900">
                <p>Inga kategorier från följesedlar finns ännu.</p>
                <p className="mt-1 text-sm">Importera en följesedel för att börja koppla flöden.</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 5: Reclamation status / Hantera varor */}
      {step === "reclamations" && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Hantera varor — Reklamationsstatus</CardTitle>
                <CardDescription>Uppdatera status per reklamation.</CardDescription>
              </div>
              <Button onClick={() => setAddReclamationOpen(true)} className="gap-2">
                <Plus size={16} />
                Lägg till reklamation
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2 overflow-x-auto pb-2">
              {(["ALL", "Granskas av butikssupporten", "Löst", "Nekad"] as string[]).map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={statusFilter === s ? "default" : "outline"}
                  onClick={() => setStatusFilter(s)}
                >
                  {s === "ALL" ? "Alla" : s}
                </Button>
              ))}
            </div>
            <div className="border rounded-lg overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead
                      className="cursor-pointer select-none hover:bg-coop-gray-200"
                      onClick={() => toggleReclamationSort("sap_article_id")}
                    >
                      SAP-ID {renderReclamationSortIcon("sap_article_id")}
                    </TableHead>
                    <TableHead
                      className="cursor-pointer select-none hover:bg-coop-gray-200"
                      onClick={() => toggleReclamationSort("product_name")}
                    >
                      Produktnamn {renderReclamationSortIcon("product_name")}
                    </TableHead>
                    <TableHead
                      className="cursor-pointer select-none hover:bg-coop-gray-200"
                      onClick={() => toggleReclamationSort("brand")}
                    >
                      Varumärke {renderReclamationSortIcon("brand")}
                    </TableHead>
                    <TableHead
                      className="cursor-pointer select-none text-right hover:bg-coop-gray-200"
                      onClick={() => toggleReclamationSort("amount")}
                    >
                      Belopp (SEK) {renderReclamationSortIcon("amount")}
                    </TableHead>
                    <TableHead
                      className="cursor-pointer select-none hover:bg-coop-gray-200"
                      onClick={() => toggleReclamationSort("best_before_date")}
                    >
                      Bäst-före-datum {renderReclamationSortIcon("best_before_date")}
                    </TableHead>
                    <TableHead
                      className="cursor-pointer select-none hover:bg-coop-gray-200"
                      onClick={() => toggleReclamationSort("arrival_date")}
                    >
                      Leveransdatum {renderReclamationSortIcon("arrival_date")}
                    </TableHead>
                    <TableHead
                      className="cursor-pointer select-none hover:bg-coop-gray-200"
                      onClick={() => toggleReclamationSort("delivery_number")}
                    >
                      Leveransnummer {renderReclamationSortIcon("delivery_number")}
                    </TableHead>
                    <TableHead
                      className="cursor-pointer select-none hover:bg-coop-gray-200"
                      onClick={() => toggleReclamationSort("status")}
                    >
                      Status {renderReclamationSortIcon("status")}
                    </TableHead>
                    <TableHead
                      className="cursor-pointer select-none hover:bg-coop-gray-200"
                      onClick={() => toggleReclamationSort("updated_at")}
                    >
                      Uppdaterad {renderReclamationSortIcon("updated_at")}
                    </TableHead>
                    <TableHead>Åtgärder</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(() => {
                    const dMap = new Map<string, any>();
                    for (const d of deliveryStatistics) {
                      if (!dMap.has(d.sap_article_id)) {
                        dMap.set(d.sap_article_id, d);
                      }
                    }
                    const shelfMap = new Map<string, ShelfLifeRecord>();
                    for (const s of shelfLifeRecords) {
                      if (!shelfMap.has(s.sap_article_id)) {
                        shelfMap.set(s.sap_article_id, s);
                      }
                    }
                    return sortedReclamations
                      .filter((r) =>
                        statusFilter !== "ALL" && statusFilter ? r.status === statusFilter : true,
                      )
                      .map((r) => {
                        const del = dMap.get(r.sap_article_id);
                        const shelf = shelfMap.get(r.sap_article_id);
                        const totalPrice = r.amount
                          ? r.amount
                          : (parseSek(del?.total_price) ??
                            parseSek(shelf?.total_price) ??
                            (shelf?.compensation_price_ore
                              ? shelf.compensation_price_ore / 100
                              : null));
                        const deliveryNumber =
                          r.delivery_number || del?.delivery_number || shelf?.delivery_number || "";
                        const bestBeforeDate =
                          r.best_before_date || del?.expiry_date || shelf?.expiry_date || "";
                        const arrivalDate =
                          r.arrival_date || del?.arrival_date || shelf?.arrival_date || "";
                        return (
                          <TableRow key={r.id}>
                            <TableCell className="font-mono text-sm">{r.sap_article_id}</TableCell>
                            <TableCell className="text-sm">
                              {del?.product_name || shelf?.product_name || r.sap_article_id}
                            </TableCell>
                            <TableCell className="text-sm">
                              {del?.brand || shelf?.brand || "—"}
                            </TableCell>
                            <TableCell className="text-right text-sm">
                              {formatSek(totalPrice)}
                            </TableCell>
                            <TableCell className="text-sm">
                              {bestBeforeDate
                                ? new Date(bestBeforeDate).toLocaleDateString("sv-SE")
                                : "—"}
                            </TableCell>
                            <TableCell className="text-sm">
                              {arrivalDate
                                ? new Date(arrivalDate).toLocaleDateString("sv-SE")
                                : "—"}
                            </TableCell>
                            <TableCell className="font-mono text-xs text-coop-gray-900">
                              {deliveryNumber || "—"}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  r.status === "Löst"
                                    ? "default"
                                    : r.status === "Nekad"
                                      ? "destructive"
                                      : "secondary"
                                }
                              >
                                {r.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs text-coop-gray-900">
                              {new Date(r.updated_at).toLocaleDateString("sv-SE")}
                            </TableCell>
                            <TableCell>
                              {(
                                [
                                  "Granskas av butikssupporten",
                                  "Löst",
                                  "Nekad",
                                ] as ReclamationStatus[]
                              ).map((s) => (
                                <Button
                                  key={s}
                                  size="sm"
                                  variant={r.status === s ? "default" : "outline"}
                                  onClick={async () => {
                                    try {
                                      const { error } = await supabase
                                        .from("reclamations")
                                        .update({
                                          status: s,
                                          updated_at: new Date().toISOString(),
                                        })
                                        .eq("id", r.id);
                                      if (error) throw error;
                                      setReclamations((prev) =>
                                        prev.map((x) =>
                                          x.id === r.id
                                            ? {
                                                ...x,
                                                status: s,
                                                updated_at: new Date().toISOString(),
                                              }
                                            : x,
                                        ),
                                      );
                                    } catch (error) {
                                      console.error("Error updating reclamation status:", error);
                                      toast.error("Kunde inte uppdatera reklamationsstatus.");
                                    }
                                  }}
                                  className="mr-1 text-[10px]"
                                >
                                  {s}
                                </Button>
                              ))}
                            </TableCell>
                          </TableRow>
                        );
                      });
                  })()}
                  {sortedReclamations.filter((r) =>
                    statusFilter !== "ALL" && statusFilter ? r.status === statusFilter : true,
                  ).length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={10}
                        className="text-center text-sm text-coop-gray-900 py-6"
                      >
                        Inga reklamationer med denna status.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Add Reclamation Dialog */}
            <Dialog open={addReclamationOpen} onOpenChange={setAddReclamationOpen}>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>Lägg till reklamation</DialogTitle>
                  <DialogDescription>
                    Sök produkt via materialnummer (SAP-ID) eller BNR för att skapa en ny
                    reklamation.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label className="text-sm font-medium">Sök typ</Label>
                    <div className="flex gap-2 mt-2">
                      <Button
                        variant={addReclamationType === "sap" ? "default" : "outline"}
                        onClick={() => {
                          setAddReclamationType("sap");
                          handleAddReclamationInputChange(addReclamationInput);
                        }}
                        className="flex-1"
                      >
                        Materialnummer (SAP-ID)
                      </Button>
                      <Button
                        variant={addReclamationType === "bnr" ? "default" : "outline"}
                        onClick={() => {
                          setAddReclamationType("bnr");
                          handleAddReclamationInputChange(addReclamationInput);
                        }}
                        className="flex-1"
                      >
                        BNR
                      </Button>
                    </div>
                  </div>

                  <div>
                    <Label className="text-sm font-medium">
                      {addReclamationType === "sap" ? "Materialnummer (SAP-ID)" : "BNR"}
                    </Label>
                    <Input
                      placeholder={addReclamationType === "sap" ? "t.ex. 123456" : "t.ex. 1234567"}
                      value={addReclamationInput}
                      onChange={(e) => handleAddReclamationInputChange(e.target.value)}
                      className="mt-2"
                      disabled={addReclamationLoading}
                    />
                    {addReclamationError && (
                      <p className="mt-1 text-sm text-red-600">{addReclamationError}</p>
                    )}
                  </div>

                  {addReclamationFoundProduct && (
                    <div className="rounded-lg border bg-green-50 p-3">
                      <p className="text-sm font-medium text-green-800">Produkt hittades:</p>
                      <div className="mt-1 space-y-1 text-sm text-green-700">
                        <p>
                          <span className="font-medium">Namn:</span>{" "}
                          {addReclamationFoundProduct.name}
                        </p>
                        <p>
                          <span className="font-medium">SAP-ID:</span>{" "}
                          {addReclamationFoundProduct.sap_article_id}
                        </p>
                        <p>
                          <span className="font-medium">Varumärke:</span>{" "}
                          {addReclamationFoundProduct.brand || "—"}
                        </p>
                        <p>
                          <span className="font-medium">BNR:</span>{" "}
                          {addReclamationFoundProduct.bnr || "—"}
                        </p>
                        <p>
                          <span className="font-medium">EAN:</span>{" "}
                          {addReclamationFoundProduct.ean || "—"}
                        </p>
                      </div>
                    </div>
                  )}

                  {!addReclamationFoundProduct && addReclamationInput.trim().length >= 3 && (
                    <p className="text-sm text-amber-600">
                      Ingen produkt hittades med detta{" "}
                      {addReclamationType === "sap" ? "materialnummer" : "BNR"}.
                    </p>
                  )}

                  {addReclamationFoundProduct && (
                    <div className="space-y-4 pt-2 border-t">
                      <div>
                        <Label className="text-sm font-medium">Leveransdatum</Label>
                        <Input
                          type="date"
                          value={addReclamationDeliveryDate}
                          onChange={(e) => setAddReclamationDeliveryDate(e.target.value)}
                          className="mt-2"
                          disabled={addReclamationLoading}
                        />
                      </div>
                      <div>
                        <Label className="text-sm font-medium">Bäst-före-datum</Label>
                        <Input
                          type="date"
                          value={addReclamationExpiryDate}
                          onChange={(e) => setAddReclamationExpiryDate(e.target.value)}
                          className="mt-2"
                          disabled={addReclamationLoading}
                        />
                      </div>
                      <div>
                        <Label className="text-sm font-medium">Leveransnummer</Label>
                        <Input
                          placeholder="t.ex. 12345"
                          value={addReclamationDeliveryNumber}
                          onChange={(e) => setAddReclamationDeliveryNumber(e.target.value)}
                          className="mt-2"
                          disabled={addReclamationLoading}
                        />
                      </div>
                      <div>
                        <Label className="text-sm font-medium">Värde (SEK)</Label>
                        <Input
                          placeholder="t.ex. 150.00"
                          value={addReclamationAmount}
                          onChange={(e) => setAddReclamationAmount(e.target.value)}
                          className="mt-2"
                          disabled={addReclamationLoading}
                        />
                      </div>
                    </div>
                  )}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setAddReclamationOpen(false)}>
                    Avbryt
                  </Button>
                  <Button
                    onClick={addManualReclamation}
                    disabled={addReclamationLoading || !addReclamationFoundProduct}
                  >
                    {addReclamationLoading ? "Skapar..." : "Skapa reklamation"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
