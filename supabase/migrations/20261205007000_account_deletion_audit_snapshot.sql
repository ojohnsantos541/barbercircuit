-- Extend deletion audit with a minimal historical snapshot.
-- Existing rows intentionally remain NULL: deleted shop names cannot be
-- reconstructed safely after the source row has been removed.
ALTER TABLE public.account_deletion_requests
  ADD COLUMN IF NOT EXISTS barbershop_name text,
  ADD COLUMN IF NOT EXISTS barbershop_slug text,
  ADD COLUMN IF NOT EXISTS deletion_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS deletion_report jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.account_deletion_requests
  DROP CONSTRAINT IF EXISTS account_deletion_requests_deletion_report_object;
ALTER TABLE public.account_deletion_requests
  ADD CONSTRAINT account_deletion_requests_deletion_report_object
  CHECK (jsonb_typeof(deletion_report) = 'object');

COMMENT ON COLUMN public.account_deletion_requests.barbershop_name IS
  'Barbershop display name captured when the deletion request is created; historical snapshot.';
COMMENT ON COLUMN public.account_deletion_requests.barbershop_slug IS
  'Barbershop public slug captured when the deletion request is created; historical snapshot.';
COMMENT ON COLUMN public.account_deletion_requests.deletion_started_at IS
  'Timestamp when the deletion execution actually starts.';
COMMENT ON COLUMN public.account_deletion_requests.deletion_report IS
  'Structured, non-secret execution report. Counts must distinguish planned, deleted, anonymized and failed operations.';

CREATE OR REPLACE FUNCTION public.request_my_barbershop_deletion()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_shop_id uuid;
  v_shop_name text;
  v_shop_slug text;
  v_request_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'É necessário entrar na conta para solicitar a exclusão.'
      USING ERRCODE = '42501';
  END IF;

  SELECT b.id, b.name, b.slug
    INTO v_shop_id, v_shop_name, v_shop_slug
  FROM public.barbershops b
  WHERE b.owner_user_id = v_user_id
  ORDER BY b.created_at
  LIMIT 1;

  IF v_shop_id IS NULL THEN
    RAISE EXCEPTION 'Nenhuma barbearia foi encontrada para esta conta.'
      USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.account_deletion_requests r
    WHERE r.barbershop_id = v_shop_id
      AND r.status IN ('pending', 'under_review')
  ) THEN
    RAISE EXCEPTION 'Já existe uma solicitação de exclusão em análise.'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.account_deletion_requests (
    requester_user_id,
    barbershop_id,
    barbershop_name,
    barbershop_slug,
    deletion_report
  )
  VALUES (
    v_user_id,
    v_shop_id,
    v_shop_name,
    v_shop_slug,
    jsonb_build_object(
      'schema_version', 1,
      'request_snapshot_captured', true,
      'execution_started', false
    )
  )
  RETURNING id INTO v_request_id;

  RETURN v_request_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.request_my_barbershop_deletion() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_my_barbershop_deletion() TO authenticated;

-- Atomically reserve an open deletion request so concurrent Edge Function
-- invocations cannot execute destructive steps for the same account.
CREATE OR REPLACE FUNCTION public.claim_account_deletion_execution(
  p_request_id uuid,
  p_requester_user_id uuid,
  p_started_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.account_deletion_requests%ROWTYPE;
  v_report jsonb;
BEGIN
  SELECT r.*
    INTO v_request
  FROM public.account_deletion_requests r
  WHERE r.id = p_request_id
    AND r.requester_user_id = p_requester_user_id
    AND r.status IN ('pending', 'under_review')
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  v_report := COALESCE(v_request.deletion_report, '{}'::jsonb);
  IF v_report->>'execution_status' IN ('running', 'paused', 'completed') THEN
    RETURN false;
  END IF;

  UPDATE public.account_deletion_requests
  SET status = 'under_review',
      deletion_started_at = p_started_at,
      deletion_report = v_report || jsonb_build_object(
        'schema_version', 1,
        'execution_status', 'running',
        'started_at', p_started_at,
        'steps', '{}'::jsonb,
        'files', '{}'::jsonb,
        'records', '{}'::jsonb
      ),
      resolution_note = 'Deletion execution is being recorded for administrative audit.'
  WHERE id = p_request_id;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_account_deletion_execution(uuid, uuid, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_account_deletion_execution(uuid, uuid, timestamptz)
  TO service_role;
