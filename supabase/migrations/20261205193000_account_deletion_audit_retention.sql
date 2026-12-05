-- Retain detailed deletion audit data for six months, then scrub personal and
-- operational details while preserving a minimal proof that the request was handled.
-- Unresolved requests and active, time-bounded legal holds are never purged.

ALTER TABLE public.account_deletion_requests
  ALTER COLUMN requester_user_id DROP NOT NULL,
  ALTER COLUMN barbershop_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS details_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS details_purged_at timestamptz,
  ADD COLUMN IF NOT EXISTS retention_hold_until timestamptz,
  ADD COLUMN IF NOT EXISTS retention_hold_reason text;

ALTER TABLE public.account_deletion_requests
  DROP CONSTRAINT IF EXISTS account_deletion_requests_retention_hold_pair;
ALTER TABLE public.account_deletion_requests
  ADD CONSTRAINT account_deletion_requests_retention_hold_pair
  CHECK (
    (retention_hold_until IS NULL AND retention_hold_reason IS NULL)
    OR (
      retention_hold_until IS NOT NULL
      AND NULLIF(btrim(retention_hold_reason), '') IS NOT NULL
    )
  );

COMMENT ON COLUMN public.account_deletion_requests.details_expires_at IS
  'Scheduled expiration of detailed audit data: six calendar months after the terminal request date.';
COMMENT ON COLUMN public.account_deletion_requests.details_purged_at IS
  'When detailed/personal audit fields were scrubbed; the minimal receipt remains.';
COMMENT ON COLUMN public.account_deletion_requests.retention_hold_until IS
  'Time-bounded legal/incident hold. Expired holds do not prevent scheduled scrubbing.';
COMMENT ON COLUMN public.account_deletion_requests.retention_hold_reason IS
  'Reason for the time-bounded retention hold; must be non-empty when a hold is set.';

-- Backfill terminal historical requests without changing the minimum receipt.
UPDATE public.account_deletion_requests
SET details_expires_at =
  COALESCE(completed_at, reviewed_at, requested_at) + interval '6 months'
WHERE status IN ('completed', 'rejected', 'cancelled')
  AND details_expires_at IS NULL;

CREATE OR REPLACE FUNCTION private.set_account_deletion_audit_expiry()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_anchor timestamptz;
BEGIN
  IF NEW.status IN ('completed', 'rejected', 'cancelled') THEN
    v_anchor := COALESCE(NEW.completed_at, NEW.reviewed_at, NEW.requested_at);
    NEW.details_expires_at := COALESCE(
      NEW.details_expires_at,
      v_anchor + interval '6 months'
    );
  ELSE
    NEW.details_expires_at := NULL;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.set_account_deletion_audit_expiry()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS set_account_deletion_audit_expiry
  ON public.account_deletion_requests;
CREATE TRIGGER set_account_deletion_audit_expiry
  BEFORE INSERT OR UPDATE OF status, completed_at, reviewed_at, requested_at
  ON public.account_deletion_requests
  FOR EACH ROW
  EXECUTE FUNCTION private.set_account_deletion_audit_expiry();

CREATE OR REPLACE FUNCTION private.purge_expired_account_deletion_audit_details(
  p_now timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_purged integer;
BEGIN
  UPDATE public.account_deletion_requests
  SET requester_user_id = NULL,
      barbershop_id = NULL,
      barbershop_name = NULL,
      barbershop_slug = NULL,
      deletion_started_at = NULL,
      resolution_note = NULL,
      deletion_report = jsonb_build_object(
        'schema_version', 1,
        'details_purged', true,
        'details_purged_at', p_now,
        'retention_period_months', 6
      ),
      details_purged_at = p_now,
      retention_hold_until = NULL,
      retention_hold_reason = NULL
  WHERE status IN ('completed', 'rejected', 'cancelled')
    AND details_expires_at IS NOT NULL
    AND details_expires_at <= p_now
    AND details_purged_at IS NULL
    AND (
      retention_hold_until IS NULL
      OR retention_hold_until <= p_now
    );

  GET DIAGNOSTICS v_purged = ROW_COUNT;
  RETURN v_purged;
END;
$function$;

REVOKE ALL ON FUNCTION private.purge_expired_account_deletion_audit_details(timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;

-- Run daily. The database job is owned by the migration executor and invokes
-- a private function; no public API or Edge Function credential is exposed.
SELECT cron.schedule(
  'barbercircuit-deletion-audit-retention',
  '25 3 * * *',
  $$SELECT private.purge_expired_account_deletion_audit_details();$$
);
