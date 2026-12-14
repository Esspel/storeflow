import { createFileRoute, Link } from "@tanstack/react-router";
import React, { useState, useEffect, useRef, useCallback } from "react";
import { Store, ArrowRight } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { useBarcodeScanner } from "@/hooks/use-barcode-scanner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

const QUICK_SWITCH_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/quick-switch`;
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const Route = createFileRoute("/quick-login")({
  component: QuickLoginPage,
});

function QuickLoginPage() {
  const { quickSwitch } = useAuth();
  const [userId, setUserId] = useState("");
  const [pin, setPin] = useState("");
  const [stores, setStores] = useState<{ id: string; name: string; city?: string }[]>([]);
  const [users, setUsers] = useState<{ id: string; username: string; display_name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [autoStoreName, setAutoStoreName] = useState<string | null>(null);

  // 1. Hämta butiker
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("stores").select("id, name, city").order("name");
      if (data) setStores(data);
    })();
  }, []);

  // 2. Cookie-baserad butik (tidigare IP-matchning — borttagen pga Cloudflare-proxy)
  // Funktioner deklareras före användning (getCookieStoreId används i useState-initializer)
  const COOKIE_KEY = "qf-store-id";

  function getCookieStoreId(): string {
    try {
      const match = document.cookie.match(new RegExp("(?:^|; )" + COOKIE_KEY + "=([^;]*)"));
      return match ? decodeURIComponent(match[1]) : "";
    } catch {
      return "";
    }
  }

  function setCookieStoreId(id: string) {
    document.cookie = `${COOKIE_KEY}=${encodeURIComponent(id)}; path=/; max-age=${60 * 60 * 24 * 30}`; // 30 dagar
  }

  // 2. Cookie-baserad butik
  // Sätt storeId från cookie vid init för att undvika setState i effekt
  // (automatisk butiksnamn-uppdatering hanteras i separat effekt nedan)
  // Initiera storeId från cookie (ingen setState i effekt)
  const [storeIdFromCookie] = useState(() => getCookieStoreId());

  const [storeId, setStoreId] = useState(() => storeIdFromCookie || "");

  // Uppdatera autoStoreName när butiker laddas eller cookie-butik ändras
  useEffect(() => {
    if (storeIdFromCookie) {
      const s = stores.find((st) => st.id === storeIdFromCookie);
      if (s?.name) setAutoStoreName(s.name);
    }
  }, [stores, storeIdFromCookie]);

  // 3. Spara butik i cookie när användaren väljer
  useEffect(() => {
    if (storeId) setCookieStoreId(storeId);
  }, [storeId]);

  // 3. Hämta användare för vald butik
  useEffect(() => {
    if (!storeId) {
      setUsers([]);
      setUserId("");
      return;
    }

    (async () => {
      setUserId(""); // Nollställ vald användare när butik ändras

      // Hämta användare kopplade via user_stores för butiken
      const userStoresRes = await supabase
        .from("user_stores")
        .select("user_id")
        .eq("store_id", storeId);

      const userIds = (userStoresRes.data || []).map((row: any) => row.user_id);

      // Hämta användare via direct store_id på app_users (primär butik)
      const directUsersRes = await supabase
        .from("app_users")
        .select("id, username, display_name")
        .eq("store_id", storeId)
        .eq("is_active", true);
      const usersFromStoresRes =
        userIds.length > 0
          ? await supabase
              .from("app_users")
              .select("id, username, display_name")
              .in("id", userIds)
              .eq("is_active", true)
          : { data: [] };
      const usersFromStores = usersFromStoresRes.data || [];
      const directUsers = directUsersRes.data || [];

      // Slå ihop och ta bort dubbletter baserat på id
      const combinedMap = new Map<string, { id: string; username: string; display_name: string }>();
      [...usersFromStores, ...directUsers].forEach((u) => {
        if (u && u.id) combinedMap.set(u.id, u);
      });

      const uniqueUsers = Array.from(combinedMap.values()).sort((a, b) =>
        (a.display_name || a.username).localeCompare(b.display_name || b.username),
      );

      setUsers(uniqueUsers);
    })();
  }, [storeId]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    if (!storeId) return setError("Välj en butik först.");
    if (!userId) return setError("Välj en användare.");
    if (pin.length < 4) return;

    setLoading(true);
    try {
      const res = await fetch(QUICK_SWITCH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ANON_KEY}`,
        },
        body: JSON.stringify({ mode: "pin", user_id: userId, pin, store_id: storeId }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setError(data.error || "Ogiltig PIN-kod eller butik.");
        setLoading(false);
        return;
      }

      await quickSwitch(data.user, data.token);
    } catch (err) {
      console.error(err);
      setError("Ett fel uppstod. Försök igen.");
      setLoading(false);
    }
  };

  // Dolt streckkodsstöd (samma metod som snabbbyte i LockScreen)
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const submitBarcodeRef = useRef<((barcode: string) => void) | null>(null);

  const refocusHiddenInput = useCallback(() => {
    const active = document.activeElement;
    if (
      active &&
      active !== document.body &&
      active !== hiddenInputRef.current &&
      (active.tagName === "INPUT" ||
        active.tagName === "TEXTAREA" ||
        active.tagName === "SELECT" ||
        (active as HTMLElement).isContentEditable)
    ) {
      return;
    }
    hiddenInputRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    refocusHiddenInput();
    const interval = setInterval(refocusHiddenInput, 500);
    return () => clearInterval(interval);
  }, [refocusHiddenInput]);

  const submitBarcode = useCallback(
    async (barcode: string) => {
      if (loading) return;
      if (!storeId) {
        setError("Välj en butik först.");
        return;
      }
      setError("");
      setLoading(true);
      try {
        const res = await fetch(QUICK_SWITCH_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${ANON_KEY}`,
          },
          body: JSON.stringify({ mode: "barcode", barcode, store_id: storeId }),
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          setError(data.error ?? "Okänd streckkod. Kontakta din chef.");
          setLoading(false);
          return;
        }
        await quickSwitch(data.user, data.token);
      } catch (err) {
        console.error(err);
        setError("Ett fel uppstod. Försök igen.");
        setLoading(false);
      }
    },
    [loading, storeId, quickSwitch],
  );

  useEffect(() => {
    submitBarcodeRef.current = submitBarcode;
  }, [submitBarcode]);

  const handleHiddenInputKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        const val = hiddenInputRef.current?.value.trim() ?? "";
        if (hiddenInputRef.current) hiddenInputRef.current.value = "";
        if (val.length >= 4) {
          submitBarcodeRef.current?.(val);
        }
        e.preventDefault();
      }
    },
    [],
  );

  useBarcodeScanner({
    onScan: useCallback((code: string) => {
      void submitBarcodeRef.current?.(code);
    }, []),
    acceptAlpha: true,
  });

  return (
    <div className="min-h-screen bg-coop-gray-100 flex flex-col items-center justify-center px-6 py-12">
      {/* Dolt inmatningsfält för Zebra DataWedge / streckkodsläsare */}
      <input
        ref={hiddenInputRef}
        aria-hidden="true"
        tabIndex={-1}
        inputMode="none"
        onKeyDown={handleHiddenInputKeyDown}
        onBlur={() => setTimeout(refocusHiddenInput, 50)}
        className="absolute opacity-0 pointer-events-none w-0 h-0 overflow-hidden"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl p-8 md:p-10 border border-coop-gray-200">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-coop-gron-100 text-coop-gron-700 mb-4">
            <Store size={32} />
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-coop-gray-900">
            Välj butik
          </h1>
          <p className="text-coop-gray-600 text-sm mt-2">För snabb inloggning på butiksdator</p>
          {autoStoreName && (
            <p className="text-xs text-coop-gron-700 font-medium mt-1">
              Automatiskt identifierad: {autoStoreName}
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <Label htmlFor="store" className="text-base text-coop-gray-900">
              Butik
            </Label>
            <select
              id="store"
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
              className="mt-2 w-full rounded-xl border border-coop-gray-300 bg-white px-4 py-3 text-base text-coop-gray-900 focus:outline-none focus:ring-2 focus:ring-coop-gron-500 focus:ring-offset-1"
              required
            >
              <option value="">Välj butik...</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.city ? ` (${s.city})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="user" className="text-base text-coop-gray-900">
              Användare
            </Label>
            <select
              id="user"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              disabled={!storeId}
              className="mt-2 w-full rounded-xl border border-coop-gray-300 bg-white px-4 py-3 text-base text-coop-gray-900 focus:outline-none focus:ring-2 focus:ring-coop-gron-500 focus:ring-offset-1 disabled:opacity-50"
              required
            >
              <option value="">Välj användare...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.display_name || u.username}
                </option>
              ))}
            </select>
          </div>

          {userId && (
            <div>
              <Label htmlFor="pin" className="text-base text-coop-gray-900">
                PIN-kod
              </Label>
              <div className="mt-2 text-center">
                {/* PIN dots */}
                <div className="flex justify-center gap-3 mb-3">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className={`h-3 w-3 rounded-full border-2 transition-all duration-100 ${pin.length > i ? "border-coop-gron-600 bg-coop-gron-600 scale-110" : "border-coop-gray-300 bg-transparent"}`}
                    />
                  ))}
                </div>
                <p className="text-xs text-coop-gray-600 mb-3">Ange din 4-siffriga PIN</p>
              </div>
              {/* PIN pad */}
              <div className="grid grid-cols-3 gap-3">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      if (pin.length >= 4 || loading) return;
                      setPin(pin + d);
                      setError("");
                    }}
                    disabled={loading || pin.length >= 4}
                    className="flex h-14 items-center justify-center rounded-2xl border border-coop-gray-300 bg-coop-gray-50 text-xl font-semibold text-coop-gray-900 transition-all active:scale-95 hover:bg-coop-gray-100 disabled:opacity-50"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPin("");
                    setError("");
                  }}
                  disabled={loading}
                  className="flex h-14 items-center justify-center rounded-2xl text-xs font-medium text-coop-gray-600 transition-all hover:bg-coop-gray-100 disabled:opacity-50"
                >
                  Rensa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (pin.length < 4 && !loading) setPin(pin + "0");
                    setError("");
                  }}
                  disabled={loading || pin.length >= 4}
                  className="flex h-14 items-center justify-center rounded-2xl border border-coop-gray-300 bg-coop-gray-50 text-xl font-semibold text-coop-gray-900 transition-all active:scale-95 hover:bg-coop-gray-100 disabled:opacity-50"
                >
                  0
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 border border-red-200"
              role="alert"
            >
              {error}
            </div>
          )}

          <Button
            type="submit"
            disabled={loading || !storeId || !userId || !pin || pin.length < 4}
            className="w-full h-16 rounded-2xl text-xl font-bold shadow-lg bg-coop-gron-600 hover:bg-coop-gron-700 text-white transition-all duration-200 active:scale-[0.98]"
          >
            {loading ? (
              <span className="animate-pulse">Loggar in...</span>
            ) : (
              <>
                Logga in <ArrowRight size={24} />
              </>
            )}
          </Button>
        </form>

        <div className="mt-6 pt-6 border-t border-coop-gray-200 text-center text-sm text-coop-gray-600">
          <p>Administratör?</p>
          <Link
            to="/login"
            className="text-coop-gron-700 hover:text-coop-gron-800 font-medium underline underline-offset-2"
          >
            Logga in med användarnamn och lösenord
          </Link>
        </div>
      </div>
    </div>
  );
}
