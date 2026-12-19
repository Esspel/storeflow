import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Eye, EyeOff, KeyRound, Sparkles } from "@/components/icons";

import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { hashPassword } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

const MIN_PW_LENGTH = 12;

function LoginPage() {
  const { login, user, refreshUser, isFirstLogin, triggerFirstTimeSetup } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Forced password change state
  const [forcePwChange, setForcePwChange] = useState(false);
  const [newPw, setNewPw] = useState("");
  const [newPwConfirm, setNewPwConfirm] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await login(username, password);
      if (result.error) {
        setError(result.error);
      } else if (result.mustChangePassword) {
        setForcePwChange(true);
      } else {
        navigate({ to: "/" });
      }
    } catch (err) {
      console.error("Login error:", err);
      setError("Ett oväntat fel uppstod vid inloggning.");
    } finally {
      setLoading(false);
    }
  };

  const handleForceChangePw = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    if (newPw.length < MIN_PW_LENGTH) {
      setError(`Lösenordet måste vara minst ${MIN_PW_LENGTH} tecken.`);
      return;
    }
    if (newPw !== newPwConfirm) {
      setError("Lösenorden stämmer inte överens.");
      return;
    }
    if (!user) {
      setError("Sessionen har gångit ut. Logga in igen.");
      setForcePwChange(false);
      return;
    }

    setPwSaving(true);
    try {
      const hash = await hashPassword(newPw).catch(() => null);

      if (!hash) {
        setError("Kunde inte generera lösenordshash. Försök igen.");
        setPwSaving(false);
        return;
      }

      const { error: updateErr } = await supabase
        .from("app_users")
        .update({
          password_hash: hash,
          must_change_password: false,
        })
        .eq("id", user.id);

      if (updateErr) {
        setError("Kunde inte spara lösenordet. Försök igen.");
        setPwSaving(false);
        return;
      }

      const updatedUser = { ...user, must_change_password: false };
      refreshUser(updatedUser);

      // Show first-time setup for store managers who have never logged in
      if (updatedUser.hierarchy_level === "chef" && isFirstLogin) {
        setForcePwChange(false);
        triggerFirstTimeSetup();
      }

      navigate({ to: "/" });
    } catch (err) {
      console.error("Password update error:", err);
      setError("Ett fel uppstod när lösenordet skulle sparas.");
    } finally {
      setPwSaving(false);
    }
  };

  if (forcePwChange) {
    return (
      <div className="min-h-screen bg-coop-gray-100 flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl p-8 md:p-10 border border-coop-gray-200">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-coop-gron-100 text-coop-gron-700 mb-4">
              <KeyRound size={32} />
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-coop-gray-900">
              Byt lösenord
            </h1>
            <p className="text-coop-gray-600 text-sm mt-2">
              Välj ett nytt lösenord för att fortsätta.
            </p>
          </div>

          <form onSubmit={handleForceChangePw} className="space-y-6">
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800">
              Ditt konto kräver att du skapar ett nytt lösenord på minst {MIN_PW_LENGTH} tecken.
            </div>

            <div>
              <Label htmlFor="new-pw" className="text-base text-coop-gray-900">
                Nytt lösenord
              </Label>
              <div className="relative mt-2">
                <input
                  id="new-pw"
                  type={showNewPw ? "text" : "password"}
                  placeholder={`Minst ${MIN_PW_LENGTH} tecken`}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  required
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-coop-gray-300 bg-white px-4 py-3 pr-11 text-base text-coop-gray-900 focus:outline-none focus:ring-2 focus:ring-coop-gron-500 focus:ring-offset-1"
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-coop-gray-600 hover:text-coop-gray-900"
                  onClick={() => setShowNewPw((v) => !v)}
                  aria-label={showNewPw ? "Dölj lösenord" : "Visa lösenord"}
                  aria-pressed={showNewPw}
                >
                  {showNewPw ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
              {newPw.length > 0 && newPw.length < MIN_PW_LENGTH && (
                <p className="mt-1.5 text-xs tabular-nums text-red-700" aria-live="polite">
                  {newPw.length}/{MIN_PW_LENGTH} tecken
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="confirm-pw" className="text-base text-coop-gray-900">
                Bekräfta lösenord
              </Label>
              <input
                id="confirm-pw"
                type="password"
                placeholder="Upprepa lösenordet"
                value={newPwConfirm}
                onChange={(e) => setNewPwConfirm(e.target.value)}
                required
                autoComplete="new-password"
                className="mt-2 w-full rounded-xl border border-coop-gray-300 bg-white px-4 py-3 text-base text-coop-gray-900 focus:outline-none focus:ring-2 focus:ring-coop-gron-500 focus:ring-offset-1"
              />
              {newPwConfirm.length > 0 && newPw !== newPwConfirm && (
                <p className="mt-1.5 text-xs text-red-700" aria-live="polite">
                  Lösenorden stämmer inte överens.
                </p>
              )}
            </div>

            {error && (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 border border-red-200"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              className="w-full h-16 rounded-2xl text-xl font-bold shadow-lg bg-coop-gron-600 hover:bg-coop-gron-700 text-white transition-all duration-200 active:scale-[0.98]"
              disabled={pwSaving || newPw.length < MIN_PW_LENGTH || newPw !== newPwConfirm}
            >
              {pwSaving ? (
                <span className="animate-pulse">Sparar...</span>
              ) : (
                <>
                  Sätt nytt lösenord <ArrowRight size={24} />
                </>
              )}
            </Button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-coop-gray-100 flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl p-8 md:p-10 border border-coop-gray-200">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-coop-gron-100 text-coop-gron-700 mb-4">
            <Sparkles size={32} />
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-coop-gray-900">
            StoreFlow
          </h1>
          <p className="text-coop-gray-600 text-sm mt-2">Administratörer loggar in med lösenord</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <Label htmlFor="username" className="text-base text-coop-gray-900">
              Användarnamn
            </Label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Ange ditt användarnamn"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-2 w-full rounded-xl border border-coop-gray-300 bg-white px-4 py-3 text-base text-coop-gray-900 focus:outline-none focus:ring-2 focus:ring-coop-gron-500 focus:ring-offset-1"
              required
            />
          </div>

          <div>
            <Label htmlFor="password" className="text-base text-coop-gray-900">
              Lösenord
            </Label>
            <div className="relative mt-2">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-coop-gray-300 bg-white px-4 py-3 pr-11 text-base text-coop-gray-900 focus:outline-none focus:ring-2 focus:ring-coop-gron-500 focus:ring-offset-1"
                required
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-coop-gray-600 hover:text-coop-gray-900"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Dölj lösenord" : "Visa lösenord"}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 border border-red-200"
            >
              {error}
            </div>
          )}

          <Button
            type="submit"
            disabled={loading}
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
          <p>Medarbetare loggar in med PIN-kod eller streckkod</p>
          <Link
            to="/quick-login"
            className="text-coop-gron-700 hover:text-coop-gron-800 font-medium underline underline-offset-2"
          >
            Gå till snabb inloggning
          </Link>
        </div>
      </div>
    </div>
  );
}
