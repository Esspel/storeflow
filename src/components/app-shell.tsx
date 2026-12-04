import { Link, Outlet, useRouterState, useNavigate } from "@tanstack/react-router";
import { ErrorBoundary } from "@/components/error-boundary";
import { KeyboardShortcuts } from "@/components/keyboard-shortcuts";
import { SkipLink } from "@/components/ui/skip-link";
import {
  ClipboardList,
  FileText,
  Hop as Home,
  LogOut,
  MoreHorizontal,
  Settings,
  ShoppingCart,
  TriangleAlert,
  CalendarDays,
  UserRound,
  User,
  Wifi,
  WifiOff,
  ArrowLeftRight,
  Store,
  X as XIcon,
  ChartBar,
  Layers,
  Box,
  Navigation,
  TriangleAlert as AlertTriangle,
} from "lucide-react";
import { ROLE_LABELS, HIERARCHY_LABELS, isPageHidden, supabase } from "@/lib/supabase";
import { LockScreen } from "@/components/lock-screen";
import { GlobalStoreSelector } from "@/components/global-store-selector";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { getSimulatedDate, setTimeOffsetMs, isSimulationActive } from "@/lib/time-simulation";
import { getQueueLength as getOfflineQueueLength } from "@/lib/offline-queue";

// Offline queue badge component
function OfflineQueueBadge() {
  const [queueLen, setQueueLen] = useState(getOfflineQueueLength());
  const [lastSync, setLastSync] = useState<Date>(new Date());
  const [syncStale, setSyncStale] = useState(false);

  useEffect(() => {
    const updateQueue = () => {
      const len = getOfflineQueueLength();
      setQueueLen(len);
      if (len === 0) setLastSync(new Date());
    };

    const onOnline = () => {
      updateQueue();
      setLastSync(new Date());
      setSyncStale(false);
    };

    window.addEventListener("online", onOnline);
    const interval = setInterval(() => {
      updateQueue();
      const minutesAgo = Math.floor((Date.now() - lastSync.getTime()) / 60000);
      setSyncStale(minutesAgo > 10);
    }, 5000);

    return () => {
      window.removeEventListener("online", onOnline);
      clearInterval(interval);
    };
  }, [lastSync]);

  if (queueLen === 0 && !syncStale) {
    return (
      <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-coop-gray-900">
        Synkad {lastSync.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}
      </span>
    );
  }

  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
        queueLen > 0 ? "bg-warning/15 text-warning-foreground" : "bg-muted text-coop-gray-900",
      )}
    >
      {queueLen > 0 ? (
        <>
          <span className="relative">
            <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-warning text-[10px] font-bold text-warning-foreground">
              {queueLen > 9 ? "9+" : queueLen}
            </span>
          </span>
          {queueLen} väntar på synk
        </>
      ) : (
        `Synkad ${lastSync.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}`
      )}
    </span>
  );
}

// ── SW update banner ────────────────────────────────────────────────────────
function SwUpdateBanner() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [countdown, setCountdown] = useState(5);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    let pollInterval: ReturnType<typeof setInterval> | null = null;

    navigator.serviceWorker.getRegistration().then((r) => {
      if (!r) return;

      const attachWaiting = (sw: ServiceWorker) => {
        if (sw.state === "installed") setWaiting(sw);
        sw.addEventListener("statechange", () => {
          if (sw.state === "installed") setWaiting(sw);
        });
      };

      if (r.waiting) {
        attachWaiting(r.waiting);
        return;
      }

      r.addEventListener("updatefound", () => {
        const newSw = r.installing;
        if (newSw) attachWaiting(newSw);
      });

      // Poll for updates every 60s so Zebra devices with long sessions catch deploys
      pollInterval = setInterval(() => r.update(), 60_000);
    });

    return () => {
      if (pollInterval) clearInterval(pollInterval);
    };
  }, []);

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(timer);
          applyUpdate(waiting);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  function applyUpdate(sw: ServiceWorker) {
    sw.postMessage({ type: "SKIP_WAITING" });
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        window.location.reload();
      },
      { once: true },
    );
  }

  if (!waiting) return null;

  return (
    <div
      role="alert"
      className="sticky top-0 z-[60] flex items-center justify-between gap-3 border-b-2 border-coop-orange-500 bg-coop-orange-500 px-4 py-3 text-sm font-semibold text-coop-orange-1200"
    >
      <span>
        En ny säkerhetsuppdatering är tillgänglig. Appen startas om automatiskt om{" "}
        <strong>{countdown}</strong> sekund{countdown !== 1 ? "er" : ""}...
      </span>
      <button
        onClick={() => applyUpdate(waiting)}
        className="shrink-0 rounded-full bg-coop-gray-1000 px-3 py-1 text-xs font-bold text-coop-vit transition-opacity hover:opacity-80 active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coop-gray-1000"
      >
        Starta om nu
      </button>
    </div>
  );
}

// ── Offline snackbar ────────────────────────────────────────────────────────
function OfflineSnackbar() {
  const [status, setStatus] = useState<"idle" | "offline" | "reconnected">(
    typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "idle",
  );
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wentOfflineRef = useRef(typeof navigator !== "undefined" && !navigator.onLine);

  useEffect(() => {
    const onOffline = () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      wentOfflineRef.current = true;
      setStatus("offline");
    };
    const onOnline = () => {
      if (!wentOfflineRef.current) return;
      setStatus("reconnected");
      hideTimerRef.current = setTimeout(() => setStatus("idle"), 2000);
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  if (status === "idle") return null;

  return (
    <div
      id="offline-snackbar"
      role="status"
      aria-live="polite"
      className={cn(
        "fixed bottom-20 left-1/2 z-50 -translate-x-1/2 md:bottom-6",
        "flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium shadow-lg transition-all",
        status === "offline"
          ? "bg-destructive text-destructive-foreground"
          : "bg-coop-gron-600 text-coop-vit",
      )}
    >
      {status === "offline" ? (
        <>
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>Du är offline – ändringar sparas lokalt</span>
        </>
      ) : (
        <>
          <Wifi className="h-4 w-4 shrink-0" />
          <span>Ansluten</span>
        </>
      )}
    </div>
  );
}

export function AppShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const {
    user,
    logout,
    activeStore,
    lockScreenOpen,
    openLockScreen,
    closeLockScreen,
    quickSwitch,
  } = useAuth();

  const [simActive, setSimActive] = useState(() => isSimulationActive());
  const [moreOpen, setMoreOpen] = useState(false);

  // Redirect to home if the user is navigating to a page they're not allowed to see
  useEffect(() => {
    if (user && pathname && pathname !== "/" && isPageHidden(user, pathname)) {
      navigate({ to: "/" });
    }
  }, [user, pathname, navigate]);

  // Sync simulation time updates
  useEffect(() => {
    const sync = () => setSimActive(isSimulationActive());
    window.addEventListener("sf-time-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("sf-time-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const isAdmin = user?.role === "admin";
  const isManager = user?.role === "manager" || isAdmin;

  const isActive = (to: string) => (to === "/" ? pathname === "/" : pathname.startsWith(to));

  const moreRoutes = [
    { to: "/kundrunda", label: "Kundrunda", Icon: UserRound },
  ].filter((r) => !isPageHidden(user, r.to));
  const isMoreActive = moreRoutes.some((r) => isActive(r.to));

  const nav = [
    { to: "/", label: "Översikt", mobileHidden: false, Icon: Home },
    { to: "/uppgifter", label: "Uppgifter", mobileHidden: false, Icon: ClipboardList },
    { to: "/schema", label: "Schema", mobileHidden: false, Icon: CalendarDays },
    { to: "/kundrunda", label: "Kundrunda", mobileHidden: true, Icon: UserRound },
    { to: "/kundonskemal", label: "Kundönskemål", mobileHidden: false, Icon: ShoppingCart },
    {
      to: "/ersattningcheck",
      label: "Ersättningskontroll",
      mobileHidden: true,
      Icon: AlertTriangle,
    },
  ];

  const visibleNav = nav.filter((item) => item.to === "/" || !isPageHidden(user, item.to));

  const showUppgifterItem = !isPageHidden(user, "/uppgifter");
  const showMallarItem = !isPageHidden(user, "/mallar");
  const showUppgifterDropdown = showUppgifterItem || showMallarItem;

  const handleLogout = async () => {
    await logout();
  };

  const initials = user?.display_name
    ? user.display_name
        .split(" ")
        .filter((n): n is string => typeof n === "string" && n.length > 0)
        .map((n) => n[0])
        .filter((char): char is string => typeof char === "string" && char.length > 0)
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "?";

  return (
    <div
      className="flex min-h-screen w-full flex-col bg-background"
      style={{ isolation: "isolate" }}
    >
      <SkipLink />
      <SwUpdateBanner />
      <div className="pt-safe" />

      {/* Mobile Bottom Nav */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-50 flex border-t border-border/60 bg-coop-gray-100/85 backdrop-blur-sm pb-safe md:hidden"
        data-safe-bottom
      >
        {visibleNav.filter((item) => !item.mobileHidden).map(({ to, label, Icon }) => (
          <Link
            key={to}
            to={to}
            className={cn(
              "flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors touch-target",
              isActive(to) ? "text-primary" : "text-coop-gray-900",
            )}
          >
            <div
              className={cn(
                "flex h-6 w-10 items-center justify-center rounded-full transition-all",
                isActive(to) ? "bg-primary/10" : "bg-transparent",
              )}
            >
              <Icon className="h-4 w-4" />
            </div>
            <span className="leading-none">{label}</span>
          </Link>
        ))}
        {moreRoutes.length > 0 && (
          <button
            onClick={() => setMoreOpen(true)}
            className={cn(
              "flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors touch-target",
              isMoreActive ? "text-primary" : "text-coop-gray-900",
            )}
          >
            <div
              className={cn(
                "flex h-5 w-12 items-center justify-center rounded-full transition-all",
                isMoreActive ? "bg-primary/10" : "bg-transparent",
              )}
            >
              <MoreHorizontal className="h-4 w-4" />
            </div>
            <span className="leading-none">Övrigt</span>
          </button>
        )}
      </nav>
      <header className="sticky top-0 z-40 border-b border-border/60 bg-coop-gray-100/85 backdrop-blur-sm">
        <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-3 px-4 md:h-16 md:gap-4 md:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <div className="flex flex-col leading-none">
              <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                Store
              </span>
              <span className="text-2xl font-black tracking-tight text-primary">Flow</span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden h-full min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap md:flex [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <Link
              to="/"
              className={cn(
                "relative flex h-full shrink-0 items-center px-2.5 text-sm font-medium text-coop-gray-900/70 transition-colors hover:text-primary",
                isActive("/") && "text-primary",
              )}
            >
              Översikt
              {isActive("/") && (
                <span className="absolute inset-x-3.5 bottom-0 h-[3px] rounded-t-full bg-primary" />
              )}
            </Link>

            {showUppgifterDropdown && (
              <div className="relative flex h-full shrink-0 items-center">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        "shrink-0 rounded-full px-3 py-1.5 text-sm font-medium text-coop-gray-900/70 hover:text-primary",
                        (isActive("/uppgifter") || isActive("/mallar")) && "text-primary",
                      )}
                    >
                      Uppgifter
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    {showUppgifterItem && (
                      <DropdownMenuItem asChild>
                        <Link to="/uppgifter" className="cursor-pointer">
                          <ClipboardList className="mr-2 h-4 w-4" />
                          Uppgifter
                        </Link>
                      </DropdownMenuItem>
                    )}
                    {showMallarItem && (
                      <DropdownMenuItem asChild>
                        <Link to="/mallar" className="cursor-pointer">
                          <FileText className="mr-2 h-4 w-4" />
                          Mallar
                        </Link>
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
                {(isActive("/uppgifter") || isActive("/mallar")) && (
                  <span className="pointer-events-none absolute inset-x-3.5 bottom-0 h-[3px] rounded-t-full bg-primary" />
                )}
              </div>
            )}

            {visibleNav
              .filter((item) => item.to !== "/" && item.to !== "/uppgifter")
              .map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "relative flex h-full shrink-0 items-center px-2.5 text-sm font-medium text-coop-gray-900/70 transition-colors hover:text-primary",
                    isActive(item.to) && "text-primary",
                  )}
                >
                  {item.label}
                  {isActive(item.to) && (
                    <span className="absolute inset-x-3.5 bottom-0 h-[3px] rounded-t-full bg-primary" />
                  )}
                </Link>
              ))}
          </nav>

          <div className="ml-auto shrink-0 flex items-center gap-1.5 md:gap-2">
            <GlobalStoreSelector />

            {/* User Menu Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="rounded-full border-border/80 h-9 w-9 p-0"
                  aria-label="Konto"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                    {initials}
                  </div>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-2 py-1.5">
                  <p className="text-sm font-medium">{user?.display_name}</p>
                  <p className="text-xs text-coop-gray-900">
                    {user?.hierarchy_level
                      ? (HIERARCHY_LABELS[user.hierarchy_level] ??
                        ROLE_LABELS[user.role] ??
                        user.role)
                      : user?.role
                        ? (ROLE_LABELS[user.role] ?? user.role)
                        : ""}
                  </p>
                  {activeStore && <p className="text-xs text-coop-gray-900">{activeStore.name}</p>}
                </div>
                <div className="md:hidden">
                  <DropdownMenuSeparator />
                  <GlobalStoreSelector inline />
                </div>
                <DropdownMenuSeparator className="md:hidden" />
                {!isPageHidden(user, "/butiksregister") && (
                  <DropdownMenuItem asChild>
                    <Link to="/butiksregister" className="cursor-pointer">
                      <Store className="mr-2 h-4 w-4" />
                      Butiksregister
                    </Link>
                  </DropdownMenuItem>
                )}
                {!isPageHidden(user, "/installningar") && (
                  <DropdownMenuItem asChild>
                    <Link to="/installningar" className="cursor-pointer">
                      <Settings className="mr-2 h-4 w-4" />
                      Inställningar
                    </Link>
                  </DropdownMenuItem>
                )}
                {isManager && (
                  <DropdownMenuItem asChild>
                    <Link to="/personal" className="cursor-pointer">
                      <User className="mr-2 h-4 w-4" />
                      Administration
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem className="cursor-pointer" onClick={openLockScreen}>
                  <ArrowLeftRight className="mr-2 h-4 w-4" />
                  Växla användare
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="cursor-pointer text-destructive focus:text-destructive"
                  onClick={handleLogout}
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Logga ut
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* Time simulation bar */}
      {simActive && (
        <div className="sticky top-14 z-30 flex items-center justify-between gap-3 border-b border-coop-orange-500/40 bg-coop-orange-500/10 px-5 py-2 text-xs font-medium text-coop-gray-1000 dark:text-coop-gray-900 md:top-16 md:px-8">
          <span>
            Tidssimulering aktiv — simulerad tid:{" "}
            <strong>
              {getSimulatedDate().toLocaleString("sv-SE", {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </strong>
          </span>
          <button
            className="rounded-full border border-coop-orange-500/40 px-3 py-1 hover:bg-coop-orange-500/20 transition-colors"
            onClick={async () => {
              await supabase.from("tasks").delete().not("parent_task_id", "is", null);
              setTimeOffsetMs(0);
              setSimActive(false);
            }}
          >
            Återställ
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main id="main-content" tabIndex={-1} className="flex-1 pb-24 md:pb-0">
        <ErrorBoundary section="Sida" storeId={activeStore?.id ?? null}>
          <Outlet />
        </ErrorBoundary>
      </main>

      <div className="pb-safe" />

      {/* Offline Snackbar */}
      <OfflineSnackbar />

      {/* Global Keyboard Shortcuts */}
      <KeyboardShortcuts />

      {/* Lock Screen Modal */}
      {lockScreenOpen && user && (
        <LockScreen
          currentUser={user}
          activeStoreId={activeStore?.id ?? null}
          onUnlock={quickSwitch}
          onCancel={closeLockScreen}
        />
      )}

      {/* Övrigt Mobile Drawer */}
      {moreOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[250] md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div className="absolute inset-0 bg-coop-svart/40 backdrop-blur-sm" />
          <div
            className="absolute bottom-0 left-0 right-0 rounded-t-3xl border-t border-border/60 bg-coop-gray-100 pb-safe shadow-xl animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <span className="text-sm font-semibold text-coop-gray-900">Övrigt</span>
              <button
                onClick={() => setMoreOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-coop-gray-900"
                aria-label="Stäng meny"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 px-4 pb-6 pt-2">
              {moreRoutes.map(({ to, label, Icon }) => (
                <Link
                  key={to}
                  to={to}
                  onClick={() => setMoreOpen(false)}
                  className={cn(
                    "flex flex-col items-center gap-2 rounded-2xl border border-border/60 px-3 py-4 transition-colors",
                    isActive(to)
                      ? "bg-primary/10 border-primary/30 text-primary"
                      : "bg-muted/30 text-coop-gray-900 hover:bg-muted/60",
                  )}
                >
                  <Icon className="h-6 w-6" />
                  <span className="text-[11px] font-medium text-center leading-tight">{label}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
