import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CircleAlert as AlertCircle,
  ArrowUpDown,
  Building2,
  CircleCheck as CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Hash,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  Shield,
  Trash2,
  Upload,
  UserCog,
  Users,
  X,
} from "@/components/icons";
import { BarcodeScanButton } from "@/components/barcode-scan-button";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { exportTextAsCSV, parseCSVLine } from "@/lib/csv";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import {
  supabase,
  APP_USER_SAFE_SELECT,
  HIDEABLE_PAGES,
  type AppUser,
  type Store,
  type UserGroup,
  type UserGroupMember,
  type Forening,
  type Distrikt,
  logAudit,
  HIERARCHY_LABELS,
} from "@/lib/supabase";
import { checkBarcodeAvailable, hashPassword } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { GdprExport } from "@/components/gdpr-export";
import { ApiKeysManager } from "@/components/api-keys-manager";
import { useIsMobile } from "@/hooks/use-mobile";
import { Progress } from "@/components/ui/progress";
import { parseStoreWorkbook } from "@/lib/store-workbook-import";

const MIN_PW_LENGTH = 12;

export const Route = createFileRoute("/personal")({
  component: AccountsPage,
});

// Hierarchy power order — higher index = higher privilege
const HIERARCHY_ORDER: Record<string, number> = {
  admin: 5,
  distrikt: 2,
  chef: 1,
  anvandare: 0,
};

function hierarchyRank(level: string | null | undefined): number {
  return HIERARCHY_ORDER[level ?? "anvandare"] ?? 0;
}

function effectiveRank(user: AppUser | null | undefined): number {
  if (!user) return 0;
  if (user.hierarchy_level) return hierarchyRank(user.hierarchy_level);
  // Fallback: derive from role when hierarchy_level is not set
  if (user.role === "admin") return 5;
  if (user.role === "manager") return 1; // treat unset managers as chef-level
  return 0;
}

function hierarchyBadge(level: string | null | undefined) {
  const key = level ?? "anvandare";
  const label = HIERARCHY_LABELS[key] ?? key;
  if (key === "admin") return <Badge className="bg-destructive/10 text-destructive">{label}</Badge>;
  if (key === "distrikt") return <Badge className="bg-info/15 text-info">{label}</Badge>;
  if (key === "chef") return <Badge className="bg-warning/15 text-warning">{label}</Badge>;
  return <Badge variant="secondary">{label}</Badge>;
}

function hierarchyLevelToRole(level: string): "admin" | "manager" | "employee" {
  if (level === "admin") return "admin";
  if (level === "distrikt" || level === "chef") return "manager";
  return "employee";
}

function makeInternalUsername(displayName: string): string {
  const base =
    displayName
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "") || "user";
  return `${base}.${crypto.randomUUID()}`;
}

function makeRandomPassword(): string {
  return `${crypto.randomUUID()}${crypto.randomUUID()}`;
}

type UserWithStores = AppUser & { assignedStoreIds: string[] };
type SortDir = "asc" | "desc";

interface SortIconProps {
  field: string;
  current: string;
  dir: SortDir;
}

function SortIcon({ field, current, dir }: SortIconProps) {
  if (field !== current) return <ArrowUpDown className="ml-1 h-3 w-3 opacity-40" />;
  return dir === "asc" ? (
    <ChevronUp className="ml-1 h-3 w-3" />
  ) : (
    <ChevronDown className="ml-1 h-3 w-3" />
  );
}

// CSV Import result
type CsvImportResult = {
  success: number;
  updated: number;
  skipped: number;
  errors: string[];
};

// Store CSV row mapping (all 32 fields)
// "Butik / Enhet" is the primary display name; "Namn" is stored as namn2 (internal name)
const CSV_HEADERS: Record<string, keyof Store | null> = {
  Bolag: "bolag",
  Koncept: "koncept",
  Kommentar: "kommentar",
  "Butiks nr": "butiks_nr",
  Namn: "namn2",
  "Butik / Enhet": "name",
  Företag: "foretag",
  Enhet: "enhet",
  Organisationsnummer: "organisationsnummer",
  Franchise: null, // handled specially
  Gatuadress: "gatuadress",
  Postnr: "postnr",
  Postadress: "postadress",
  "Email-adress Butiks-/SM-chef": "email_sm_chef",
  "Butikschef (BC)": "butikschef",
  "Telefon butik": "telefon_butik",
  "BC Telefon": "bc_telefon",
  Mobil: "mobil",
  "Direktör Försäljning": "direktor_forsaljning",
  Försäljningschef: "forsaljningschef",
  Marknadsområde: "marknadsomrade",
  "Distriktschef (DC)": "distriktschef",
  Distrikt: "distrikt_namn",
  "K Ställe": "k_stalle",
  Namn2: "namn2",
  "Gamla butiksnummer": "gamla_butiksnummer",
  Säljplan: "saljplan",
  "Säk kval & Arbetsmiljö samordnare": "sak_kval_samordnare",
  "Säk, kval & Arbetsmiljö samordnare": "sak_kval_samordnare",
  Kommun: "kommun",
  "HR Generalist": "hr_generalist",
  Bemanningsspecialist: "bemanningsspecialist",
  "Site-ID": "site_id",
};

function AccountsPage() {
  const {
    user: currentUser,
    userStores: currentUserStores,
    loading: authLoading,
    activeStore,
    hasCheckedAuth,
  } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const [showBindIp, setShowBindIp] = useState(false);
  const [bindIpStore, setBindIpStore] = useState("");
  const [bindIpAddress, setBindIpAddress] = useState("");
  const [bindIpList, setBindIpList] = useState<
    { id: string; store_id: string; ip_address: string }[]
  >([]);

  const isAdmin = currentUser?.role === "admin";
  const isManager = currentUser?.role === "manager" || isAdmin;

  const [users, setUsers] = useState<UserWithStores[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);

  // Search & sort state
  const [userSearch, setUserSearch] = useState("");
  const [userSortField, setUserSortField] = useState<"display_name" | "role" | "created_at">(
    "display_name",
  );
  const [userSortDir, setUserSortDir] = useState<SortDir>("asc");
  const [storeSearch, setStoreSearch] = useState("");
  const [storeSortField, setStoreSortField] = useState<
    "name" | "bolag" | "distrikt_namn" | "butiks_nr" | "koncept"
  >("name");
  const [storeSortDir, setStoreSortDir] = useState<SortDir>("asc");
  const [groupSearch, setGroupSearch] = useState("");

  // User dialogs
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [editUser, setEditUser] = useState<
    (UserWithStores & { forening_id?: string | null; distrikt_id?: string | null }) | null
  >(null);
  const [deleteUser, setDeleteUser] = useState<AppUser | null>(null);
  const [newUser, setNewUser] = useState({
    username: "",
    password: "",
    display_name: "",
    role: "employee" as "admin" | "manager" | "employee",
    hierarchy_level: "anvandare" as string,
    employee_group: "",
    storeIds: [] as string[],
    pin: "",
    barcode: "",
    forening_id: "" as string,
    distrikt_id: "" as string,
  });
  const newUserIsAdmin = newUser.hierarchy_level === "admin";
  const [resetPw, setResetPw] = useState("");
  const [editPin, setEditPin] = useState("");
  const [editBarcode, setEditBarcode] = useState("");
  const [clearEditBarcode, setClearEditBarcode] = useState(false);
  const [editStoreSearch, setEditStoreSearch] = useState("");
  const [newStoreSearch, setNewStoreSearch] = useState("");

  // Store dialogs
  const [showCreateStore, setShowCreateStore] = useState(false);
  const [deleteStore, setDeleteStore] = useState<Store | null>(null);
  const [editStore, setEditStore] = useState<Store | null>(null);
  const [newStore, setNewStore] = useState({
    name: "",
    city: "",
    address: "",
    email: "",
    sap_site_id: "",
    butiks_nr: "",
    bolag: "",
    koncept: "",
    gatuadress: "",
    postnr: "",
    postadress: "",
    email_sm_chef: "",
    butikschef: "",
    telefon_butik: "",
    bc_telefon: "",
    mobil: "",
    kommun: "",
    direktor_forsaljning: "",
    forsaljningschef: "",
    marknadsomrade: "",
    distriktschef: "",
    distrikt_namn: "",
    k_stalle: "",
    namn2: "",
    gamla_butiksnummer: "",
    saljplan: "",
    franchise: false,
  });

  // XLSX import (stores)
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<CsvImportResult | null>(null);
  const [csvPreviewError, setCsvPreviewError] = useState<string | null>(null);

  // User CSV import/export
  const userCsvInputRef = useRef<HTMLInputElement>(null);
  const [userCsvImporting, setUserCsvImporting] = useState(false);
  const [userCsvResult, setUserCsvResult] = useState<{
    success: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  // Groups
  const [groups, setGroups] = useState<
    (UserGroup & { members?: (UserGroupMember & { user?: AppUser })[] })[]
  >([]);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroup, setNewGroup] = useState({ name: "", store_id: "", memberIds: [] as string[] });
  const [editGroup, setEditGroup] = useState<(UserGroup & { memberIds: string[] }) | null>(null);
  const [deleteGroup, setDeleteGroup] = useState<UserGroup | null>(null);
  const [groupMemberSearch, setGroupMemberSearch] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Bulk edit states for hidden pages
  const [showBulkEditHiddenPages, setShowBulkEditHiddenPages] = useState(false);
  const [bulkEditSelectedUsers, setBulkEditSelectedUsers] = useState<Set<string>>(new Set());
  const [bulkEditHiddenPages, setBulkEditHiddenPages] = useState<string[]>([]);
  const [bulkEditSearch, setBulkEditSearch] = useState("");

  // Bulk active/inactive store management
  const [selectedStoreIds, setSelectedStoreIds] = useState<Set<string>>(new Set());
  const [bulkStoreMode, setBulkStoreMode] = useState<"select" | "confirm-active">("select");
  const [storesToKeepActive, setStoresToKeepActive] = useState<Set<string>>(new Set());
  const { setStoreActive } = useAuth();

  useEffect(() => {
    if (authLoading && !hasCheckedAuth) return;
    if (!currentUser) return;
    if (!isManager) {
      navigate({ to: "/" });
      return;
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, authLoading, hasCheckedAuth]);

  const manageableStoreIds = isAdmin ? null : currentUserStores.map((s) => s.id);

  const newUserFilteredStores = useMemo(() => {
    const selectedSet = new Set(newUser.storeIds);
    const q = newStoreSearch.toLowerCase();
    return stores
      .filter((s) => {
        if (newUser.distrikt_id && s.distrikt_id !== newUser.distrikt_id) return false;
        if (!newUser.distrikt_id && newUser.forening_id && s.forening_id !== newUser.forening_id)
          return false;
        return (
          !q ||
          s.name.toLowerCase().includes(q) ||
          (s.butiks_nr && String(s.butiks_nr).includes(q)) ||
          (s.distrikt_namn && s.distrikt_namn.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const aChecked = selectedSet.has(a.id) ? 0 : 1;
        const bChecked = selectedSet.has(b.id) ? 0 : 1;
        return aChecked - bChecked || a.name.localeCompare(b.name, "sv");
      });
  }, [stores, newUser.storeIds, newUser.distrikt_id, newUser.forening_id, newStoreSearch]);

  const editUserFilteredStores = useMemo(() => {
    if (!editUser) return [];
    const selectedSet = new Set(editUser.assignedStoreIds);
    const q = editStoreSearch.toLowerCase();
    return stores
      .filter((s) => {
        if (editUser.distrikt_id && s.distrikt_id !== editUser.distrikt_id) return false;
        if (!editUser.distrikt_id && editUser.forening_id && s.forening_id !== editUser.forening_id)
          return false;
        return (
          !q ||
          s.name.toLowerCase().includes(q) ||
          (s.butiks_nr && String(s.butiks_nr).includes(q)) ||
          (s.distrikt_namn && s.distrikt_namn.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const aChecked = selectedSet.has(a.id) ? 0 : 1;
        const bChecked = selectedSet.has(b.id) ? 0 : 1;
        return aChecked - bChecked || a.name.localeCompare(b.name, "sv");
      });
  }, [stores, editUser, editStoreSearch]);

  async function load() {
    const managerStoreIds = currentUserStores.map((s) => s.id);
    const [usersRes, storesRes, userStoresRes] = await Promise.all([
      supabase.from("app_users").select(APP_USER_SAFE_SELECT).order("created_at"),
      isAdmin || managerStoreIds.length === 0
        ? supabase.from("stores").select("*").order("name")
        : supabase.from("stores").select("*").in("id", managerStoreIds).order("name"),
      supabase.from("user_stores").select("user_id, store_id"),
    ]);
    const rawUsers = (usersRes.data ?? []) as AppUser[];
    const storeAssignments = (userStoresRes.data ?? []) as { user_id: string; store_id: string }[];
    let usersWithStores: UserWithStores[] = rawUsers.map((u) => ({
      ...u,
      assignedStoreIds: storeAssignments.filter((a) => a.user_id === u.id).map((a) => a.store_id),
    }));
    if (!isAdmin) {
      const myStoreIds = currentUserStores.map((s) => s.id);
      usersWithStores = usersWithStores.filter(
        (u) =>
          u.assignedStoreIds.some((sid) => myStoreIds.includes(sid)) || u.id === currentUser?.id,
      );
    }
    setUsers(usersWithStores);
    setStores((storesRes.data ?? []) as Store[]);
    setLoading(false);
    loadGroups();
    loadStoreIps();
  }

  async function fetchUsers() {
    const [usersRes, userStoresRes] = await Promise.all([
      supabase.from("app_users").select(APP_USER_SAFE_SELECT).order("created_at"),
      supabase.from("user_stores").select("user_id, store_id"),
    ]);
    const rawUsers = (usersRes.data ?? []) as AppUser[];
    const storeAssignments = (userStoresRes.data ?? []) as { user_id: string; store_id: string }[];
    let mapped: UserWithStores[] = rawUsers.map((u) => ({
      ...u,
      assignedStoreIds: storeAssignments.filter((a) => a.user_id === u.id).map((a) => a.store_id),
    }));
    if (!isAdmin) {
      const myStoreIds = currentUserStores.map((s) => s.id);
      mapped = mapped.filter(
        (u) =>
          u.assignedStoreIds.some((sid) => myStoreIds.includes(sid)) || u.id === currentUser?.id,
      );
    }
    setUsers(mapped);
  }

  async function loadStoreIps() {
    const { data } = await supabase
      .from("store_ips")
      .select("id, store_id, ip_address")
      .order("ip_address");
    setBindIpList((data ?? []) as { id: string; store_id: string; ip_address: string }[]);
  }

  const USER_CSV_HEADERS = [
    "Användarnamn",
    "Visningsnamn",
    "Lösenord",
    "Hierarkinivå",
    "Anställningsgrupp",
    "Streckkod",
    "Butiksnummer (kommaseparerat)",
    "PIN-kod",
  ];
  const USER_CSV_INSTRUCTIONS = `# INSTRUKTIONER (dessa rader ignoreras vid import)
# Kolumner: Användarnamn;Visningsnamn;Lösenord;Hierarkinivå;Anställningsgrupp;Streckkod;Butiksnummer (kommaseparerat);PIN-kod
#
# Hierarkinivå: admin | hk | forening | distrikt | chef | anvandare
# Admin: användarnamn och lösenord (minst 12 tecken) krävs.
# Övriga användare: användarnamn/lösenord är valfria; ange PIN-kod eller streckkod.
# Butiksnummer: ett eller flera butiksnummer separerade med komma — t.ex. 1234,5678
#
# Exempel:
# ;Anna Svensson;;chef;Kassa;9876543210;1234;
`;

  function downloadUserCsvTemplate() {
    const row = ["", "Anna Svensson", "", "chef", "Kassa", "9876543210", "1234", ""];
    const csv =
      USER_CSV_INSTRUCTIONS +
      USER_CSV_HEADERS.join(";") +
      "\n" +
      row.map((v) => `"${v}"`).join(";");
    exportTextAsCSV(csv, "anvandare-mall.csv");
  }

  function exportUsersCsv() {
    const rows = [
      USER_CSV_HEADERS,
      ...users.map((u) => [
        u.username,
        u.display_name,
        "", // Non-admin accounts do not use password login.
        u.hierarchy_level ?? "anvandare",
        u.employee_group ?? "",
        "",
        stores
          .filter((s) => u.assignedStoreIds.includes(s.id))
          .map((s) => s.butiks_nr ?? "")
          .filter(Boolean)
          .join(","),
        "",
      ]),
    ];
    const csv =
      USER_CSV_INSTRUCTIONS +
      rows
        .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";"))
        .join("\n");
    exportTextAsCSV(csv, `anvandare-export-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  async function importUsersCsv(file: File) {
    setUserCsvImporting(true);
    setUserCsvResult(null);
    const text = await file.text();
    const cleaned = text.startsWith("\ufeff") ? text.slice(1) : text;
    const lines = cleaned.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
    if (lines.length < 2) {
      setUserCsvImporting(false);
      return;
    }

    const sep = lines[0].includes(";") ? ";" : ",";
    // Skip header row
    const dataLines = lines.slice(1);
    let success = 0,
      skipped = 0;
    const errors: string[] = [];

    for (const line of dataLines) {
      const cols = parseCSVLine(line, sep).map((c) => c.trim());
      const [
        username,
        displayName,
        password,
        hierarchyLevel,
        employeeGroup,
        barcode,
        butiksnummer,
        pin,
      ] = cols;
      const level = hierarchyLevel?.trim() || "anvandare";
      const isAdminAccount = level === "admin";
      if (!displayName?.trim()) {
        skipped++;
        continue;
      }

      if (isAdminAccount && (!username?.trim() || !password?.trim())) {
        errors.push(`${displayName}: Administratörer måste ha användarnamn och lösenord.`);
        skipped++;
        continue;
      }
      if (isAdminAccount && password.trim().length < MIN_PW_LENGTH) {
        errors.push(`${username}: Lösenordet måste vara minst ${MIN_PW_LENGTH} tecken.`);
        skipped++;
        continue;
      }
      const normalizedPin = pin?.trim() ?? "";
      if (!isAdminAccount && normalizedPin && !/^\d{4,8}$/.test(normalizedPin)) {
        errors.push(`${displayName}: PIN-koden måste bestå av 4–8 siffror.`);
        skipped++;
        continue;
      }
      if (!isAdminAccount && normalizedPin.length < 4 && !barcode?.trim()) {
        errors.push(`${displayName}: Ange en PIN-kod på minst fyra siffror eller en streckkod.`);
        skipped++;
        continue;
      }

      const resolvedUsername = username?.trim()
        ? username.toLowerCase().trim()
        : makeInternalUsername(displayName);
      const { data: existing } = await supabase
        .from("app_users")
        .select("id")
        .eq("username", resolvedUsername)
        .maybeSingle();
      if (existing) {
        errors.push(`${resolvedUsername}: Användarnamnet finns redan`);
        skipped++;
        continue;
      }

      const hash = await hashPassword(
        isAdminAccount ? password.trim() : makeRandomPassword(),
      ).catch(() => null);
      if (!hash) {
        errors.push(`${displayName}: Kunde inte skapa lösenordshash.`);
        skipped++;
        continue;
      }
      const pinHash =
        normalizedPin.length >= 4
          ? await hashPassword(normalizedPin, true).catch(() => null)
          : null;
      if (normalizedPin.length >= 4 && !pinHash) {
        errors.push(`${displayName}: Kunde inte skapa PIN-kod.`);
        skipped++;
        continue;
      }
      const role = hierarchyLevelToRole(level);

      const { data: created, error: createError } = await supabase
        .from("app_users")
        .insert({
          username: resolvedUsername,
          password_hash: hash,
          display_name: displayName.trim(),
          role,
          hierarchy_level: level,
          employee_group: employeeGroup?.trim() ?? "",
          must_change_password: isAdminAccount,
          barcode_id: barcode?.trim() || null,
          ...(pinHash ? { quick_pin_hash: pinHash } : {}),
        })
        .select("id")
        .maybeSingle();

      if (created?.id) {
        // Assign stores by butiks_nr
        if (butiksnummer?.trim()) {
          const nrs = butiksnummer
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          const matchedStores = stores.filter(
            (s) => s.butiks_nr && nrs.includes(String(s.butiks_nr)),
          );
          if (matchedStores.length > 0)
            await syncUserStores(
              created.id,
              matchedStores.map((s) => s.id),
            );
        }
        logAudit(currentUser?.id ?? null, "user.import", "app_users", created.id, {
          username: resolvedUsername,
        });
        success++;
      } else {
        errors.push(`${resolvedUsername}: ${createError?.message ?? "Kunde inte skapa kontot."}`);
        skipped++;
      }
    }

    setUserCsvResult({ success, skipped, errors });
    setUserCsvImporting(false);
    await fetchUsers();
  }

  function toggleStoreSelection(storeId: string, selected: string[], set: (ids: string[]) => void) {
    if (selected.includes(storeId)) set(selected.filter((id) => id !== storeId));
    else set([...selected, storeId]);
  }

  async function syncUserStores(userId: string, storeIds: string[]) {
    const allowedIds = isAdmin
      ? storeIds
      : storeIds.filter((sid) => manageableStoreIds?.includes(sid));
    await supabase.from("user_stores").delete().eq("user_id", userId);
    if (allowedIds.length > 0) {
      await supabase
        .from("user_stores")
        .insert(
          allowedIds.map((sid, i) => ({ user_id: userId, store_id: sid, is_primary: i === 0 })),
        );
    }
    await supabase
      .from("app_users")
      .update({ store_id: allowedIds[0] ?? null })
      .eq("id", userId);
  }

  // Derives forening/distrikt memberships from the user's assigned stores and upserts them.
  // Existing memberships for OTHER foreningar/distrikt are preserved (additive, not destructive).
  async function syncUserHierarchyFromStores(userId: string, storeIds: string[]) {
    const linkedStores = stores.filter((s) => storeIds.includes(s.id));
    const foreningIds = [
      ...new Set(linkedStores.map((s) => s.forening_id).filter(Boolean) as string[]),
    ];
    const distriktIds = [
      ...new Set(linkedStores.map((s) => s.distrikt_id).filter(Boolean) as string[]),
    ];
    if (foreningIds.length > 0) {
      await supabase.from("user_foreningar").upsert(
        foreningIds.map((fid, i) => ({ user_id: userId, forening_id: fid, is_primary: i === 0 })),
        { onConflict: "user_id,forening_id" },
      );
      await supabase.from("app_users").update({ forening_id: foreningIds[0] }).eq("id", userId);
    }
    if (distriktIds.length > 0) {
      await supabase.from("user_distrikt").upsert(
        distriktIds.map((did, i) => ({ user_id: userId, distrikt_id: did, is_primary: i === 0 })),
        { onConflict: "user_id,distrikt_id" },
      );
      await supabase.from("app_users").update({ distrikt_id: distriktIds[0] }).eq("id", userId);
    }
  }

  const createUser = async () => {
    setError("");
    if (!newUser.display_name.trim()) {
      setError("Ange ett visningsnamn.");
      return;
    }
    if (newUserIsAdmin && (!newUser.username.trim() || !newUser.password)) {
      setError("Administratörer måste ha användarnamn och lösenord.");
      return;
    }
    if (newUserIsAdmin && newUser.password.length < MIN_PW_LENGTH) {
      setError(`Lösenordet måste vara minst ${MIN_PW_LENGTH} tecken.`);
      return;
    }
    if (!newUserIsAdmin && newUser.pin.length < 4 && !newUser.barcode.trim()) {
      setError("Ange en PIN-kod på minst fyra siffror eller registrera en streckkod.");
      return;
    }
    // Privilege escalation guard: cannot create users with HIGHER hierarchy than self
    const isUnrestricted = effectiveRank(currentUser) >= 4;
    if (!isUnrestricted) {
      const myRank = effectiveRank(currentUser);
      const targetRank = hierarchyRank(newUser.hierarchy_level);
      if (targetRank > myRank) {
        setError("Du kan inte skapa användare med högre hierarkinivå än dig själv.");
        return;
      }
    }
    setSaving(true);
    const username = newUserIsAdmin
      ? newUser.username.toLowerCase().trim()
      : makeInternalUsername(newUser.display_name);
    if (newUserIsAdmin) {
      const { data: existing, error: existingError } = await supabase
        .from("app_users")
        .select("id")
        .eq("username", username)
        .maybeSingle();
      if (existingError) {
        console.error("Could not verify username availability:", existingError);
        setError("Användarnamnet kunde inte kontrolleras. Försök igen.");
        setSaving(false);
        return;
      }
      if (existing) {
        setError("Användarnamnet är redan taget.");
        setSaving(false);
        return;
      }
    }
    const hash = await hashPassword(newUserIsAdmin ? newUser.password : makeRandomPassword()).catch(
      () => null,
    );
    if (!hash) {
      setError("Kunde inte skapa inloggningsuppgifter. Försök igen.");
      setSaving(false);
      return;
    }
    const derivedRole = hierarchyLevelToRole(newUser.hierarchy_level);
    const safeRole = !isUnrestricted && derivedRole === "admin" ? "employee" : derivedRole;
    const safeStoreIds = isUnrestricted
      ? newUser.storeIds
      : newUser.storeIds.filter((sid) => manageableStoreIds?.includes(sid));
    let pinHash: string | null = null;
    if (newUser.pin.length >= 4) {
      pinHash = await hashPassword(newUser.pin, true).catch(() => null);
      if (!pinHash) {
        setError("Kunde inte skapa PIN-kod. Försök igen.");
        setSaving(false);
        return;
      }
    }
    if (newUser.barcode.trim()) {
      let available = false;
      try {
        available = await checkBarcodeAvailable(newUser.barcode.trim(), undefined, safeStoreIds);
      } catch (error) {
        console.error("Barcode availability check failed:", error);
        setError("Streckkoden kunde inte verifieras. Försök igen.");
        setSaving(false);
        return;
      }
      if (!available) {
        setError("Streckkoden är redan registrerad på en annan användare.");
        setSaving(false);
        return;
      }
    }
    const { data: created, error: createError } = await supabase
      .from("app_users")
      .insert({
        username,
        password_hash: hash,
        display_name: newUser.display_name.trim(),
        role: safeRole,
        hierarchy_level: newUser.hierarchy_level || "anvandare",
        employee_group: newUser.employee_group.trim(),
        store_id: safeStoreIds[0] ?? null,
        must_change_password: newUserIsAdmin,
        forening_id: newUser.forening_id || null,
        distrikt_id: newUser.distrikt_id || null,
        ...(pinHash ? { quick_pin_hash: pinHash } : {}),
        ...(newUser.barcode.trim() ? { barcode_id: newUser.barcode.trim() } : {}),
      })
      .select("id")
      .maybeSingle();
    if (createError || !created?.id) {
      console.error("Could not create user:", createError);
      setError(createError?.message ?? "Kunde inte skapa kontot. Försök igen.");
      setSaving(false);
      return;
    }
    await syncUserStores(created.id, safeStoreIds);
    await syncUserHierarchyFromStores(created.id, safeStoreIds);
    logAudit(currentUser?.id ?? null, "user.create", "app_users", created.id, {
      username,
    });
    await fetchUsers();
    setSaving(false);
    setShowCreateUser(false);
    setNewUser({
      username: "",
      password: "",
      display_name: "",
      role: "employee",
      hierarchy_level: "anvandare",
      employee_group: "",
      storeIds: [],
      pin: "",
      barcode: "",
      forening_id: "",
      distrikt_id: "",
    });
    setNewStoreSearch("");
  };

  const updateUser = async () => {
    if (!editUser) return;
    const targetRole = hierarchyLevelToRole(editUser.hierarchy_level ?? "anvandare");
    const originalUser = users.find((user) => user.id === editUser.id);
    const isBecomingAdmin = targetRole === "admin" && originalUser?.role !== "admin";
    if (isBecomingAdmin && !resetPw) {
      setError("Ange ett lösenord när du gör ett konto till administratör.");
      return;
    }
    if (targetRole === "admin" && resetPw && resetPw.length < MIN_PW_LENGTH) {
      setError(`Nytt lösenord måste vara minst ${MIN_PW_LENGTH} tecken.`);
      return;
    }
    if (editPin && editPin.length > 0 && editPin.length < 4) {
      setError("PIN måste vara minst 4 siffror.");
      return;
    }
    const isUnrestricted = effectiveRank(currentUser) >= 4;
    if (!isUnrestricted) {
      const myStoreIds = currentUserStores.map((s) => s.id);
      const sharesStore =
        editUser.assignedStoreIds.some((sid) => myStoreIds.includes(sid)) ||
        editUser.id === currentUser?.id;
      if (!sharesStore) {
        setError("Du har inte behörighet att redigera denna användare.");
        return;
      }
      // Cannot edit users ABOVE self in hierarchy
      const myRank = effectiveRank(currentUser);
      const targetOriginal = users.find((u) => u.id === editUser.id);
      if (targetOriginal && hierarchyRank(targetOriginal.hierarchy_level) > myRank) {
        setError("Du kan inte redigera användare med högre hierarkinivå än dig själv.");
        return;
      }
      // Cannot escalate target ABOVE own level
      if (hierarchyRank(editUser.hierarchy_level) > myRank) {
        setError("Du kan inte sätta en hierarkinivå som är högre än din egen.");
        return;
      }
    }
    setSaving(true);
    let passwordHash: string | null = null;
    if (targetRole === "admin" && resetPw.length >= MIN_PW_LENGTH) {
      passwordHash = await hashPassword(resetPw).catch(() => null);
      if (!passwordHash) {
        setError("Kunde inte skapa lösenordshash. Försök igen.");
        setSaving(false);
        return;
      }
    }
    if (editBarcode.trim()) {
      let available = false;
      try {
        available = await checkBarcodeAvailable(
          editBarcode.trim(),
          editUser.id,
          editUser.assignedStoreIds,
        );
      } catch (error) {
        console.error("Barcode availability check failed:", error);
        setError("Streckkoden kunde inte verifieras. Försök igen.");
        setSaving(false);
        return;
      }
      if (!available) {
        setError("Streckkoden är redan registrerad på en annan användare.");
        setSaving(false);
        return;
      }
    }
    const updates: Record<string, unknown> = {
      display_name: editUser.display_name.trim(),
      role: targetRole,
      hierarchy_level: editUser.hierarchy_level ?? "anvandare",
      role_manually_set: true,
      employee_group: (editUser.employee_group ?? "").trim(),
      store_id: editUser.assignedStoreIds[0] ?? null,
      forening_id: editUser.forening_id ?? null,
      distrikt_id: editUser.distrikt_id ?? null,
      must_change_password:
        targetRole !== "admin"
          ? false
          : isBecomingAdmin || Boolean(passwordHash) || editUser.must_change_password,
      ...(passwordHash ? { password_hash: passwordHash } : {}),
      ...(isAdmin ? { hidden_pages: editUser.hidden_pages ?? [] } : {}),
    };
    if (editBarcode.trim()) updates.barcode_id = editBarcode.trim();
    else if (clearEditBarcode) updates.barcode_id = null;
    await supabase.from("app_users").update(updates).eq("id", editUser.id);
    await syncUserStores(editUser.id, editUser.assignedStoreIds);
    await syncUserHierarchyFromStores(editUser.id, editUser.assignedStoreIds);
    if (editPin.length >= 4) {
      const pinHash = await hashPassword(editPin, true).catch(() => null);
      await supabase.from("app_users").update({ quick_pin_hash: pinHash }).eq("id", editUser.id);
    } else if (editPin === "clear") {
      await supabase.from("app_users").update({ quick_pin_hash: null }).eq("id", editUser.id);
    }
    logAudit(currentUser?.id ?? null, "user.edit", "app_users", editUser.id, {});
    await fetchUsers();
    setSaving(false);
    setEditUser(null);
    setResetPw("");
    setEditPin("");
    setEditBarcode("");
    setError("");
  };

  const toggleUserActive = async (id: string, current: boolean) => {
    await supabase.from("app_users").update({ is_active: !current }).eq("id", id);
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, is_active: !current } : u)));
  };

  const confirmDeleteUser = async () => {
    if (!deleteUser) return;
    if (!isAdmin) {
      const myStoreIds = currentUserStores.map((s) => s.id);
      const target = users.find((u) => u.id === deleteUser.id);
      const sharesStore = target?.assignedStoreIds.some((sid) => myStoreIds.includes(sid));
      if (!sharesStore) {
        setSaving(false);
        setDeleteUser(null);
        return;
      }
    }
    setSaving(true);
    await supabase.from("app_users").delete().eq("id", deleteUser.id);
    logAudit(currentUser?.id ?? null, "user.delete", "app_users", deleteUser.id, {
      username: deleteUser.username,
    });
    await fetchUsers();
    setSaving(false);
    setDeleteUser(null);
  };

  const createStore = async () => {
    setError("");
    if (!newStore.name.trim()) {
      setError("Butiksnamn är obligatoriskt.");
      return;
    }
    setSaving(true);
    const { data: created } = await supabase
      .from("stores")
      .insert({
        name: newStore.name.trim(),
        city: newStore.city.trim(),
        address: newStore.address.trim(),
        email: newStore.email.trim(),
        sap_site_id: newStore.sap_site_id.trim() || null,
        butiks_nr: newStore.butiks_nr.trim() || null,
        bolag: newStore.bolag.trim() || null,
        koncept: newStore.koncept?.trim() || null,
        gatuadress: newStore.gatuadress?.trim() || null,
        postnr: newStore.postnr?.trim() || null,
        postadress: newStore.postadress?.trim() || null,
        email_sm_chef: newStore.email_sm_chef?.trim() || null,
        butikschef: newStore.butikschef?.trim() || null,
        telefon_butik: newStore.telefon_butik?.trim() || null,
        bc_telefon: newStore.bc_telefon?.trim() || null,
        mobil: newStore.mobil?.trim() || null,
        kommun: newStore.kommun?.trim() || null,
        direktor_forsaljning: newStore.direktor_forsaljning?.trim() || null,
        forsaljningschef: newStore.forsaljningschef?.trim() || null,
        marknadsomrade: newStore.marknadsomrade?.trim() || null,
        distriktschef: newStore.distriktschef?.trim() || null,
        distrikt_namn: newStore.distrikt_namn?.trim() || null,
        k_stalle: newStore.k_stalle?.trim() || null,
        namn2: newStore.namn2?.trim() || null,
        gamla_butiksnummer: newStore.gamla_butiksnummer?.trim() || null,
        saljplan: newStore.saljplan?.trim() || null,
        franchise: newStore.franchise ?? false,
      })
      .select("id")
      .maybeSingle();
    logAudit(currentUser?.id ?? null, "store.create", "stores", created?.id ?? null, {
      name: newStore.name,
    });
    const { data } = await supabase.from("stores").select("*").order("name");
    setStores((data ?? []) as Store[]);
    setSaving(false);
    setShowCreateStore(false);
    setNewStore({
      name: "",
      city: "",
      address: "",
      email: "",
      sap_site_id: "",
      butiks_nr: "",
      bolag: "",
      koncept: "",
      gatuadress: "",
      postnr: "",
      postadress: "",
      email_sm_chef: "",
      butikschef: "",
      telefon_butik: "",
      bc_telefon: "",
      mobil: "",
      kommun: "",
      direktor_forsaljning: "",
      forsaljningschef: "",
      marknadsomrade: "",
      distriktschef: "",
      distrikt_namn: "",
      k_stalle: "",
      namn2: "",
      gamla_butiksnummer: "",
      saljplan: "",
      franchise: false,
    });
  };

  const updateStore = async () => {
    if (!editStore) return;
    setError("");
    if (!editStore.name.trim()) {
      setError("Butiksnamn är obligatoriskt.");
      return;
    }
    setSaving(true);
    await supabase
      .from("stores")
      .update({
        name: editStore.name.trim(),
        city: editStore.city?.trim() ?? "",
        address: editStore.address?.trim() ?? "",
        email: editStore.email?.trim() ?? "",
        sap_site_id: editStore.sap_site_id?.trim() || null,
        butiks_nr: editStore.butiks_nr?.trim() || null,
        bolag: editStore.bolag?.trim() || null,
        koncept: editStore.koncept?.trim() || null,
        gatuadress: editStore.gatuadress?.trim() || null,
        postnr: editStore.postnr?.trim() || null,
        postadress: editStore.postadress?.trim() || null,
        email_sm_chef: editStore.email_sm_chef?.trim() || null,
        butikschef: editStore.butikschef?.trim() || null,
        telefon_butik: editStore.telefon_butik?.trim() || null,
        bc_telefon: editStore.bc_telefon?.trim() || null,
        mobil: editStore.mobil?.trim() || null,
        kommun: editStore.kommun?.trim() || null,
        direktor_forsaljning: editStore.direktor_forsaljning?.trim() || null,
        forsaljningschef: editStore.forsaljningschef?.trim() || null,
        marknadsomrade: editStore.marknadsomrade?.trim() || null,
        distriktschef: editStore.distriktschef?.trim() || null,
        distrikt_namn: editStore.distrikt_namn?.trim() || null,
        k_stalle: editStore.k_stalle?.trim() || null,
        namn2: editStore.namn2?.trim() || null,
        gamla_butiksnummer: editStore.gamla_butiksnummer?.trim() || null,
        saljplan: editStore.saljplan?.trim() || null,
        site_id: editStore.site_id?.trim() || null,
        franchise: editStore.franchise ?? false,
      })
      .eq("id", editStore.id);
    logAudit(currentUser?.id ?? null, "store.edit", "stores", editStore.id, {
      name: editStore.name,
    });
    const { data } = await supabase.from("stores").select("*").order("name");
    setStores((data ?? []) as Store[]);
    setSaving(false);
    setEditStore(null);
    setError("");
  };

  const confirmDeleteStore = async () => {
    if (!deleteStore) return;
    setSaving(true);
    await supabase.from("user_groups").update({ store_id: null }).eq("store_id", deleteStore.id);
    await supabase.from("stores").delete().eq("id", deleteStore.id);
    logAudit(currentUser?.id ?? null, "store.delete", "stores", deleteStore.id, {
      name: deleteStore.name,
    });
    setStores((prev) => prev.filter((s) => s.id !== deleteStore.id));
    setDeleteStore(null);
    setSaving(false);
  };

  // --- XLSX Store Directory Import ---
  const handleStoreFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvPreviewError(null);
    setCsvResult(null);
    setCsvImporting(true);

    try {
      const buf = await file.arrayBuffer();
      const { rows, headers, error: parseError } = parseStoreWorkbook(buf);

      if (parseError) {
        setCsvPreviewError(parseError);
        setCsvImporting(false);
        if (csvInputRef.current) csvInputRef.current.value = "";
        return;
      }

      if (rows.length === 0) {
        setCsvPreviewError("Filen innehåller inga giltiga datarader.");
        setCsvImporting(false);
        if (csvInputRef.current) csvInputRef.current.value = "";
        return;
      }

      const result: CsvImportResult & { updated: number } = {
        success: 0,
        updated: 0,
        skipped: 0,
        errors: [],
      };

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rowNum = i + 2; // +2 because 1-indexed and row 1 is header

        // Primary name from "Butik / Enhet", fallback to "Namn"
        const siteId = row["Site-ID"]?.trim();
        const butikNr = row["Butiks nr"]?.trim();
        const displayName = row["Butik / Enhet"]?.trim() || row["Namn"]?.trim();

        // Only columns present in the workbook are updated; blank cells clear existing values.
        const payload: Record<string, unknown> = {};
        for (const [csvKey, dbKey] of Object.entries(CSV_HEADERS)) {
          if (dbKey === null || !headers.includes(csvKey)) continue;
          if (dbKey === "namn2" && csvKey === "Namn" && headers.includes("Namn2")) continue;
          payload[dbKey] = row[csvKey]?.trim() || null;
        }

        if (displayName) payload.name = displayName;
        const franchiseVal = row["Franchise"]?.trim().toLowerCase();
        if (headers.includes("Franchise"))
          payload.franchise =
            franchiseVal === "ja" ||
            franchiseVal === "yes" ||
            franchiseVal === "true" ||
            franchiseVal === "1";
        if (headers.includes("Site-ID")) {
          payload.site_id = siteId || null;
          payload.sap_site_id = siteId || null;
        }

        try {
          if (!displayName && !butikNr) {
            result.skipped++;
            continue;
          }

          let existing: { id: string } | null = null;
          if (butikNr) {
            const { data, error } = await supabase
              .from("stores")
              .select("id")
              .eq("butiks_nr", butikNr)
              .maybeSingle();
            if (error) throw error;
            existing = data;
          } else {
            const { data, error } = await supabase
              .from("stores")
              .select("id")
              .eq("name", displayName!)
              .maybeSingle();
            if (error) throw error;
            existing = data;
          }

          if (existing) {
            const { error } = await supabase
              .from("stores")
              .update({
                ...payload,
                ...(headers.includes("Butiks nr") ? { butiks_nr: butikNr || null } : {}),
              })
              .eq("id", existing.id);
            if (error) throw error;
            result.updated++;
            continue;
          }

          if (!displayName) {
            result.errors.push(`Rad ${rowNum}: Saknar butiksnamn för en ny butik.`);
            result.skipped++;
            continue;
          }

          const { error: insertError } = await supabase
            .from("stores")
            .insert({ ...payload, ...(butikNr ? { butiks_nr: butikNr } : {}) });
          if (insertError) throw insertError;
          result.success++;
        } catch (err) {
          const message = err instanceof Error ? err.message : "Okänt fel.";
          result.errors.push(`Rad ${rowNum}${displayName ? ` (${displayName})` : ""}: ${message}`);
          result.skipped++;
        }
      }

      setCsvResult(result);
      // Refresh stores list
      const { data } = await supabase.from("stores").select("*").order("name");
      setStores((data ?? []) as Store[]);
    } catch (error) {
      console.error("Could not import store workbook:", error);
      setCsvPreviewError("Kunde inte läsa filen. Kontrollera att det är en giltig Excel-fil.");
    } finally {
      setCsvImporting(false);
      if (csvInputRef.current) csvInputRef.current.value = "";
    }
  };

  // --- Groups ---
  async function loadGroups() {
    const { data } = await supabase
      .from("user_groups")
      .select("*, members:user_group_members(*, user:app_users(id, display_name, username))")
      .order("name");
    const allGroups = (data ?? []) as typeof groups;
    if (isAdmin) {
      setGroups(allGroups);
    } else {
      const myStoreIds = currentUserStores.map((s) => s.id);
      setGroups(allGroups.filter((g) => g.store_id == null || myStoreIds.includes(g.store_id)));
    }
  }

  async function createGroup() {
    setError("");
    if (!newGroup.name.trim()) {
      setError("Gruppnamn obligatoriskt.");
      return;
    }
    if (!isAdmin && newGroup.store_id && !manageableStoreIds?.includes(newGroup.store_id)) {
      setError("Du kan bara skapa grupper i dina egna butiker.");
      return;
    }
    if (!isAdmin && !newGroup.store_id) {
      setError("Välj vilken butik gruppen tillhör.");
      return;
    }
    setSaving(true);
    const { data: created } = await supabase
      .from("user_groups")
      .insert({
        name: newGroup.name.trim(),
        store_id: newGroup.store_id || null,
      })
      .select("id")
      .maybeSingle();
    if (created?.id && newGroup.memberIds.length > 0) {
      await supabase
        .from("user_group_members")
        .insert(newGroup.memberIds.map((uid) => ({ group_id: created.id, user_id: uid })));
    }
    logAudit(currentUser?.id ?? null, "group.create", "user_groups", created?.id ?? null, {
      name: newGroup.name,
    });
    await loadGroups();
    setSaving(false);
    setShowCreateGroup(false);
    setNewGroup({ name: "", store_id: "", memberIds: [] });
  }

  async function saveEditGroup() {
    if (!editGroup) return;
    if (!isAdmin && editGroup.store_id && !manageableStoreIds?.includes(editGroup.store_id)) {
      setError("Du har inte behörighet att redigera denna grupp.");
      return;
    }
    setSaving(true);
    await supabase.from("user_groups").update({ name: editGroup.name }).eq("id", editGroup.id);
    await supabase.from("user_group_members").delete().eq("group_id", editGroup.id);
    if (editGroup.memberIds.length > 0) {
      await supabase
        .from("user_group_members")
        .insert(editGroup.memberIds.map((uid) => ({ group_id: editGroup.id, user_id: uid })));
    }
    logAudit(currentUser?.id ?? null, "group.edit", "user_groups", editGroup.id, {});
    await loadGroups();
    setSaving(false);
    setEditGroup(null);
  }

  async function confirmDeleteGroup() {
    if (!deleteGroup) return;
    if (!isAdmin && deleteGroup.store_id && !manageableStoreIds?.includes(deleteGroup.store_id))
      return;
    await supabase.from("user_groups").delete().eq("id", deleteGroup.id);
    logAudit(currentUser?.id ?? null, "group.delete", "user_groups", deleteGroup.id, {
      name: deleteGroup.name,
    });
    setGroups((prev) => prev.filter((g) => g.id !== deleteGroup.id));
    setDeleteGroup(null);
  }

  // Sort helpers
  function toggleSort<T extends string>(
    field: T,
    current: T,
    dir: SortDir,
    setField: (f: T) => void,
    setDir: (d: SortDir) => void,
  ) {
    if (current === field) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setField(field);
      setDir("asc");
    }
  }

  // Filtered & sorted users
  const filteredUsers = useMemo(() => {
    let list = users.filter((u) => u.display_name !== "Gallrad användare");
    if (userSearch.trim()) {
      const q = userSearch.toLowerCase();
      list = list.filter(
        (u) => u.display_name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q),
      );
    }
    list = [...list].sort((a, b) => {
      let av = "",
        bv = "";
      if (userSortField === "display_name") {
        av = a.display_name;
        bv = b.display_name;
      } else if (userSortField === "role") {
        av = a.role;
        bv = b.role;
      } else if (userSortField === "created_at") {
        av = a.created_at;
        bv = b.created_at;
      }
      const cmp = av.localeCompare(bv, "sv");
      return userSortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [users, userSearch, userSortField, userSortDir]);

  // Filtered & sorted stores
  const filteredStores = useMemo(() => {
    let list = [...stores];
    if (storeSearch.trim()) {
      const q = storeSearch.toLowerCase();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.bolag?.toLowerCase().includes(q) ||
          s.butiks_nr?.includes(q) ||
          s.distrikt_namn?.toLowerCase().includes(q) ||
          s.city?.toLowerCase().includes(q) ||
          s.butikschef?.toLowerCase().includes(q) ||
          s.kommun?.toLowerCase().includes(q),
      );
    }
    list = list.sort((a, b) => {
      let av = "",
        bv = "";
      if (storeSortField === "name") {
        av = a.name;
        bv = b.name;
      } else if (storeSortField === "bolag") {
        av = a.bolag ?? "";
        bv = b.bolag ?? "";
      } else if (storeSortField === "distrikt_namn") {
        av = a.distrikt_namn ?? "";
        bv = b.distrikt_namn ?? "";
      } else if (storeSortField === "butiks_nr") {
        av = a.butiks_nr ?? "";
        bv = b.butiks_nr ?? "";
      } else if (storeSortField === "koncept") {
        av = a.koncept ?? "";
        bv = b.koncept ?? "";
      }
      const cmp = av.localeCompare(bv, "sv");
      return storeSortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [stores, storeSearch, storeSortField, storeSortDir]);

  // Filtered groups
  const filteredGroups = useMemo(() => {
    if (!groupSearch.trim()) return groups;
    const q = groupSearch.toLowerCase();
    return groups.filter((g) => g.name.toLowerCase().includes(q));
  }, [groups, groupSearch]);

  if (!isManager) return null;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-8 md:py-10">
      <PageHeader
        title="Administration"
        description={
          isAdmin
            ? "Hantera användarkonton, butiker och grupper."
            : "Hantera personal och grupper i dina butiker."
        }
      />

      <Tabs defaultValue="users" className="mt-6">
        <TabsList className="h-auto min-h-[var(--touch-target-height-sm)] flex-wrap justify-start gap-1 rounded-full bg-muted/60 p-1">
          <TabsTrigger
            value="users"
            className="rounded-full px-4 text-sm data-[state=active]:bg-coop-gray-100 data-[state=active]:shadow-sm"
          >
            Användare
          </TabsTrigger>
          <TabsTrigger
            value="stores"
            className="rounded-full px-4 text-sm data-[state=active]:bg-coop-gray-100 data-[state=active]:shadow-sm"
          >
            Butiker
          </TabsTrigger>
          <TabsTrigger
            value="groups"
            className="rounded-full px-4 text-sm data-[state=active]:bg-coop-gray-100 data-[state=active]:shadow-sm"
          >
            Grupper
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger
              value="gdpr"
              className="rounded-full px-4 text-sm data-[state=active]:bg-coop-gray-100 data-[state=active]:shadow-sm"
            >
              <Shield className="mr-1.5 h-3.5 w-3.5" /> GDPR
            </TabsTrigger>
          )}
          {isManager && (
            <TabsTrigger
              value="admin"
              className="rounded-full px-4 text-sm data-[state=active]:bg-coop-gray-100 data-[state=active]:shadow-sm"
            >
              Administration
            </TabsTrigger>
          )}
        </TabsList>

        {/* ──────────────────── USERS TAB ──────────────────── */}
        <TabsContent value="users" className="mt-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold">Användarkonton</h2>
              <p className="text-sm text-coop-gray-900">{filteredUsers.length} konton</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 sm:flex-none sm:w-56">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-coop-gray-900" />
                <Input
                  placeholder="Sök konto..."
                  className="pl-9 rounded-full h-9 text-sm"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full hidden sm:flex"
                onClick={downloadUserCsvTemplate}
              >
                <Download className="mr-1.5 h-3.5 w-3.5" /> CSV-mall
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full hidden sm:flex"
                onClick={exportUsersCsv}
              >
                <Download className="mr-1.5 h-3.5 w-3.5" /> Exportera
              </Button>
              {isManager && (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full hidden sm:flex"
                  disabled={userCsvImporting}
                  onClick={() => userCsvInputRef.current?.click()}
                >
                  <Upload className="mr-1.5 h-3.5 w-3.5" />{" "}
                  {userCsvImporting ? "Importerar..." : "Importera CSV"}
                </Button>
              )}
              <input
                ref={userCsvInputRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) await importUsersCsv(f);
                  e.target.value = "";
                }}
              />
              {isManager && (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full hidden sm:flex"
                  onClick={() => setShowCreateUser(true)}
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Nytt konto
                </Button>
              )}
            </div>
            {/* User CSV import result */}
            {userCsvResult && (
              <div className="mt-2 rounded-xl border border-border/60 bg-coop-gray-100 px-4 py-3 text-sm">
                <div className="flex items-center justify-between">
                  <span>
                    Import klar: <strong>{userCsvResult.success} skapade</strong>,{" "}
                    {userCsvResult.skipped} hoppades över
                  </span>
                  <button
                    className="text-xs text-coop-gray-900 hover:text-coop-gray-900"
                    onClick={() => setUserCsvResult(null)}
                  >
                    Stäng
                  </button>
                </div>
                {userCsvResult.errors.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs text-destructive">
                    {userCsvResult.errors.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded-2xl bg-coop-gray-100" />
              ))}
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border/60 bg-coop-gray-100 shadow-[var(--shadow-sm)]">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/60">
                      <th className="px-4 py-3 text-left">
                        <button
                          className="flex items-center text-xs font-medium text-coop-gray-900 hover:text-coop-gray-900"
                          onClick={() =>
                            toggleSort(
                              "display_name",
                              userSortField,
                              userSortDir,
                              setUserSortField,
                              setUserSortDir,
                            )
                          }
                        >
                          Konto{" "}
                          <SortIcon
                            field="display_name"
                            current={userSortField}
                            dir={userSortDir}
                          />
                        </button>
                      </th>
                      <th className="hidden px-4 py-3 text-left md:table-cell">
                        <span className="text-xs font-medium text-coop-gray-900">Butiker</span>
                      </th>
                      <th className="px-4 py-3 text-center">
                        <button
                          className="flex items-center justify-center text-xs font-medium text-coop-gray-900 hover:text-coop-gray-900 mx-auto"
                          onClick={() =>
                            toggleSort(
                              "role",
                              userSortField,
                              userSortDir,
                              setUserSortField,
                              setUserSortDir,
                            )
                          }
                        >
                          Hierarkinivå{" "}
                          <SortIcon field="role" current={userSortField} dir={userSortDir} />
                        </button>
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-coop-gray-900">
                        Aktiv
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-coop-gray-900">
                        Åtgärder
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                              {u.display_name
                                .split(" ")
                                .map((n) => n[0])
                                .join("")
                                .toUpperCase()
                                .slice(0, 2)}
                            </div>
                            <div>
                              <p className="font-medium">{u.display_name}</p>
                              <p className="font-mono text-xs text-coop-gray-900">{u.username}</p>
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-4 py-3 md:table-cell">
                          <div className="flex flex-wrap gap-1">
                            {u.assignedStoreIds.length === 0 ? (
                              <span className="text-coop-gray-900/50">—</span>
                            ) : (
                              u.assignedStoreIds.slice(0, 2).map((sid) => {
                                const s = stores.find((st) => st.id === sid);
                                return s ? (
                                  <span
                                    key={sid}
                                    className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs"
                                  >
                                    {s.name}
                                  </span>
                                ) : null;
                              })
                            )}
                            {u.assignedStoreIds.length > 2 && (
                              <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs text-coop-gray-900">
                                +{u.assignedStoreIds.length - 2}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          {hierarchyBadge(u.hierarchy_level)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <Switch
                            checked={u.is_active}
                            onCheckedChange={() =>
                              u.id !== currentUser?.id && toggleUserActive(u.id, u.is_active)
                            }
                            disabled={u.id === currentUser?.id}
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="rounded-full text-xs"
                              onClick={() => {
                                setEditUser({ ...u });
                                setResetPw("");
                                setEditPin("");
                                setEditBarcode("");
                                setClearEditBarcode(false);
                                setError("");
                              }}
                            >
                              <UserCog className="mr-1.5 h-3.5 w-3.5" /> Redigera
                            </Button>
                            {u.id !== currentUser?.id && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="rounded-full text-coop-gray-900 hover:text-destructive"
                                onClick={() => setDeleteUser(u)}
                                aria-label="Ta bort"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {isAdmin && (
            <div className="mt-6 rounded-2xl border border-border/60 bg-coop-gray-100 p-5 shadow-[var(--shadow-sm)]">
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-semibold">Massredigering av sidor</h3>
                  <p className="text-xs text-coop-gray-900">
                    Ändra dolda sidor för flera användare samtidigt.
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                className="rounded-full gap-2"
                onClick={() => setShowBulkEditHiddenPages(true)}
              >
                <Pencil className="h-4 w-4" />
                Massredigera dolda sidor
              </Button>
            </div>
          )}
        </TabsContent>

        {/* ──────────────────── GROUPS TAB ──────────────────── */}
        <TabsContent value="groups" className="mt-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold">Användargrupper</h2>
              <p className="text-sm text-coop-gray-900">{filteredGroups.length} grupper</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:flex-none sm:w-48">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-coop-gray-900" />
                <Input
                  placeholder="Sök grupp..."
                  className="pl-9 rounded-full h-9 text-sm"
                  value={groupSearch}
                  onChange={(e) => setGroupSearch(e.target.value)}
                />
              </div>
              <Button
                className="rounded-full"
                onClick={() => {
                  setShowCreateGroup(true);
                  setError("");
                }}
              >
                <Plus className="mr-2 h-4 w-4" /> Ny grupp
              </Button>
            </div>
          </div>
          {filteredGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/60 bg-coop-gray-100 py-16 text-center">
              <Users className="mb-3 h-10 w-10 text-coop-gray-900/40" />
              <p className="text-sm font-medium text-coop-gray-900">Inga grupper hittades</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredGroups.map((g) => (
                <div
                  key={g.id}
                  className="overflow-hidden rounded-2xl border border-border/60 bg-coop-gray-100 p-5 shadow-[var(--shadow-sm)]"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">{g.name}</p>
                      <p className="text-xs text-coop-gray-900">
                        {stores.find((s) => s.id === g.store_id)?.name ?? "Alla butiker"} —{" "}
                        {g.members?.length ?? 0} medlemmar
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="rounded-full text-xs"
                        onClick={() =>
                          setEditGroup({ ...g, memberIds: g.members?.map((m) => m.user_id) ?? [] })
                        }
                      >
                        Redigera
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="rounded-full text-coop-gray-900 hover:text-destructive"
                        onClick={() => setDeleteGroup(g)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  {g.members && g.members.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {g.members.map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs"
                        >
                          {m.user?.display_name ?? m.user_id}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ──────────────────── GDPR TAB ──────────────────── */}
        {isAdmin && (
          <TabsContent value="gdpr" className="mt-6">
            <div className="mb-6">
              <h2 className="text-xl font-semibold">GDPR &amp; Dataportabilitet</h2>
              <p className="text-sm text-coop-gray-900">
                Artikel 20 — Exportera en anställds persondata på begäran.
              </p>
            </div>
            <div className="rounded-2xl border border-border/60 bg-coop-gray-100 p-6 shadow-[var(--shadow-sm)]">
              <GdprExport />
            </div>
          </TabsContent>
        )}

        {/* ──────────────────── ADMINISTRATION TAB ──────────────────── */}
        {isManager && (
          <TabsContent value="admin" className="mt-6 space-y-6">
            <div className="mb-2">
              <h2 className="text-xl font-semibold">Administration</h2>
              <p className="text-sm text-coop-gray-900">
                Butiksinställningar och övergripande konfiguration.
              </p>
            </div>

            {/* API-nyckelhantering */}
            {isAdmin && (
              <div className="mt-6">
                <ApiKeysManager />
              </div>
            )}

            {/* GDPR för chefer — exportera butiksdata */}
            <div className="rounded-2xl border border-border/60 bg-coop-gray-100 p-5 shadow-[var(--shadow-sm)]">
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <Shield className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-semibold">GDPR &amp; Dataexport</h3>
                  <p className="text-xs text-coop-gray-900">
                    Exportera butikens data för portabilitet och arkivering.
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                <p className="text-sm text-coop-gray-900">
                  Som butikschef kan du exportera en sammanfattning av butikens uppgifter,
                  avvikelser och kundönskemål som CSV-filer.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    className="rounded-full gap-2"
                    onClick={async () => {
                      if (!activeStore) return;
                      // Paginera alla rader (PostgREST kapar annars tyst vid 1000)
                      const data: Record<string, unknown>[] = [];
                      {
                        const PAGE = 1000;
                        let from = 0;
                        while (true) {
                          const { data: page, error } = await supabase
                            .from("tasks")
                            .select(
                              "id, title, category, priority, status, due_date, created_at, completed_at",
                            )
                            .eq("store_id", activeStore.id)
                            .order("created_at", { ascending: false })
                            .order("id", { ascending: true })
                            .range(from, from + PAGE - 1);
                          if (error) throw error;
                          if (!page || page.length === 0) break;
                          data.push(...(page as unknown as Record<string, unknown>[]));
                          if (page.length < PAGE) break;
                          from += PAGE;
                        }
                      }
                      const headers = [
                        "ID",
                        "Titel",
                        "Kategori",
                        "Prioritet",
                        "Status",
                        "Förfallodatum",
                        "Skapad",
                        "Slutförd",
                      ];
                      const rows = data.map((t) =>
                        [
                          t.id,
                          t.title,
                          t.category ?? "",
                          t.priority ?? "",
                          t.status,
                          t.due_date ?? "",
                          t.created_at,
                          t.completed_at ?? "",
                        ]
                          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
                          .join(";"),
                      );
                      const csv = "\ufeff" + [headers.join(";"), ...rows].join("\n");
                      exportTextAsCSV(
                        csv,
                        `uppgifter-${activeStore.name}-${new Date().toISOString().slice(0, 10)}.csv`,
                      );
                    }}
                  >
                    <Download className="h-4 w-4" /> Uppgifter CSV
                  </Button>
                  <Button
                    variant="outline"
                    className="rounded-full gap-2"
                    onClick={async () => {
                      if (!activeStore) return;
                      const data: Record<string, unknown>[] = [];
                      {
                        const PAGE = 1000;
                        let from = 0;
                        while (true) {
                          const { data: page, error } = await supabase
                            .from("incidents")
                            .select(
                              "id, title, category, priority, status, description, created_at",
                            )
                            .eq("store_id", activeStore.id)
                            .order("created_at", { ascending: false })
                            .order("id", { ascending: true })
                            .range(from, from + PAGE - 1);
                          if (error) throw error;
                          if (!page || page.length === 0) break;
                          data.push(...(page as unknown as Record<string, unknown>[]));
                          if (page.length < PAGE) break;
                          from += PAGE;
                        }
                      }
                      const headers = [
                        "ID",
                        "Titel",
                        "Kategori",
                        "Prioritet",
                        "Status",
                        "Beskrivning",
                        "Skapad",
                      ];
                      const rows = (data as Record<string, unknown>[]).map((t) =>
                        [
                          t.id,
                          t.title,
                          t.category ?? "",
                          t.priority ?? "",
                          t.status,
                          t.description ?? "",
                          t.created_at,
                        ]
                          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
                          .join(";"),
                      );
                      const csv = "\ufeff" + [headers.join(";"), ...rows].join("\n");
                      exportTextAsCSV(
                        csv,
                        `avvikelser-${activeStore.name}-${new Date().toISOString().slice(0, 10)}.csv`,
                      );
                    }}
                  >
                    <Download className="h-4 w-4" /> Avvikelser CSV
                  </Button>
                  <Button
                    variant="outline"
                    className="rounded-full gap-2"
                    onClick={async () => {
                      if (!activeStore) return;
                      const data: Record<string, unknown>[] = [];
                      {
                        const PAGE = 1000;
                        let from = 0;
                        while (true) {
                          const { data: page, error } = await supabase
                            .from("customer_requests")
                            .select(
                              "id, product_name, article_number, priority, status, staff_comment, created_at",
                            )
                            .eq("store_id", activeStore.id)
                            .order("created_at", { ascending: false })
                            .order("id", { ascending: true })
                            .range(from, from + PAGE - 1);
                          if (error) throw error;
                          if (!page || page.length === 0) break;
                          data.push(...(page as unknown as Record<string, unknown>[]));
                          if (page.length < PAGE) break;
                          from += PAGE;
                        }
                      }
                      const headers = [
                        "ID",
                        "Produkt",
                        "Materialnummer",
                        "Prioritet",
                        "Status",
                        "Kommentar",
                        "Skapad",
                      ];
                      const rows = (data as Record<string, unknown>[]).map((t) =>
                        [
                          t.id,
                          t.product_name,
                          t.article_number ?? "",
                          t.priority ?? "",
                          t.status,
                          t.staff_comment ?? "",
                          t.created_at,
                        ]
                          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
                          .join(";"),
                      );
                      const csv = "\ufeff" + [headers.join(";"), ...rows].join("\n");
                      exportTextAsCSV(
                        csv,
                        `kundonskemal-${activeStore.name}-${new Date().toISOString().slice(0, 10)}.csv`,
                      );
                    }}
                  >
                    <Download className="h-4 w-4" /> Kundönskemål CSV
                  </Button>
                </div>
              </div>
            </div>
          </TabsContent>
        )}

        {/* Bulk Edit Hidden Pages Dialog */}
        <Dialog open={showBulkEditHiddenPages} onOpenChange={setShowBulkEditHiddenPages}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Massredigera dolda sidor</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              {/* Search for users */}
              <div>
                <Label>
                  Användare att applicera ändringar på
                  <span className="text-red-500">*</span>
                </Label>
                <div className="relative mt-1.5">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Sök användare..."
                    className="pl-10"
                    value={bulkEditSearch}
                    onChange={(e) => setBulkEditSearch(e.target.value)}
                  />
                </div>
                <p className="mt-1 text-xs text-coop-gray-900">
                  Valt: {bulkEditSelectedUsers.size} av {users.length} användare
                </p>
              </div>

              {/* User multi-select */}
              <div className="max-h-60 overflow-y-auto rounded-md border border-border bg-background p-2">
                <div className="flex flex-col gap-2">
                  {users
                    .filter((u) => {
                      if (!bulkEditSearch) return true;
                      return (
                        u.display_name?.toLowerCase().includes(bulkEditSearch.toLowerCase()) ||
                        u.username?.toLowerCase().includes(bulkEditSearch.toLowerCase())
                      );
                    })
                    .map((user) => (
                      <label
                        key={user.id}
                        className="flex items-center gap-3 rounded-md p-2 hover:bg-accent"
                      >
                        <Checkbox
                          checked={bulkEditSelectedUsers.has(user.id)}
                          onCheckedChange={(checked) => {
                            setBulkEditSelectedUsers((prev) => {
                              const next = new Set(prev);
                              if (checked) next.add(user.id);
                              else next.delete(user.id);
                              return next;
                            });
                          }}
                        />
                        <div className="flex-1">
                          <div className="font-medium">{user.display_name}</div>
                          <div className="text-xs text-muted-foreground">@{user.username}</div>
                        </div>
                      </label>
                    ))}
                </div>
              </div>

              {/* Hidden pages checkboxes */}
              <div>
                <div className="flex items-center justify-between">
                  <Label>Dolda sidor</Label>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setBulkEditHiddenPages([])}>
                      Visa alla
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setBulkEditHiddenPages(HIDEABLE_PAGES.map((p) => p.path))}
                    >
                      Dölj alla
                    </Button>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {HIDEABLE_PAGES.map((page) => {
                    const isHidden = bulkEditHiddenPages.includes(page.path);
                    return (
                      <label
                        key={page.path}
                        className="flex items-center gap-3 rounded-md border border-border/60 p-3"
                      >
                        <Checkbox
                          checked={isHidden}
                          onCheckedChange={(checked) => {
                            if (checked) {
                              setBulkEditHiddenPages((prev) => [...prev, page.path]);
                            } else {
                              setBulkEditHiddenPages((prev) => prev.filter((p) => p !== page.path));
                            }
                          }}
                        />
                        <span className="text-sm">{page.label}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-coop-gray-900">
                  Klicka på en sida för att {isAdmin ? "dölja" : "visa"} den för valda användarna.
                </p>
              </div>

              {/* Warning */}
              <div className="rounded-md bg-yellow-50 p-3 text-sm text-yellow-800">
                <p className="font-semibold mb-1">Var försiktig!</p>
                <p>
                  Den häråtgärden gäller för {bulkEditSelectedUsers.size} valda användare och kan
                  inte ångras.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowBulkEditHiddenPages(false)}>
                Avbryt
              </Button>
              <Button
                onClick={async () => {
                  if (bulkEditSelectedUsers.size === 0) {
                    setError("Välj åtminstone en användare");
                    return;
                  }
                  setSaving(true);
                  setError("");
                  try {
                    const { error: updateError } = await supabase
                      .from("app_users")
                      .update({ hidden_pages: bulkEditHiddenPages })
                      .in("id", [...bulkEditSelectedUsers]);
                    if (updateError) throw updateError;
                    logAudit(
                      currentUser?.id ?? null,
                      "bulk_hidden_pages_update",
                      "app_users",
                      null,
                      { count: bulkEditSelectedUsers.size, pages: bulkEditHiddenPages },
                    );
                    setShowBulkEditHiddenPages(false);
                    setBulkEditSelectedUsers(new Set());
                    setBulkEditSearch("");
                  } catch (e) {
                    setError("Misslyckades att spara ändringar");
                    console.error(e);
                  } finally {
                    setSaving(false);
                  }
                }}
                disabled={saving}
              >
                {saving ? "Sparar..." : "Spara ändringar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ──────────────────── STORES TAB ──────────────────── */}
        {isAdmin && (
          <TabsContent value="stores" className="mt-6">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-xl font-semibold">Butiksregister</h2>
                <p className="text-sm text-coop-gray-900">
                  {filteredStores.length} av {stores.length} butiker
                </p>
              </div>
              {/* Desktop-only import/create buttons */}
              {!isMobile && (
                <div className="flex items-center gap-2">
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={handleStoreFileChange}
                  />
                  <Button
                    variant="outline"
                    className="rounded-full gap-1.5"
                    onClick={() => csvInputRef.current?.click()}
                    disabled={csvImporting}
                  >
                    <Upload className="h-4 w-4" />
                    {csvImporting ? "Importerar..." : "Importera Excel"}
                  </Button>
                  <Button
                    className="rounded-full"
                    onClick={() => {
                      setShowCreateStore(true);
                      setError("");
                    }}
                  >
                    Skapa butik
                  </Button>
                </div>
              )}
            </div>

            {/* CSV import result */}
            {csvPreviewError && (
              <div className="mb-4 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <p className="text-sm text-destructive">{csvPreviewError}</p>
                <button
                  onClick={() => setCsvPreviewError(null)}
                  className="ml-auto text-destructive/60 hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {csvResult && (
              <div className="mb-4 rounded-xl border border-border/60 bg-coop-gray-100 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <CheckCircle2 className="h-4 w-4 text-success" />
                  <p className="text-sm font-medium">
                    Import klar — {csvResult.success} nya, {csvResult.updated} uppdaterade
                    {csvResult.skipped > 0 ? `, ${csvResult.skipped} hoppades över` : ""}
                  </p>
                  <button
                    onClick={() => setCsvResult(null)}
                    className="ml-auto text-coop-gray-900 hover:text-coop-gray-900"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {csvResult.errors.length > 0 && (
                  <div className="mt-2 max-h-32 overflow-y-auto rounded-lg bg-muted/40 p-2">
                    {csvResult.errors.map((e, i) => (
                      <p key={i} className="text-xs text-coop-gray-900">
                        {e}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Search + sort controls */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-48">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-coop-gray-900" />
                <Input
                  placeholder="Sök butik, stad, förening, distrikt..."
                  className="pl-9 rounded-full h-9 text-sm"
                  value={storeSearch}
                  onChange={(e) => setStoreSearch(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-1 text-xs text-coop-gray-900">
                <span>Sortera:</span>
                {(["name", "bolag", "distrikt_namn", "butiks_nr", "koncept"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() =>
                      toggleSort(
                        f,
                        storeSortField,
                        storeSortDir,
                        setStoreSortField,
                        setStoreSortDir,
                      )
                    }
                    className={`flex items-center rounded-full px-2.5 py-1 transition-colors ${storeSortField === f ? "bg-primary/10 text-primary" : "hover:bg-muted"}`}
                  >
                    {
                      {
                        name: "Butiksnamn",
                        bolag: "Bolag",
                        distrikt_namn: "Distrikt",
                        butiks_nr: "Butiksnr",
                        koncept: "Koncept",
                      }[f]
                    }
                    <SortIcon field={f} current={storeSortField} dir={storeSortDir} />
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-48 animate-pulse rounded-2xl bg-coop-gray-100" />
                ))}
              </div>
            ) : filteredStores.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/60 bg-coop-gray-100 py-16 text-center">
                <Building2 className="mb-3 h-10 w-10 text-coop-gray-900/40" />
                <p className="text-sm font-medium text-coop-gray-900">Inga butiker hittades</p>
                {!isMobile && (
                  <Button
                    className="mt-4 rounded-full"
                    size="sm"
                    onClick={() => setShowCreateStore(true)}
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" /> Lägg till butik
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredStores.map((store) => (
                  <div
                    key={store.id}
                    className="relative overflow-hidden rounded-2xl border border-border/60 bg-coop-gray-100 p-5 shadow-[var(--shadow-sm)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                          <Building2 className="h-5 w-5" />
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="rounded-full text-coop-gray-900 hover:text-coop-gray-900"
                            onClick={() => {
                              setEditStore({ ...store });
                              setError("");
                            }}
                            aria-label="Redigera butik"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="rounded-full text-coop-gray-900 hover:text-destructive"
                            onClick={() => setDeleteStore(store)}
                            aria-label="Ta bort butik"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={selectedStoreIds.has(store.id)}
                          onChange={() => {
                            const next = new Set(selectedStoreIds);
                            if (next.has(store.id)) next.delete(store.id);
                            else next.add(store.id);
                            setSelectedStoreIds(next);
                          }}
                          className="rounded border border-border/60 bg-coop-gray-100 w-4 h-4 text-primary"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="mt-0 text-base font-semibold">{store.name}</h3>
                      {store.franchise === true && (
                        <span className="shrink-0 rounded-full bg-coop-orange-200 dark:bg-coop-orange-900/30 px-2 py-0.5 text-[10px] font-semibold text-coop-orange-800 dark:text-coop-orange-400">
                          Franchise
                        </span>
                      )}
                      {!store.is_active && (
                        <span className="shrink-0 rounded-full bg-coop-red-200 dark:bg-coop-red-900/30 px-2 py-0.5 text-[10px] font-semibold text-coop-red-800 dark:text-coop-red-400">
                          Inaktiv
                        </span>
                      )}
                    </div>
                    <div className="mt-3 space-y-1 text-xs text-coop-gray-900">
                      {store.butiks_nr && (
                        <div className="flex items-center gap-1.5">
                          <Hash className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-mono">#{store.butiks_nr}</span>
                        </div>
                      )}
                      {store.bolag && (
                        <div className="flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 shrink-0" />
                          <span>{store.bolag}</span>
                        </div>
                      )}
                      {store.distrikt_namn && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wide">
                            Distrikt
                          </span>
                          <span>{store.distrikt_namn}</span>
                        </div>
                      )}
                      {(store.gatuadress || store.postadress) && (
                        <div className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {[store.gatuadress, store.postnr, store.postadress]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        </div>
                      )}
                      {store.email_sm_chef && (
                        <div className="flex items-center gap-1.5">
                          <Mail className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{store.email_sm_chef}</span>
                        </div>
                      )}
                      {store.telefon_butik && (
                        <div className="flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 shrink-0" />
                          <span>{store.telefon_butik}</span>
                        </div>
                      )}
                      {store.butikschef && (
                        <div className="flex items-center gap-1.5">
                          <UserCog className="h-3.5 w-3.5 shrink-0" />
                          <span>{store.butikschef}</span>
                        </div>
                      )}
                      {store.site_id && (
                        <div className="flex items-center gap-1.5">
                          <Hash className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-mono text-[10px]">Site-ID {store.site_id}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        )}
      </Tabs>

      {/* ──────────────────── BULK STORE MANAGEMENT (outside tabs) ──────────────────── */}
      {selectedStoreIds.size > 0 && (
        <div className="mt-6 rounded-xl border border-border/60 bg-coop-gray-100 p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-medium text-coop-gray-900">
              {selectedStoreIds.size} butik{selectedStoreIds.size !== 1 ? "er" : ""} valda
            </span>
            <Button variant="outline" size="sm" onClick={() => setSelectedStoreIds(new Set())}>
              Avmarkera alla
            </Button>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button
              variant="default"
              size="sm"
              onClick={async () => {
                for (const id of selectedStoreIds) {
                  await setStoreActive(id, true);
                }
                setStores((prev) =>
                  prev.map((s) => (selectedStoreIds.has(s.id) ? { ...s, is_active: true } : s)),
                );
                setSelectedStoreIds(new Set());
              }}
            >
              Aktivera markerade
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={async () => {
                for (const id of selectedStoreIds) {
                  await setStoreActive(id, false);
                }
                setStores((prev) =>
                  prev.map((s) => (selectedStoreIds.has(s.id) ? { ...s, is_active: false } : s)),
                );
                setSelectedStoreIds(new Set());
              }}
            >
              Inaktivera markerade
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={async () => {
                const keep = selectedStoreIds;
                for (const store of stores) {
                  const shouldBeActive = keep.has(store.id);
                  if (store.is_active !== shouldBeActive) {
                    await setStoreActive(store.id, shouldBeActive);
                  }
                }
                setStores((prev) => prev.map((s) => ({ ...s, is_active: keep.has(s.id) })));
                setSelectedStoreIds(new Set());
              }}
            >
              Markerade aktiva, övriga inaktiva
            </Button>
          </div>
        </div>
      )}

      {/* "Vilka ska vara aktiva?" -markera de som ska leva kvar, resten inaktiveras */}
      {bulkStoreMode === "confirm-active" && (
        <div className="mt-6 rounded-xl border border-border/60 bg-coop-gray-100 p-4">
          <h4 className="text-sm font-semibold text-coop-gray-900 mb-3">
            Markera de butiker som ska förbli aktiva
          </h4>
          <p className="text-xs text-coop-gray-900/70 mb-3">
            Alla butiker som inte är markerade kommer att inaktiveras.
          </p>
          <div className="flex gap-2 mb-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setStoresToKeepActive(new Set(stores.map((s) => s.id)));
                setSelectedStoreIds(new Set(stores.map((s) => s.id)));
              }}
            >
              Markera alla
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setStoresToKeepActive(new Set());
                setSelectedStoreIds(new Set());
              }}
            >
              Avmarkera alla
            </Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {stores.map((store) => (
              <label
                key={store.id}
                className="flex items-center gap-2 rounded border border-border/60 bg-coop-gray-100 p-3 cursor-pointer hover:bg-muted/50"
              >
                <input
                  type="checkbox"
                  checked={storesToKeepActive.has(store.id)}
                  onChange={() => {
                    const next = new Set(storesToKeepActive);
                    if (next.has(store.id)) next.delete(store.id);
                    else next.add(store.id);
                    setStoresToKeepActive(next);
                  }}
                  className="rounded border border-border/60 bg-coop-gray-100 w-4 h-4 text-primary"
                />
                <span className="text-sm text-coop-gray-900 truncate">{store.name}</span>
              </label>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setBulkStoreMode("select")}>
              Avbryt
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={async () => {
                const keepIds = storesToKeepActive;
                for (const store of stores) {
                  const shouldBeActive = keepIds.has(store.id);
                  if (store.is_active !== shouldBeActive) {
                    await setStoreActive(store.id, shouldBeActive);
                  }
                }
                setStores((prev) =>
                  prev.map((s) => ({
                    ...s,
                    is_active: keepIds.has(s.id),
                  })),
                );
                setStoresToKeepActive(new Set());
                setBulkStoreMode("select");
              }}
            >
              Bekräfta aktiva butiker
            </Button>
          </div>
        </div>
      )}

      <button
        onClick={() => setBulkStoreMode("confirm-active")}
        className="mt-6 text-xs text-primary hover:underline"
      >
        {bulkStoreMode === "select"
          ? "Välj vilka butiker som ska vara aktiva (resten inaktiveras)"
          : "Tillbaka till val"}
      </button>

      {/* ──────────────────── DIALOGS ──────────────────── */}

      {/* CREATE USER */}
      <Dialog
        open={showCreateUser}
        onOpenChange={(o) => {
          setShowCreateUser(o);
          if (!o) {
            setError("");
            setNewStoreSearch("");
            setNewUser({
              username: "",
              password: "",
              display_name: "",
              role: "employee",
              hierarchy_level: "anvandare",
              employee_group: "",
              storeIds: [],
              pin: "",
              barcode: "",
              forening_id: "",
              distrikt_id: "",
            });
          }
        }}
      >
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nytt konto</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Visningsnamn *</Label>
              <Input
                placeholder="Anna Svensson"
                value={newUser.display_name}
                onChange={(e) => setNewUser((p) => ({ ...p, display_name: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Hierarkinivå</Label>
              <Select
                value={newUser.hierarchy_level}
                onValueChange={(v) =>
                  setNewUser((p) => ({
                    ...p,
                    hierarchy_level: v,
                    role: hierarchyLevelToRole(v),
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(HIERARCHY_LABELS)
                    .filter(([val]) => {
                      const myRank = effectiveRank(currentUser);
                      if (myRank >= 4) return true;
                      // Can assign own level and below (not above)
                      return hierarchyRank(val) <= myRank;
                    })
                    .map(([val, label]) => (
                      <SelectItem key={val} value={val}>
                        {label}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            {newUserIsAdmin && (
              <>
                <div className="space-y-1.5">
                  <Label>Användarnamn *</Label>
                  <Input
                    placeholder="t.ex. anna.svensson"
                    value={newUser.username}
                    onChange={(e) => setNewUser((p) => ({ ...p, username: e.target.value }))}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Lösenord *</Label>
                  <Input
                    type="password"
                    placeholder={`Minst ${MIN_PW_LENGTH} tecken`}
                    value={newUser.password}
                    onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
                    autoComplete="new-password"
                  />
                  <p className="text-xs text-coop-gray-900">
                    Administratören måste byta lösenord vid första inloggningen.
                  </p>
                </div>
              </>
            )}
            <div className="space-y-1.5">
              <Label>Anställningsgrupp</Label>
              <Input
                placeholder="t.ex. Butik Timlön"
                value={newUser.employee_group}
                onChange={(e) => setNewUser((p) => ({ ...p, employee_group: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Butiker</Label>
              <div className="relative mb-1.5">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-coop-gray-900 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Sök butik..."
                  value={newStoreSearch}
                  onChange={(e) => setNewStoreSearch(e.target.value)}
                  className="h-8 w-full rounded-md border border-border/60 bg-background pl-8 pr-3 text-sm outline-none placeholder:text-coop-gray-900 focus:border-primary focus:ring-1 focus:ring-primary/30"
                />
              </div>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-border/60 p-2 space-y-1">
                {newUserFilteredStores.length > 0 ? (
                  newUserFilteredStores.map((s) => (
                    <label
                      key={s.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-muted/50"
                    >
                      <Checkbox
                        checked={newUser.storeIds.includes(s.id)}
                        onCheckedChange={() => {
                          toggleStoreSelection(s.id, newUser.storeIds, (ids) => {
                            // Auto-populate forening/distrikt from the first selected store
                            const firstStore = stores.find((x) => x.id === ids[0]);
                            setNewUser((p) => ({
                              ...p,
                              storeIds: ids,
                              forening_id: p.forening_id || firstStore?.forening_id || "",
                              distrikt_id: p.distrikt_id || firstStore?.distrikt_id || "",
                            }));
                          });
                        }}
                      />
                      <span className="text-sm">{s.name}</span>
                      {s.butiks_nr && (
                        <span className="text-xs text-coop-gray-900">#{s.butiks_nr}</span>
                      )}
                      {s.distrikt_namn && (
                        <span className="text-xs text-coop-gray-900/60">{s.distrikt_namn}</span>
                      )}
                      {newUser.storeIds[0] === s.id && (
                        <span className="ml-auto text-xs text-primary">Primär</span>
                      )}
                    </label>
                  ))
                ) : (
                  <p className="py-3 text-center text-xs text-coop-gray-900">
                    Inga butiker matchar
                  </p>
                )}
              </div>
            </div>
            {!newUserIsAdmin && (
              <>
                <div className="space-y-1.5">
                  <Label>PIN-kod (snabbbyte) *</Label>
                  <Input
                    type="password"
                    inputMode="numeric"
                    placeholder="Minst 4 siffror"
                    maxLength={8}
                    value={newUser.pin}
                    onChange={(e) =>
                      setNewUser((p) => ({ ...p, pin: e.target.value.replace(/\D/g, "") }))
                    }
                    autoComplete="off"
                  />
                  <p className="text-xs text-coop-gray-900">
                    Alternativt kan användaren logga in med en registrerad streckkod.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label>Streckkods-ID</Label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Skanna eller ange"
                      value={newUser.barcode}
                      onChange={(e) => setNewUser((p) => ({ ...p, barcode: e.target.value }))}
                      autoComplete="off"
                      className="flex-1"
                    />
                    <BarcodeScanButton
                      onScan={(code) => setNewUser((p) => ({ ...p, barcode: code }))}
                    />
                  </div>
                </div>
              </>
            )}
            {error && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowCreateUser(false);
                setError("");
              }}
            >
              Avbryt
            </Button>
            <Button onClick={createUser} disabled={saving}>
              {saving ? "Skapar..." : "Skapa konto"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* EDIT USER */}
      <Dialog
        open={!!editUser}
        onOpenChange={(o) => {
          if (!o) {
            setEditUser(null);
            setError("");
            setEditStoreSearch("");
          }
        }}
      >
        {editUser && (
          <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Redigera konto</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Användarnamn</Label>
                <Input value={editUser.username} disabled className="bg-muted/40 font-mono" />
              </div>
              <div className="space-y-1.5">
                <Label>Visningsnamn</Label>
                <Input
                  value={editUser.display_name}
                  onChange={(e) =>
                    setEditUser((u) => (u ? { ...u, display_name: e.target.value } : null))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Hierarkinivå</Label>
                <Select
                  value={editUser.hierarchy_level ?? "anvandare"}
                  onValueChange={(v) =>
                    setEditUser((u) =>
                      u
                        ? {
                            ...u,
                            hierarchy_level: v as AppUser["hierarchy_level"],
                            role: hierarchyLevelToRole(v),
                          }
                        : null,
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(HIERARCHY_LABELS)
                      .filter(([val]) => {
                        if (effectiveRank(currentUser) >= 4) return true;
                        return hierarchyRank(val) <= effectiveRank(currentUser);
                      })
                      .map(([val, label]) => (
                        <SelectItem key={val} value={val}>
                          {label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              {/* Distrikt — shown for distrikt/chef/anvandare, hidden for forening/hk/admin */}
              <div className="space-y-1.5">
                <Label>Anställningsgrupp</Label>
                <Input
                  placeholder="t.ex. Butik Timlön"
                  value={editUser.employee_group ?? ""}
                  onChange={(e) =>
                    setEditUser((u) => (u ? { ...u, employee_group: e.target.value } : null))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Butiker</Label>
                <div className="relative mb-1.5">
                  <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-coop-gray-900 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Sök butik..."
                    value={editStoreSearch}
                    onChange={(e) => setEditStoreSearch(e.target.value)}
                    className="h-8 w-full rounded-md border border-border/60 bg-background pl-8 pr-3 text-sm outline-none placeholder:text-coop-gray-900 focus:border-primary focus:ring-1 focus:ring-primary/30"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-border/60 p-2 space-y-1">
                  {editUserFilteredStores.length > 0 ? (
                    editUserFilteredStores.map((s) => (
                      <label
                        key={s.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-muted/50"
                      >
                        <Checkbox
                          checked={editUser.assignedStoreIds.includes(s.id)}
                          onCheckedChange={() => {
                            const newIds = editUser.assignedStoreIds.includes(s.id)
                              ? editUser.assignedStoreIds.filter((id) => id !== s.id)
                              : [...editUser.assignedStoreIds, s.id];
                            const firstStore = stores.find((st) => st.id === newIds[0]);
                            setEditUser((u) =>
                              u
                                ? {
                                    ...u,
                                    assignedStoreIds: newIds,
                                    forening_id: u.forening_id || firstStore?.forening_id || null,
                                    distrikt_id: u.distrikt_id || firstStore?.distrikt_id || null,
                                  }
                                : null,
                            );
                          }}
                        />
                        <span className="text-sm">{s.name}</span>
                        {s.butiks_nr && (
                          <span className="text-xs text-coop-gray-900">#{s.butiks_nr}</span>
                        )}
                        {editUser.assignedStoreIds[0] === s.id && (
                          <span className="ml-auto text-xs text-primary">Primär</span>
                        )}
                      </label>
                    ))
                  ) : (
                    <p className="py-3 text-center text-xs text-coop-gray-900">
                      Inga butiker matchar
                    </p>
                  )}
                </div>
              </div>
              {editUser.role === "admin" && (
                <div className="space-y-1.5">
                  <Label>Nytt lösenord (lämna tomt för att behålla)</Label>
                  <Input
                    type="password"
                    placeholder={`Minst ${MIN_PW_LENGTH} tecken`}
                    value={resetPw}
                    onChange={(e) => setResetPw(e.target.value)}
                    autoComplete="new-password"
                  />
                  {resetPw.length > 0 && (
                    <p className="text-xs text-coop-gray-900">
                      Administratören måste byta lösenord vid nästa inloggning.
                    </p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>PIN-kod (snabbyte)</Label>
                  <Input
                    type="password"
                    inputMode="numeric"
                    placeholder="Ny PIN, min 4 siffror"
                    maxLength={8}
                    value={editPin}
                    onChange={(e) => setEditPin(e.target.value.replace(/\D/g, ""))}
                    autoComplete="off"
                  />
                  <p className="text-xs text-coop-gray-900">
                    Lämna tomt för att behålla befintlig PIN.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label>Streckkods-ID</Label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Skanna eller ange ett nytt ID"
                      value={editBarcode}
                      onChange={(e) => {
                        setEditBarcode(e.target.value);
                        setClearEditBarcode(false);
                      }}
                      autoComplete="off"
                      className="flex-1"
                    />
                    <BarcodeScanButton
                      onScan={(code) => {
                        setEditBarcode(code);
                        setClearEditBarcode(false);
                      }}
                    />
                  </div>
                  <p className="text-xs text-coop-gray-900">
                    Nuvarande ID visas inte. Lämna fältet tomt för att behålla det.
                  </p>
                  <label className="flex items-center gap-2 text-xs text-coop-gray-900">
                    <Checkbox
                      checked={clearEditBarcode}
                      onCheckedChange={(checked) => {
                        setClearEditBarcode(checked === true);
                        if (checked === true) setEditBarcode("");
                      }}
                    />
                    Ta bort befintlig streckkod
                  </label>
                </div>
              </div>
              {isAdmin && (
                <div className="space-y-2 rounded-xl border border-border/60 bg-muted/20 p-3">
                  <div>
                    <Label className="text-sm font-medium">Dolda sidor</Label>
                    <p className="text-xs text-coop-gray-900">
                      Markera sidor som ska döljas för denna användare i navbar och på översikten.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {HIDEABLE_PAGES.map((page) => {
                      const isHidden = (editUser.hidden_pages ?? []).includes(page.path);
                      return (
                        <label
                          key={page.path}
                          className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-muted/50"
                        >
                          <Checkbox
                            checked={isHidden}
                            onCheckedChange={(checked) => {
                              setEditUser((u) => {
                                if (!u) return null;
                                const current = u.hidden_pages ?? [];
                                const next = checked
                                  ? Array.from(new Set([...current, page.path]))
                                  : current.filter((p) => p !== page.path);
                                return { ...u, hidden_pages: next };
                              });
                            }}
                          />
                          <span>{page.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              {error && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setEditUser(null);
                  setEditPin("");
                  setEditBarcode("");
                  setError("");
                  setEditStoreSearch("");
                }}
              >
                <X className="mr-1.5 h-3.5 w-3.5" /> Avbryt
              </Button>
              <Button onClick={updateUser} disabled={saving}>
                {saving ? "Sparar..." : "Spara"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* CREATE STORE */}
      <Dialog
        open={showCreateStore}
        onOpenChange={(o) => {
          setShowCreateStore(o);
          if (!o) setError("");
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Lägg till butik</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Butiksnamn *</Label>
              <Input
                placeholder="T.ex. Stockholm City"
                value={newStore.name}
                onChange={(e) => setNewStore((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Butiksnummer</Label>
                <Input
                  placeholder="t.ex. 1452"
                  value={newStore.butiks_nr}
                  onChange={(e) => setNewStore((p) => ({ ...p, butiks_nr: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Bolag (Förening)</Label>
                <Input
                  placeholder="t.ex. Butik 123"
                  value={newStore.bolag}
                  onChange={(e) => setNewStore((p) => ({ ...p, bolag: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Stad</Label>
                <Input
                  placeholder="Stockholm"
                  value={newStore.city}
                  onChange={(e) => setNewStore((p) => ({ ...p, city: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>E-post</Label>
                <Input
                  type="email"
                  placeholder="butik@example.com"
                  value={newStore.email}
                  onChange={(e) => setNewStore((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Adress</Label>
              <Input
                placeholder="Gatuadress"
                value={newStore.address}
                onChange={(e) => setNewStore((p) => ({ ...p, address: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>SAP Site-ID (produktkatalog)</Label>
              <Input
                placeholder="t.ex. 1452"
                value={newStore.sap_site_id}
                inputMode="numeric"
                onChange={(e) => setNewStore((p) => ({ ...p, sap_site_id: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Adress</Label>
                <Input
                  placeholder="Gatuadress"
                  value={newStore.address}
                  onChange={(e) => setNewStore((p) => ({ ...p, address: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Stad</Label>
                <Input
                  placeholder="Stockholm"
                  value={newStore.city}
                  onChange={(e) => setNewStore((p) => ({ ...p, city: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>E-post</Label>
                <Input
                  type="email"
                  placeholder="butik@example.com"
                  value={newStore.email}
                  onChange={(e) => setNewStore((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Butiksnummer</Label>
                <Input
                  placeholder="t.ex. 1452"
                  value={newStore.butiks_nr}
                  onChange={(e) => setNewStore((p) => ({ ...p, butiks_nr: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Bolag (Förening)</Label>
                <Input
                  placeholder="t.ex. Butik 123"
                  value={newStore.bolag}
                  onChange={(e) => setNewStore((p) => ({ ...p, bolag: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Koncept</Label>
                <Input
                  placeholder="t.ex. Kök"
                  value={newStore.koncept}
                  onChange={(e) => setNewStore((p) => ({ ...p, koncept: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Gatuadress</Label>
                <Input
                  placeholder="Butiksgata 1"
                  value={newStore.gatuadress}
                  onChange={(e) => setNewStore((p) => ({ ...p, gatuadress: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Postnummer</Label>
                <Input
                  placeholder="123 45"
                  value={newStore.postnr}
                  onChange={(e) => setNewStore((p) => ({ ...p, postnr: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Postadress</Label>
                <Input
                  placeholder="Stockholm 123"
                  value={newStore.postadress}
                  onChange={(e) => setNewStore((p) => ({ ...p, postadress: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Kommun</Label>
                <Input
                  placeholder="Stockholm"
                  value={newStore.kommun}
                  onChange={(e) => setNewStore((p) => ({ ...p, kommun: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Butikschef</Label>
                <Input
                  placeholder="Namn på butikschef"
                  value={newStore.butikschef}
                  onChange={(e) => setNewStore((p) => ({ ...p, butikschef: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Telefon butik</Label>
                <Input
                  placeholder="08-123 45 67"
                  value={newStore.telefon_butik}
                  onChange={(e) => setNewStore((p) => ({ ...p, telefon_butik: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>E-post chef</Label>
                <Input
                  type="email"
                  placeholder="chef@butik.se"
                  value={newStore.email_sm_chef}
                  onChange={(e) => setNewStore((p) => ({ ...p, email_sm_chef: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>BC Telefon</Label>
                <Input
                  placeholder="070-123 45 67"
                  value={newStore.bc_telefon}
                  onChange={(e) => setNewStore((p) => ({ ...p, bc_telefon: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Mobil</Label>
                <Input
                  placeholder="070-123 45 67"
                  value={newStore.mobil}
                  onChange={(e) => setNewStore((p) => ({ ...p, mobil: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Distrikt</Label>
                <Input
                  placeholder="Stockholm 1"
                  value={newStore.distrikt_namn}
                  onChange={(e) => setNewStore((p) => ({ ...p, distrikt_namn: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Marknadsområde</Label>
                <Input
                  placeholder="Stockholm Öst"
                  value={newStore.marknadsomrade}
                  onChange={(e) => setNewStore((p) => ({ ...p, marknadsomrade: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Distriktschef (DC)</Label>
                <Input
                  placeholder="Namn på distriktschef"
                  value={newStore.distriktschef}
                  onChange={(e) => setNewStore((p) => ({ ...p, distriktschef: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Direktör Försäljning</Label>
                <Input
                  placeholder="Namn på direktör"
                  value={newStore.direktor_forsaljning}
                  onChange={(e) =>
                    setNewStore((p) => ({ ...p, direktor_forsaljning: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Försäljningschef</Label>
                <Input
                  placeholder="Namn på försäljningschef"
                  value={newStore.forsaljningschef}
                  onChange={(e) => setNewStore((p) => ({ ...p, forsaljningschef: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>K-ställe</Label>
                <Input
                  placeholder="K123"
                  value={newStore.k_stalle}
                  onChange={(e) => setNewStore((p) => ({ ...p, k_stalle: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Namn 2</Label>
                <Input
                  placeholder="Butiksnamn 2"
                  value={newStore.namn2}
                  onChange={(e) => setNewStore((p) => ({ ...p, namn2: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Gamla butiksnummer</Label>
                <Input
                  placeholder="123, 456"
                  value={newStore.gamla_butiksnummer}
                  onChange={(e) =>
                    setNewStore((p) => ({ ...p, gamla_butiksnummer: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Säljplan</Label>
                <Input
                  placeholder="Säljplan 1"
                  value={newStore.saljplan}
                  onChange={(e) => setNewStore((p) => ({ ...p, saljplan: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Franchise</Label>
              <Switch
                checked={newStore.franchise ?? false}
                onCheckedChange={(checked) => setNewStore({ ...newStore, franchise: checked })}
              />
            </div>
            {error && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowCreateStore(false);
                setError("");
              }}
            >
              Avbryt
            </Button>
            <Button onClick={createStore} disabled={saving || !newStore.name}>
              {saving ? "Sparar..." : "Lägg till"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* EDIT STORE */}
      <Dialog
        open={!!editStore}
        onOpenChange={(o) => {
          if (!o) {
            setEditStore(null);
            setError("");
          }
        }}
      >
        {editStore && (
          <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Redigera butik</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Butiksnamn *</Label>
                <Input
                  value={editStore.name}
                  onChange={(e) => setEditStore((s) => (s ? { ...s, name: e.target.value } : null))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Butiksnummer</Label>
                  <Input
                    value={editStore.butiks_nr ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, butiks_nr: e.target.value } : null))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Bolag (Förening)</Label>
                  <Input
                    value={editStore.bolag ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, bolag: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Koncept</Label>
                  <Input
                    value={editStore.koncept ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, koncept: e.target.value } : null))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Distrikt</Label>
                  <Input
                    value={editStore.distrikt_namn ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, distrikt_namn: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Gatuadress</Label>
                <Input
                  value={editStore.gatuadress ?? ""}
                  onChange={(e) =>
                    setEditStore((s) => (s ? { ...s, gatuadress: e.target.value } : null))
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Postnummer</Label>
                  <Input
                    value={editStore.postnr ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, postnr: e.target.value } : null))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Stad</Label>
                  <Input
                    value={editStore.postadress ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, postadress: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Butikschef</Label>
                  <Input
                    value={editStore.butikschef ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, butikschef: e.target.value } : null))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>E-post chef</Label>
                  <Input
                    type="email"
                    value={editStore.email_sm_chef ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, email_sm_chef: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Telefon butik</Label>
                  <Input
                    value={editStore.telefon_butik ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, telefon_butik: e.target.value } : null))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Kommun</Label>
                  <Input
                    value={editStore.kommun ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, kommun: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>SAP Site-ID (produktkatalog)</Label>
                <Input
                  value={editStore.site_id ?? ""}
                  onChange={(e) =>
                    setEditStore((s) =>
                      s ? { ...s, site_id: e.target.value, sap_site_id: e.target.value } : null,
                    )
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>BC Telefon</Label>
                  <Input
                    value={editStore.bc_telefon ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, bc_telefon: e.target.value } : null))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Mobil</Label>
                  <Input
                    value={editStore.mobil ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, mobil: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Marknadsområde</Label>
                  <Input
                    value={editStore.marknadsomrade ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, marknadsomrade: e.target.value } : null))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Distriktschef (DC)</Label>
                  <Input
                    value={editStore.distriktschef ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, distriktschef: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Direktör Försäljning</Label>
                  <Input
                    value={editStore.direktor_forsaljning ?? ""}
                    onChange={(e) =>
                      setEditStore((s) =>
                        s ? { ...s, direktor_forsaljning: e.target.value } : null,
                      )
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Försäljningschef</Label>
                  <Input
                    value={editStore.forsaljningschef ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, forsaljningschef: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Företag</Label>
                  <Input
                    value={editStore.foretag ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, foretag: e.target.value } : null))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Enhet</Label>
                  <Input
                    value={editStore.enhet ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, enhet: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Org.nummer</Label>
                  <Input
                    value={editStore.organisationsnummer ?? ""}
                    onChange={(e) =>
                      setEditStore((s) =>
                        s ? { ...s, organisationsnummer: e.target.value } : null,
                      )
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>K Ställe</Label>
                  <Input
                    value={editStore.k_stalle ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, k_stalle: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Gamla butiksnummer</Label>
                  <Input
                    value={editStore.gamla_butiksnummer ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, gamla_butiksnummer: e.target.value } : null))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Säljplan</Label>
                  <Input
                    value={editStore.saljplan ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, saljplan: e.target.value } : null))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>HR Generalist</Label>
                  <Input
                    value={editStore.hr_generalist ?? ""}
                    onChange={(e) =>
                      setEditStore((s) => (s ? { ...s, hr_generalist: e.target.value } : null))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Bemanningsspecialist</Label>
                  <Input
                    value={editStore.bemanningsspecialist ?? ""}
                    onChange={(e) =>
                      setEditStore((s) =>
                        s ? { ...s, bemanningsspecialist: e.target.value } : null,
                      )
                    }
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Säk, kval & Arbetsmiljö samordnare</Label>
                <Input
                  value={editStore.sak_kval_samordnare ?? ""}
                  onChange={(e) =>
                    setEditStore((s) => (s ? { ...s, sak_kval_samordnare: e.target.value } : null))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Kommentar</Label>
                <Input
                  value={editStore.kommentar ?? ""}
                  onChange={(e) =>
                    setEditStore((s) => (s ? { ...s, kommentar: e.target.value } : null))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Franchise</Label>
                <Switch
                  checked={editStore.franchise ?? false}
                  onCheckedChange={(checked) =>
                    setEditStore((s) => (s ? { ...s, franchise: checked } : null))
                  }
                />
              </div>
              {error && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setEditStore(null);
                  setError("");
                }}
              >
                <X className="mr-1.5 h-3.5 w-3.5" /> Avbryt
              </Button>
              <Button onClick={updateStore} disabled={saving}>
                {saving ? "Sparar..." : "Spara"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* DELETE USER */}
      <AlertDialog open={!!deleteUser} onOpenChange={(o) => !o && setDeleteUser(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ta bort konto</AlertDialogTitle>
            <AlertDialogDescription>
              Är du säker på att du vill permanent radera användaren
              <strong>{deleteUser?.display_name}</strong>? Denna åtgärd kan inte ångras och
              användaren raderas från systemet helt.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Avbryt</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDeleteUser}
            >
              Ta bort
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* DELETE STORE */}
      <AlertDialog open={!!deleteStore} onOpenChange={(o) => !o && setDeleteStore(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ta bort butik</AlertDialogTitle>
            <AlertDialogDescription>
              Är du säker på att du vill permanent ta bort <strong>{deleteStore?.name}</strong>?
              <span className="mt-2 block text-xs">
                Relaterade uppgifter, avvikelser och användarkopplingar kan påverkas. Åtgärden kan
                inte ångras.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Avbryt</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDeleteStore}
            >
              Ta bort butik
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* CREATE GROUP */}
      <Dialog
        open={showCreateGroup}
        onOpenChange={(o) => {
          setShowCreateGroup(o);
          if (!o) {
            setError("");
            setGroupMemberSearch("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Ny grupp</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Gruppnamn *</Label>
              <Input
                placeholder="T.ex. Morgonpersonal"
                value={newGroup.name}
                onChange={(e) => setNewGroup((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{isAdmin ? "Butik (valfritt)" : "Butik"}</Label>
              <Select
                value={newGroup.store_id || "__none"}
                onValueChange={(v) =>
                  setNewGroup((p) => ({ ...p, store_id: v === "__none" ? "" : v }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder={isAdmin ? "Alla butiker" : "Välj butik"} />
                </SelectTrigger>
                <SelectContent>
                  {isAdmin && <SelectItem value="__none">Alla butiker (global)</SelectItem>}
                  {stores.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Medlemmar</Label>
              <div className="relative mb-1">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-coop-gray-900" />
                <Input
                  placeholder="Sök person..."
                  value={groupMemberSearch}
                  onChange={(e) => setGroupMemberSearch(e.target.value)}
                  className="h-8 pl-8 text-xs"
                />
                {groupMemberSearch && (
                  <button
                    onClick={() => setGroupMemberSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2"
                  >
                    <X className="h-3.5 w-3.5 text-coop-gray-900" />
                  </button>
                )}
              </div>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-border/60 p-2 space-y-1">
                {users
                  .filter((u) => u.is_active && u.display_name !== "Gallrad användare")
                  .filter(
                    (u) =>
                      !groupMemberSearch ||
                      u.display_name.toLowerCase().includes(groupMemberSearch.toLowerCase()),
                  )
                  .map((u) => (
                    <label
                      key={u.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-muted/50"
                    >
                      <Checkbox
                        checked={newGroup.memberIds.includes(u.id)}
                        onCheckedChange={() =>
                          setNewGroup((p) => ({
                            ...p,
                            memberIds: p.memberIds.includes(u.id)
                              ? p.memberIds.filter((id) => id !== u.id)
                              : [...p.memberIds, u.id],
                          }))
                        }
                      />
                      <span className="text-sm">{u.display_name}</span>
                    </label>
                  ))}
              </div>
              {newGroup.memberIds.length > 0 && (
                <p className="text-[11px] text-coop-gray-900">{newGroup.memberIds.length} valda</p>
              )}
            </div>
            {error && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowCreateGroup(false);
                setError("");
                setGroupMemberSearch("");
              }}
            >
              Avbryt
            </Button>
            <Button onClick={createGroup} disabled={saving}>
              {saving ? "Skapar..." : "Skapa grupp"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* EDIT GROUP */}
      <Dialog
        open={!!editGroup}
        onOpenChange={(o) => {
          if (!o) {
            setEditGroup(null);
            setError("");
            setGroupMemberSearch("");
          }
        }}
      >
        {editGroup && (
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Redigera grupp</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Gruppnamn</Label>
                <Input
                  value={editGroup.name}
                  onChange={(e) => setEditGroup((g) => (g ? { ...g, name: e.target.value } : null))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Medlemmar</Label>
                <div className="relative mb-1">
                  <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-coop-gray-900" />
                  <Input
                    placeholder="Sök person..."
                    value={groupMemberSearch}
                    onChange={(e) => setGroupMemberSearch(e.target.value)}
                    className="h-8 pl-8 text-xs"
                  />
                  {groupMemberSearch && (
                    <button
                      onClick={() => setGroupMemberSearch("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2"
                    >
                      <X className="h-3.5 w-3.5 text-coop-gray-900" />
                    </button>
                  )}
                </div>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-border/60 p-2 space-y-1">
                  {users
                    .filter((u) => u.is_active && u.display_name !== "Gallrad användare")
                    .filter(
                      (u) =>
                        !groupMemberSearch ||
                        u.display_name.toLowerCase().includes(groupMemberSearch.toLowerCase()),
                    )
                    .map((u) => (
                      <label
                        key={u.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-muted/50"
                      >
                        <Checkbox
                          checked={editGroup.memberIds.includes(u.id)}
                          onCheckedChange={() =>
                            setEditGroup((g) =>
                              g
                                ? {
                                    ...g,
                                    memberIds: g.memberIds.includes(u.id)
                                      ? g.memberIds.filter((id) => id !== u.id)
                                      : [...g.memberIds, u.id],
                                  }
                                : null,
                            )
                          }
                        />
                        <span className="text-sm">{u.display_name}</span>
                      </label>
                    ))}
                </div>
                {editGroup.memberIds.length > 0 && (
                  <p className="text-[11px] text-coop-gray-900">
                    {editGroup.memberIds.length} valda
                  </p>
                )}
              </div>
              {error && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setEditGroup(null);
                  setError("");
                  setGroupMemberSearch("");
                }}
              >
                Avbryt
              </Button>
              <Button onClick={saveEditGroup} disabled={saving}>
                {saving ? "Sparar..." : "Spara"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* DELETE GROUP */}
      <AlertDialog open={!!deleteGroup} onOpenChange={(o) => !o && setDeleteGroup(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ta bort grupp</AlertDialogTitle>
            <AlertDialogDescription>
              Är du säker på att du vill ta bort gruppen <strong>{deleteGroup?.name}</strong>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Avbryt</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDeleteGroup}
            >
              Ta bort
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
