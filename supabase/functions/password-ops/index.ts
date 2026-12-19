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
      barcode?: string;
      target_user_id?: string;
      store_ids?: string[];
    };
    try {
      body = await req.json();
    } catch {
      return json({ error: "Ogiltig JSON i request-body." }, 400);
    }

    const supabase = serviceRoleClient();
    const { action } = body;

    if (action === "credential_status") {
      const { data: user, error } = await supabase
        .from("app_users")
        .select("quick_pin_hash, barcode_id")
        .eq("id", session.userId)
        .maybeSingle();
      if (error) {
        console.error("credential status lookup failed:", error);
        return json({ error: "Kunde inte hämta inloggningsstatus." }, 500);
      }
      if (!user) return json({ error: "Användaren hittades inte." }, 404);
      return json(
        { has_pin: Boolean(user.quick_pin_hash), has_barcode: Boolean(user.barcode_id) },
        200,
      );
    }

    if (action === "check_barcode") {
      const barcode = body.barcode?.trim();
      if (!barcode || barcode.length > 128) {
        return json({ error: "Ange ett giltigt streckkods-ID." }, 400);
      }

      const isPrivileged = session.role === "admin" || session.role === "manager";
      const targetUserId = body.target_user_id ?? session.userId;
      if (!isPrivileged && targetUserId !== session.userId) {
        return json({ error: "Behörighet saknas." }, 403);
      }

      const { data: target, error: targetError } = await supabase
        .from("app_users")
        .select("id, store_id")
        .eq("id", targetUserId)
        .maybeSingle();
      if (targetError) {
        console.error("barcode target lookup failed:", targetError);
        return json({ error: "Användaren kunde inte verifieras." }, 500);
      }
      if (!target) return json({ error: "Användaren hittades inte." }, 404);

      const { data: targetAssignments, error: targetAssignmentsError } = await supabase
        .from("user_stores")
        .select("store_id")
        .eq("user_id", targetUserId);
      if (targetAssignmentsError) {
        console.error("barcode target store lookup failed:", targetAssignmentsError);
        return json({ error: "Butikstillhörighet kunde inte verifieras." }, 500);
      }

      const requestedStoreIds = new Set(
        body.store_ids ?? [
          ...(targetAssignments ?? []).map((assignment) => assignment.store_id),
          ...(target.store_id ? [target.store_id] : []),
        ],
      );

      if ([...requestedStoreIds].some((id) => !/^[0-9a-f-]{36}$/i.test(id))) {
        return json({ error: "Ogiltig butik." }, 400);
      }

      if (!isPrivileged) {
        const { data: callerAssignments, error: callerAssignmentsError } = await supabase
          .from("user_stores")
          .select("store_id")
          .eq("user_id", session.userId);
        if (callerAssignmentsError) {
          console.error("barcode caller store lookup failed:", callerAssignmentsError);
          return json({ error: "Behörighet kunde inte verifieras." }, 500);
        }

        const callerStoreIds = new Set([
          ...(callerAssignments ?? []).map((assignment) => assignment.store_id),
          ...(session.storeId ? [session.storeId] : []),
        ]);
        if ([...requestedStoreIds].some((id) => !callerStoreIds.has(id))) {
          return json({ error: "Du saknar behörighet för vald butik." }, 403);
        }
      } else if (session.role === "manager") {
        const { data: callerAssignments, error: callerAssignmentsError } = await supabase
          .from("user_stores")
          .select("store_id")
          .eq("user_id", session.userId);
        if (callerAssignmentsError) {
          console.error("barcode caller store lookup failed:", callerAssignmentsError);
          return json({ error: "Behörighet kunde inte verifieras." }, 500);
        }

        const callerStoreIds = new Set([
          ...(callerAssignments ?? []).map((assignment) => assignment.store_id),
          ...(session.storeId ? [session.storeId] : []),
        ]);
        if (
          targetUserId !== session.userId &&
          ![...(targetAssignments ?? []).map((assignment) => assignment.store_id), target.store_id]
            .filter(Boolean)
            .some((id) => callerStoreIds.has(id as string))
        ) {
          return json({ error: "Du saknar behörighet för användaren." }, 403);
        }
        if ([...requestedStoreIds].some((id) => !callerStoreIds.has(id))) {
          return json({ error: "Du saknar behörighet för vald butik." }, 403);
        }
      }

      let candidateQuery = supabase
        .from("app_users")
        .select("id, store_id")
        .eq("barcode_id", barcode);
      if (targetUserId) candidateQuery = candidateQuery.neq("id", targetUserId);
      const { data: candidates, error: candidateError } = await candidateQuery;
      if (candidateError) {
        console.error("barcode uniqueness lookup failed:", candidateError);
        return json({ error: "Streckkoden kunde inte verifieras." }, 500);
      }

      if (!candidates?.length) return json({ available: true }, 200);
      if (requestedStoreIds.size === 0) return json({ available: false }, 200);

      const candidateIds = candidates.map((candidate) => candidate.id);
      const { data: assignments, error: assignmentsError } = await supabase
        .from("user_stores")
        .select("user_id")
        .in("user_id", candidateIds)
        .in("store_id", [...requestedStoreIds]);
      if (assignmentsError) {
        console.error("barcode assignment uniqueness lookup failed:", assignmentsError);
        return json({ error: "Streckkoden kunde inte verifieras." }, 500);
      }

      const duplicate = (assignments ?? []).length > 0 ||
        candidates.some((candidate) => candidate.store_id && requestedStoreIds.has(candidate.store_id));
      return json({ available: !duplicate }, 200);
    }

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
