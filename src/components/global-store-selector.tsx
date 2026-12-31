import { useState, useEffect, useRef } from "react";
import { Building2, ChevronDown, Search, X } from "@/components/icons";
import { useAuth } from "@/lib/auth-context";
import { supabase, type Store } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface GlobalStoreSelectorProps {
  /** Inline variant for the mobile user-menu dropdown */
  inline?: boolean;
}

export function GlobalStoreSelector({ inline = false }: GlobalStoreSelectorProps) {
  const { user, userStores, activeStore, setActiveStore } = useAuth();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [allStores, setAllStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const hierarchyLevel = user?.hierarchy_level;
  const isAboveStore =
    user?.role === "admin" ||
    hierarchyLevel === "hk" ||
    hierarchyLevel === "forening" ||
    hierarchyLevel === "distrikt";

  // Only show if user has more than one store or is above-store
  const hasMultiple = userStores.length > 1 || isAboveStore;

  useEffect(() => {
    if (!open || !isAboveStore) return;
    setTimeout(() => setLoading(true), 0);
    const query =
      hierarchyLevel === "forening" && user?.forening_id
        ? supabase
            .from("stores")
            .select(
              "id, name, city, region, region_id, is_active, sap_site_id, butiks_nr, bolag, distrikt_namn, forening_id, distrikt_id",
            )
            .eq("forening_id", user.forening_id)
            .order("name")
        : hierarchyLevel === "distrikt" && user?.distrikt_id
          ? supabase
              .from("stores")
              .select(
                "id, name, city, region, region_id, is_active, sap_site_id, butiks_nr, bolag, distrikt_namn, forening_id, distrikt_id",
              )
              .eq("distrikt_id", user.distrikt_id)
              .order("name")
          : supabase
              .from("stores")
              .select(
                "id, name, city, region, region_id, is_active, sap_site_id, butiks_nr, bolag, distrikt_namn, forening_id, distrikt_id",
              )
              .order("name");
    query.then(({ data }) => {
      setTimeout(() => {
        setAllStores((data ?? []) as Store[]);
        setLoading(false);
      }, 0);
    });
  }, [open, isAboveStore, hierarchyLevel, user?.forening_id, user?.distrikt_id]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open && !inline) document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open, inline]);

  if (!hasMultiple) return null;

  const stores = (isAboveStore && allStores.length > 0 ? allStores : userStores).filter(
    (s) => s.is_active,
  );
  const filtered = search.trim()
    ? stores.filter(
        (s) =>
          s.name.toLowerCase().includes(search.toLowerCase()) ||
          s.city?.toLowerCase().includes(search.toLowerCase()) ||
          s.bolag?.toLowerCase().includes(search.toLowerCase()) ||
          s.butiks_nr?.includes(search) ||
          s.distrikt_namn?.toLowerCase().includes(search.toLowerCase()),
      )
    : stores;

  if (inline) {
    return (
      <div className="px-2 py-1">
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-coop-gray-900">
          Butik
        </p>
        <div className="mb-2 flex items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-1.5">
          <Search className="h-3 w-3 shrink-0 text-coop-gray-900" />
          <input
            type="text"
            aria-label="Sök butik"
            placeholder="Sök butik..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-transparent text-xs outline-none placeholder:text-coop-gray-900 focus-visible:ring-2 focus-visible:ring-ring"
          />
          {search && (
            <button type="button" aria-label="Rensa sökning" onClick={() => setSearch("")}>
              <X className="h-3 w-3 text-coop-gray-900" />
            </button>
          )}
        </div>
        {loading ? (
          <p className="py-2 text-center text-xs text-coop-gray-900">Laddar...</p>
        ) : (
          <div className="max-h-44 overflow-y-auto space-y-0.5">
            {filtered.map((s) => {
              const isSelected = activeStore?.id === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setActiveStore(s);
                    setSearch("");
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted/50",
                    isSelected && "bg-primary/10 text-primary font-medium",
                  )}
                >
                  <Building2
                    className={cn(
                      "h-3 w-3 shrink-0",
                      isSelected ? "text-primary" : "text-coop-gray-900",
                    )}
                  />
                  <span className="flex-1 truncate">{s.name}</span>
                  {isSelected && <span className="shrink-0 text-[10px]">Aktiv</span>}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="py-2 text-center text-xs text-coop-gray-900">Inga butiker hittades</p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative hidden md:flex">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-full border-border/80 text-xs max-w-[280px]"
      >
        <Building2 className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{activeStore?.name ?? "Välj butik"}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-coop-gray-900" />
      </Button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-80 overflow-hidden rounded-xl border border-border/60 bg-coop-gray-100 shadow-lg">
          <div className="border-b border-border/40 p-2">
            <div className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-coop-gray-900" />
              <input
                autoFocus
                type="text"
                aria-label="Sök butik"
                placeholder="Sök butik, stad, förening..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-coop-gray-900 focus-visible:ring-2 focus-visible:ring-ring"
              />
              {search && (
                <button type="button" aria-label="Rensa sökning" onClick={() => setSearch("")}>
                  <X className="h-3.5 w-3.5 text-coop-gray-900 hover:text-coop-gray-900" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto">
            {loading ? (
              <p className="px-4 py-6 text-center text-sm text-coop-gray-900">Laddar...</p>
            ) : filtered.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-coop-gray-900">
                Inga butiker hittades
              </p>
            ) : (
              filtered.map((s) => {
                const isSelected = activeStore?.id === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => {
                      setActiveStore(s);
                      setOpen(false);
                      setSearch("");
                    }}
                    className={cn(
                      "flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/50",
                      isSelected && "bg-primary/5 text-primary",
                    )}
                  >
                    <Building2
                      className={cn(
                        "mt-0.5 h-4 w-4 shrink-0",
                        isSelected ? "text-primary" : "text-coop-gray-900",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{s.name}</p>
                      <p className="truncate text-xs text-coop-gray-900">
                        {[s.butiks_nr && `#${s.butiks_nr}`, s.city, s.bolag]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    {isSelected && <span className="shrink-0 text-[10px] text-primary">Aktiv</span>}
                  </button>
                );
              })
            )}
          </div>
          <div className="border-t border-border/40 px-3 py-2">
            <p className="text-[10px] text-coop-gray-900">
              {filtered.length} butik{filtered.length !== 1 ? "er" : ""}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
