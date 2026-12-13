-- ============================================================================
-- MIGRATION: Atomic import RPCs (delivery notes, delivery plans, schedules)
-- DESKRIPTION: Ersätter klient-side delete+insert-sekvenser med transaktionella
--   RPC-anrop så en misslyckad import aldrig lämnar halvraderade data.
--   SECURITY INVOKER: RLS på måltabellerna gäller fortfarande för anroparen.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. replace_store_deliveries — ersätt leveransrader för givna leveransnummer
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.replace_store_deliveries(
  p_store_id uuid,
  p_delivery_numbers text[],
  p_rows jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_count integer;
BEGIN
  IF app_current_user_id() IS NULL THEN
    RAISE EXCEPTION 'no valid session' USING ERRCODE = '28000';
  END IF;

  IF coalesce(array_length(p_delivery_numbers, 1), 0) > 0 THEN
    DELETE FROM public.store_product_deliveries
    WHERE store_id = p_store_id
      AND delivery_number = ANY (p_delivery_numbers);
  END IF;

  INSERT INTO public.store_product_deliveries (
    sap_article_id, store_id, arrival_date, best_before_date, quantity, status,
    delivery_number, order_number, order_line, pallet_number, product_name,
    brand, bnr, content, order_quantity, order_unit, unit_conversion,
    actual_weight_kg, price_per_delivery_unit, total_price, category,
    expected_quantity, delivery_status
  )
  SELECT
    r.sap_article_id,
    p_store_id,
    r.arrival_date,
    r.best_before_date,
    coalesce(r.quantity, 0),
    coalesce(nullif(r.status, ''), 'Levererad'),
    r.delivery_number,
    r.order_number,
    r.order_line::integer,
    r.pallet_number,
    r.product_name,
    r.brand,
    r.bnr,
    r.content,
    r.order_quantity,
    r.order_unit,
    r.unit_conversion,
    r.actual_weight_kg,
    r.price_per_delivery_unit,
    r.total_price,
    r.category,
    r.expected_quantity,
    r.delivery_status
  FROM jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) AS r(
    sap_article_id text,
    arrival_date timestamptz,
    best_before_date timestamptz,
    quantity integer,
    status text,
    delivery_number text,
    order_number text,
    order_line text,
    pallet_number text,
    product_name text,
    brand text,
    bnr text,
    content text,
    order_quantity text,
    order_unit text,
    unit_conversion text,
    actual_weight_kg text,
    price_per_delivery_unit text,
    total_price text,
    category text,
    expected_quantity text,
    delivery_status text
  )
  WHERE r.sap_article_id IS NOT NULL AND r.sap_article_id <> '';

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.replace_store_deliveries(uuid, text[], jsonb)
  TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. replace_delivery_plan — ersätt leveransplan + entries för butik/vecka/år
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.replace_delivery_plan(
  p_store_id uuid,
  p_week_number integer,
  p_year integer,
  p_imported_by uuid,
  p_filename text,
  p_is_special_week boolean,
  p_holiday_name text,
  p_is_default_template boolean,
  p_notes text,
  p_entries jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_plan_id uuid;
BEGIN
  IF app_current_user_id() IS NULL THEN
    RAISE EXCEPTION 'no valid session' USING ERRCODE = '28000';
  END IF;

  DELETE FROM public.delivery_entries
  WHERE plan_id IN (
    SELECT id FROM public.delivery_plans
    WHERE store_id = p_store_id
      AND week_number = p_week_number
      AND year = p_year
  );

  DELETE FROM public.delivery_plans
  WHERE store_id = p_store_id
    AND week_number = p_week_number
    AND year = p_year;

  INSERT INTO public.delivery_plans (
    store_id, week_number, year, imported_by, filename,
    is_special_week, holiday_name, is_default_template, notes
  )
  VALUES (
    p_store_id, p_week_number, p_year, p_imported_by, p_filename,
    coalesce(p_is_special_week, false), p_holiday_name,
    coalesce(p_is_default_template, false), p_notes
  )
  RETURNING id INTO v_plan_id;

  INSERT INTO public.delivery_entries (
    plan_id, delivery_day, delivery_time, order_day, stop_time,
    flow_name, supplier, delivery_date
  )
  SELECT
    v_plan_id,
    coalesce(r.delivery_day, ''),
    coalesce(r.delivery_time, ''),
    coalesce(r.order_day, ''),
    coalesce(r.stop_time, ''),
    coalesce(r.flow_name, ''),
    coalesce(r.supplier, ''),
    r.delivery_date::date
  FROM jsonb_to_recordset(coalesce(p_entries, '[]'::jsonb)) AS r(
    delivery_day text,
    delivery_time text,
    order_day text,
    stop_time text,
    flow_name text,
    supplier text,
    delivery_date text
  );

  RETURN v_plan_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.replace_delivery_plan(uuid, integer, integer, uuid, text, boolean, text, boolean, text, jsonb)
  TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. import_schedule_week — importera en schemavecka atomiskt
--    p_employees: [{ employee_nr, employee_name, employee_group,
--                    employee_category, employment_percent, work_time_week }]
--    p_shifts:    [{ employee_nr, day_date, start_time, stop_time,
--                    start_time_utc, stop_time_utc, shift_name,
--                    shift_description, color, gross_minutes, net_minutes,
--                    break_minutes, break_windows, deviation_cause,
--                    is_absence_day, is_lended, is_borrowed, shift_link,
--                    is_shadow_shift, is_preliminary, is_zero_schedule_day }]
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.import_schedule_week(
  p_store_id uuid,
  p_week_start_date date,
  p_week_number integer,
  p_year integer,
  p_imported_by uuid,
  p_filename text,
  p_employees jsonb,
  p_shifts jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_import_id uuid;
BEGIN
  IF app_current_user_id() IS NULL THEN
    RAISE EXCEPTION 'no valid session' USING ERRCODE = '28000';
  END IF;

  DELETE FROM public.schedule_shifts
  WHERE import_id IN (
    SELECT id FROM public.schedule_imports
    WHERE store_id = p_store_id
      AND week_number = p_week_number
      AND year = p_year
  );

  DELETE FROM public.schedule_employees
  WHERE import_id IN (
    SELECT id FROM public.schedule_imports
    WHERE store_id = p_store_id
      AND week_number = p_week_number
      AND year = p_year
  );

  DELETE FROM public.schedule_imports
  WHERE store_id = p_store_id
    AND week_number = p_week_number
    AND year = p_year;

  INSERT INTO public.schedule_imports (
    store_id, week_start_date, week_number, year, imported_by, filename,
    raw_employee_count
  )
  VALUES (
    p_store_id, p_week_start_date, p_week_number, p_year, p_imported_by,
    p_filename, coalesce(jsonb_array_length(coalesce(p_employees, '[]'::jsonb)), 0)
  )
  RETURNING id INTO v_import_id;

  INSERT INTO public.schedule_employees (
    import_id, employee_nr, employee_name, employee_group,
    employee_category, employment_percent, work_time_week
  )
  SELECT
    v_import_id,
    e.employee_nr,
    coalesce(e.employee_name, ''),
    coalesce(e.employee_group, ''),
    coalesce(e.employee_category, ''),
    e.employment_percent::numeric,
    e.work_time_week::numeric
  FROM jsonb_to_recordset(coalesce(p_employees, '[]'::jsonb)) AS e(
    employee_nr text,
    employee_name text,
    employee_group text,
    employee_category text,
    employment_percent text,
    work_time_week text
  )
  WHERE e.employee_nr IS NOT NULL AND e.employee_nr <> '';

  INSERT INTO public.schedule_shifts (
    schedule_employee_id, import_id, day_date, start_time, stop_time,
    start_time_utc, stop_time_utc, shift_name, shift_description, color,
    gross_minutes, net_minutes, break_minutes, break_windows,
    deviation_cause, is_absence_day, is_lended, is_borrowed, shift_link,
    is_shadow_shift, is_preliminary, is_zero_schedule_day
  )
  SELECT
    se.id,
    v_import_id,
    s.day_date::date,
    s.start_time::time,
    s.stop_time::time,
    nullif(s.start_time_utc, '')::timestamptz,
    nullif(s.stop_time_utc, '')::timestamptz,
    coalesce(s.shift_name, ''),
    coalesce(s.shift_description, ''),
    coalesce(nullif(s.color, ''), '#4CAF50'),
    coalesce(s.gross_minutes::integer, 0),
    coalesce(s.net_minutes::integer, 0),
    coalesce(s.break_minutes::integer, 0),
    coalesce(s.break_windows, '[]'::jsonb),
    coalesce(s.deviation_cause, ''),
    coalesce(s.is_absence_day, false),
    coalesce(s.is_lended, false),
    coalesce(s.is_borrowed, false),
    coalesce(s.shift_link, ''),
    coalesce(s.is_shadow_shift, false),
    coalesce(s.is_preliminary, false),
    coalesce(s.is_zero_schedule_day, false)
  FROM jsonb_to_recordset(coalesce(p_shifts, '[]'::jsonb)) AS s(
    employee_nr text,
    day_date text,
    start_time text,
    stop_time text,
    start_time_utc text,
    stop_time_utc text,
    shift_name text,
    shift_description text,
    color text,
    gross_minutes text,
    net_minutes text,
    break_minutes text,
    break_windows jsonb,
    deviation_cause text,
    is_absence_day boolean,
    is_lended boolean,
    is_borrowed boolean,
    shift_link text,
    is_shadow_shift boolean,
    is_preliminary boolean,
    is_zero_schedule_day boolean
  )
  JOIN public.schedule_employees se
    ON se.import_id = v_import_id
   AND se.employee_nr = s.employee_nr
  WHERE s.day_date IS NOT NULL AND s.day_date <> '';

  RETURN v_import_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.import_schedule_week(uuid, date, integer, integer, uuid, text, jsonb, jsonb)
  TO anon, authenticated;

COMMIT;
