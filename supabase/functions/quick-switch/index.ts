// Edge Function: quick-switch
//
// Allows rapid user switching on shared store terminals via PIN code or barcode scan.
// Issues a short-lived session (8h) and updates active_store_id.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { corsHeaders, json } from "../_shared/cors.ts";
import { authenticateAppSession, serviceRoleClient } from "../_shared/auth.ts";

// Issued quick-switch sessions last 8 hours (a full shift)
const SESSION_TTL_HOURS = 8;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    let body: {
      mode?: "lookup" | "pin" | "barcode";
      user_id?: string;
      pin?: string;
      barcode?: string;
      store_id?: string;
    };

    try {
      body = await req.json();
    } catch {
      return json({ error: "Ogiltig JSON i request-body." }, 400);
    }

    const { mode, store_id } = body;

    if (mode !== "lookup" && !store_id) {
      return json({ error: "store_id krävs." }, 400);
    }

    // Skapa databasklient med service role för autentiserings- och sessionshantering
    const supabase = serviceRoleClient();

    if (mode === "lookup") {
      if (!store_id) {
        const { data: stores, error } = await supabase
          .from("stores")
          .select("id, name, city")
          .eq("is_active", true)
          .order("name");

        if (error) {
          console.error("quick-switch store lookup failed:", error);
          return json({ error: "Butiker kunde inte hämtas." }, 500);
        }

        return json({ stores: stores ?? [] }, 200);
      }

      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(store_id)) {
        return json({ error: "Ogiltig butik." }, 400);
      }

      const { data: store, error: storeError } = await supabase
        .from("stores")
        .select("id")
        .eq("id", store_id)
        .eq("is_active", true)
        .maybeSingle();
      if (storeError) {
        console.error("quick-switch active store lookup failed:", storeError);
        return json({ error: "Butik kunde inte verifieras." }, 500);
      }
      if (!store) {
        return json({ error: "Butiken hittades inte." }, 404);
      }

      const { data: assignments, error: assignmentsError } = await supabase
        .from("user_stores")
        .select("user_id")
        .eq("store_id", store_id);
      if (assignmentsError) {
        console.error("quick-switch user assignment lookup failed:", assignmentsError);
        return json({ error: "Användare kunde inte hämtas." }, 500);
      }

      const { data: primaryUsers, error: primaryUsersError } = await supabase
        .from("app_users")
        .select("id")
        .eq("store_id", store_id)
        .eq("is_active", true);
      if (primaryUsersError) {
        console.error("quick-switch primary user lookup failed:", primaryUsersError);
        return json({ error: "Användare kunde inte hämtas." }, 500);
      }

      const userIds = [
        ...new Set([
          ...(assignments ?? []).map((assignment) => assignment.user_id),
          ...(primaryUsers ?? []).map((user) => user.id),
        ]),
      ];

      if (userIds.length === 0) {
        return json({ users: [] }, 200);
      }

      const { data: users, error: usersError } = await supabase
        .from("app_users")
        .select("id, display_name, role, hierarchy_level, quick_pin_hash, barcode_id")
        .in("id", userIds)
        .eq("is_active", true)
        .order("display_name");

      if (usersError) {
        console.error("quick-switch user lookup failed:", usersError);
        return json({ error: "Användare kunde inte hämtas." }, 500);
      }

      const session = await authenticateAppSession(req, supabase);
      return json(
        {
          users: (users ?? [])
            .filter((user) => user.role !== "admin" && user.hierarchy_level !== "admin")
            .map((user) =>
              session
                ? {
                    id: user.id,
                    display_name: user.display_name,
                    role: user.role,
                    has_pin: Boolean(user.quick_pin_hash),
                  }
                : { id: user.id, display_name: user.display_name },
            ),
        },
        200,
      );
    }

    let userId: string | null = null;
    let userData: Record<string, unknown> | null = null;

    if (mode === "barcode") {
      const { barcode } = body;
      if (!barcode) {
        return json({ error: "Streckkod saknas." }, 400);
      }

      const { data: rows } = await supabase.rpc("lookup_user_by_barcode", {
        p_barcode: barcode,
        p_store_id: store_id,
      });

      if (!rows || rows.length === 0) {
        return json({ error: "Okänd streckkod. Kontakta din chef." }, 401);
      }

      userId = rows[0].id;
      userData = rows[0];
    } else if (mode === "pin") {
      const { user_id, pin } = body;
      if (!user_id || !pin) {
        return json({ error: "user_id och pin krävs." }, 400);
      }

      // Rate limit check: verify account not locked before attempting PIN
      const { data: userCheck } = await supabase
        .from("app_users")
        .select(
          "username, failed_login_count, locked_until, store_id, role, hierarchy_level, is_active",
        )
        .eq("id", user_id)
        .single();

      if (
        !userCheck?.is_active ||
        userCheck.role === "admin" ||
        userCheck.hierarchy_level === "admin"
      ) {
        return json({ error: "Kontot kan inte använda snabb inloggning." }, 403);
      }

      if (
        userCheck &&
        userCheck.locked_until &&
        new Date(userCheck.locked_until).getTime() > Date.now()
      ) {
        return json(
          { error: "Konto låst på grund av för många misslyckade försök. Försök igen senare." },
          403,
        );
      }

      // AUTHZ-05: Verify the requested user is associated with the requested store
      const { data: userStore } = await supabase
        .from("user_stores")
        .select("store_id")
        .eq("user_id", user_id)
        .eq("store_id", store_id)
        .maybeSingle();

      if (!userStore && userCheck?.store_id !== store_id) {
        return json({ error: "Användaren tillhör inte denna butik." }, 403);
      }

      const { data: valid } = await supabase.rpc("verify_quick_pin", {
        p_user_id: user_id,
        p_pin: pin,
      });

      if (!valid) {
        // Record failed login attempt using username-based rate limit
        if (userCheck && userCheck.username) {
          await supabase.rpc("record_failed_login", { p_username: userCheck.username });
        }
        return json({ error: "Fel PIN-kod." }, 401);
      }

      const { data: user } = await supabase
        .from("app_users")
        .select(
          "id, username, display_name, role, hierarchy_level, role_manually_set, employee_group, store_id, active_store_id, must_change_password, last_login, created_at, hidden_pages",
        )
        .eq("id", user_id)
        .eq("is_active", true)
        .maybeSingle();

      if (!user) {
        return json({ error: "Användaren hittades inte." }, 401);
      }

      userId = user.id;
      userData = user;
    } else {
      return json({ error: "Ogiltigt mode." }, 400);
    }

    if (!userId || !userData) {
      return json({ error: "Autentisering misslyckades." }, 401);
    }

    if (mode === "barcode") {
      const { data: account, error: accountError } = await supabase
        .from("app_users")
        .select("role, hierarchy_level, is_active")
        .eq("id", userId)
        .maybeSingle();
      if (accountError) {
        console.error("quick-switch barcode account lookup failed:", accountError);
        return json({ error: "Kontot kunde inte verifieras." }, 500);
      }
      if (!account?.is_active) {
        return json({ error: "Användaren hittades inte." }, 401);
      }
      userData = { ...userData, ...account };
    }

    if (userData.role === "admin" || userData.hierarchy_level === "admin") {
      return json({ error: "Administratörer loggar in med användarnamn och lösenord." }, 403);
    }

    // Issue a new limited session (8h TTL)
    const token = crypto.randomUUID() + "-qs-" + Date.now();
    const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000).toISOString();

    await supabase.from("app_sessions").insert({
      user_id: userId,
      token,
      expires_at: expiresAt,
    });

    // Update last_login and set active_store_id
    await supabase
      .from("app_users")
      .update({
        last_login: new Date().toISOString(),
        active_store_id: store_id,
        must_change_password: false,
      })
      .eq("id", userId);

    // Ensure hidden_pages is available even if lookup_user_by_barcode didn't include it
    let hiddenPages = Array.isArray(userData.hidden_pages) ? userData.hidden_pages : null;
    if (hiddenPages === null) {
      const { data: hpRow } = await supabase
        .from("app_users")
        .select("hidden_pages")
        .eq("id", userId)
        .maybeSingle();
      hiddenPages = Array.isArray(hpRow?.hidden_pages) ? hpRow.hidden_pages : [];
    }

    const appUser = {
      id: userData.id,
      username: userData.username,
      display_name: userData.display_name,
      role: userData.role,
      role_manually_set: userData.role_manually_set ?? false,
      employee_group: userData.employee_group ?? "",
      store_id: userData.store_id ?? null,
      active_store_id: store_id,
      is_active: true,
      must_change_password: false,
      last_login: userData.last_login,
      created_at: userData.created_at,
      hierarchy_level: userData.hierarchy_level ?? null,
      hidden_pages: hiddenPages,
    };

    return json({ user: appUser, token }, 200);
  } catch (err) {
    console.error("quick-switch error:", err);
    return json({ error: "Ett fel uppstod. Försök igen." }, 500);
  }
});
