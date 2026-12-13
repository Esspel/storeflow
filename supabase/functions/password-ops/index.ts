// Edge Function: password-ops
//
// Server-side password/PIN operations for the Storeflow app login system.
// Replaces direct client calls to the verify_password/hash_password RPCs
// (anon key is public, so those must never be reachable from the browser).
//
// All actions require a valid app session (x-session-token header).
// Actions:
//   - "change_password": { current_password, new_password }
//       Verifies the current password server-side, then sets the new hash.
//       Wrong current password counts toward the account lockout.
//   - "hash": { password }
//       Returns a bcrypt hash for admin-set flows (create user, reset
//       password, set PIN). Caller must hold admin/manager role, or be
//       hashing their own PIN (pin: true).

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { corsHeaders, json } from "../_shared/cors.ts";
import { authenticateAppSession, serviceRoleClient } from "../_shared/auth.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const session = await authenticateAppSession(req);
    if (!session) {
      return json({ error: "Ogiltig session. Logga in igen." }, 401);
    }

    let body: {
      action?: string;
      current_password?: string;
      new_password?: string;
      password?: string;
      pin?: boolean;
    };
    try {
      body = await req.json();
    } catch {
      return json({ error: "Ogiltig JSON i request-body." }, 400);
    }

    const supabase = serviceRoleClient();
    const { action } = body;

    if (action === "change_password") {
      const { current_password, new_password } = body;
      if (!current_password || !new_password) {
        return json({ error: "Nuvarande och nytt lösenord krävs." }, 400);
      }
      if (new_password.length < 6) {
        return json({ error: "Lösenordet måste vara minst 6 tecken." }, 400);
      }

      const { data: user } = await supabase
        .from("app_users")
        .select("username, password_hash")
        .eq("id", session.userId)
        .maybeSingle();
      if (!user) {
        return json({ error: "Användaren hittades inte." }, 404);
      }

      const { data: verified } = await supabase.rpc("verify_password", {
        plain_password: current_password,
        hashed_password: user.password_hash,
      });
      if (!verified) {
        await supabase.rpc("record_failed_login", { p_username: user.username });
        return json({ error: "Nuvarande lösenord är fel." }, 401);
      }

      const { data: hash } = await supabase.rpc("hash_password", {
        plain_password: new_password,
      });
      if (!hash) {
        return json({ error: "Kunde inte generera lösenordshash." }, 500);
      }

      const { error: updateErr } = await supabase
        .from("app_users")
        .update({ password_hash: hash, must_change_password: false })
        .eq("id", session.userId);
      if (updateErr) {
        return json({ error: "Kunde inte spara lösenordet." }, 500);
      }

      return json({ ok: true }, 200);
    }

    if (action === "hash") {
      const { password, pin } = body;
      if (!password) {
        return json({ error: "Lösenord krävs." }, 400);
      }
      const isPrivileged = session.role === "admin" || session.role === "manager";
      if (!isPrivileged && !pin) {
        return json({ error: "Endast administratörer kan skapa lösenord." }, 403);
      }

      const { data: hash } = await supabase.rpc("hash_password", {
        plain_password: password,
      });
      if (!hash) {
        return json({ error: "Kunde inte generera lösenordshash." }, 500);
      }

      return json({ hash }, 200);
    }

    return json({ error: "Okänd åtgärd." }, 400);
  } catch (err) {
    console.error("password-ops error:", err);
    return json({ error: "Ett fel uppstod. Försök igen." }, 500);
  }
});
