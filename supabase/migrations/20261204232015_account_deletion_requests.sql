-- Record account deletion requests without deleting data.
-- The request is tied to the authenticated owner, while IDs are intentionally
-- not foreign keys so the audit record can survive a later account deletion.
CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_user_id uuid NOT NULL,
  barbershop_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'under_review', 'approved', 'rejected', 'completed', 'cancelled')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  completed_at timestamptz,
  resolution_note text
);

CREATE UNIQUE INDEX IF NOT EXISTS account_deletion_requests_one_pending_per_shop
  ON public.account_deletion_requests (barbershop_id)
  WHERE status IN ('pending', 'under_review');

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.account_deletion_requests FROM anon, authenticated;
GRANT SELECT ON TABLE public.account_deletion_requests TO authenticated;
GRANT ALL ON TABLE public.account_deletion_requests TO service_role;

DROP POLICY IF EXISTS "Owners can view their deletion requests" ON public.account_deletion_requests;
CREATE POLICY "Owners can view their deletion requests"
  ON public.account_deletion_requests
  FOR SELECT
  TO authenticated
  USING (
    requester_user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.barbershops b
      WHERE b.id = account_deletion_requests.barbershop_id
        AND b.owner_user_id = (SELECT auth.uid())
    )
  );

CREATE OR REPLACE FUNCTION public.request_my_barbershop_deletion()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_shop_id uuid;
  v_request_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'É necessário entrar na conta para solicitar a exclusão.'
      USING ERRCODE = '42501';
  END IF;

  SELECT b.id INTO v_shop_id
  FROM public.barbershops b
  WHERE b.owner_user_id = v_user_id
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

  INSERT INTO public.account_deletion_requests (requester_user_id, barbershop_id)
  VALUES (v_user_id, v_shop_id)
  RETURNING id INTO v_request_id;

  RETURN v_request_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.request_my_barbershop_deletion() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_my_barbershop_deletion() TO authenticated;
