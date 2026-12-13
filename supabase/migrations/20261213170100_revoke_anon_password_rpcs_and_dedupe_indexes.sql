-- ============================================================================
-- MIGRATION: Revoke anon password RPCs + race-dedupe unique indexes
-- DESKRIPTION:
--   1) verify_password/hash_password återkallas från anon/PUBLIC. Klienten
--      anropar dem aldrig mer direkt — all lösenordsverifiering/hashing sker
--      i edge-funktionen password-ops med service_role.
--   2) Partiella unique-index mot dubbletter vid samtidiga importflöden:
--      tasks(delivery_entry_id, due_date) och
--      reclamations(store_id, sap_article_id, delivery_number).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Återkalla anon/PUBLIC på lösenordsfunktionerna (service_role behålls)
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.verify_password(text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.hash_password(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_password(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.hash_password(text) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Avduppa tasks per (delivery_entry_id, due_date) — behåll äldsta raden
-- ----------------------------------------------------------------------------
DELETE FROM tasks t
USING (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY delivery_entry_id, due_date
           ORDER BY created_at ASC NULLS LAST, id
         ) AS rn
  FROM tasks
  WHERE delivery_entry_id IS NOT NULL
) ranked
WHERE t.id = ranked.id AND ranked.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS tasks_delivery_entry_due_unique
  ON tasks (delivery_entry_id, due_date)
  WHERE delivery_entry_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Avduppa reclamations per (store_id, sap_article_id, delivery_number)
-- ----------------------------------------------------------------------------
DELETE FROM reclamations r
USING (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY store_id, sap_article_id, delivery_number
           ORDER BY created_at ASC NULLS LAST, id
         ) AS rn
  FROM reclamations
  WHERE delivery_number IS NOT NULL
) ranked
WHERE r.id = ranked.id AND ranked.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS reclamations_store_sap_delivery_unique
  ON reclamations (store_id, sap_article_id, delivery_number)
  WHERE delivery_number IS NOT NULL;

COMMIT;
