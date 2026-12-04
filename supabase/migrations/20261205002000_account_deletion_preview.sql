-- Read-only inventory for an authenticated barbershop owner.
-- This function returns aggregate counts only and never changes or deletes data.
CREATE OR REPLACE FUNCTION public.preview_my_barbershop_deletion()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_shop_id uuid;
  v_shop_name text;
  v_shop_slug text;
  v_records jsonb;
  v_files jsonb;
  v_blockers jsonb := '[]'::jsonb;
  v_warnings jsonb := '[]'::jsonb;
  v_shop_status_history integer := 0;
  v_owner_status_history integer := 0;
  v_customer_links_other_shops integer := 0;
  v_appointment_history integer := 0;
  v_support_tickets integer := 0;
  v_support_messages integer := 0;
  v_support_attachments integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'É necessário entrar na conta para consultar a prévia.'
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

  SELECT jsonb_build_object(
    'barbers', (SELECT count(*)::integer FROM public.barbers x WHERE x.barbershop_id = v_shop_id),
    'services', (SELECT count(*)::integer FROM public.services x WHERE x.barbershop_id = v_shop_id),
    'customers', (SELECT count(*)::integer FROM public.customers x WHERE x.barbershop_id = v_shop_id),
    'appointments', (SELECT count(*)::integer FROM public.appointments x WHERE x.barbershop_id = v_shop_id),
    'appointment_history', (SELECT count(*)::integer FROM public.appointment_history x WHERE x.barbershop_id = v_shop_id),
    'status_history', (SELECT count(*)::integer FROM public.barbershop_status_history x WHERE x.barbershop_id = v_shop_id),
    'expenses', (SELECT count(*)::integer FROM public.expenses x WHERE x.barbershop_id = v_shop_id),
    'notifications', (SELECT count(*)::integer FROM public.notifications x WHERE x.barbershop_id = v_shop_id),
    'weekly_shop_hours', (SELECT count(*)::integer FROM public.barbershop_weekly_hours x WHERE x.barbershop_id = v_shop_id),
    'weekly_barber_hours', (SELECT count(*)::integer FROM public.barber_weekly_hours x WHERE x.barbershop_id = v_shop_id),
    'daily_barber_availability', (SELECT count(*)::integer FROM public.barber_daily_availability x WHERE x.barbershop_id = v_shop_id),
    'barber_time_blocks', (SELECT count(*)::integer FROM public.barber_time_blocks x WHERE x.barbershop_id = v_shop_id),
    'support_tickets', (SELECT count(*)::integer FROM public.support_tickets x WHERE x.barbershop_id = v_shop_id),
    'support_messages', (
      SELECT count(*)::integer
      FROM public.support_messages m
      JOIN public.support_tickets t ON t.id = m.ticket_id
      WHERE t.barbershop_id = v_shop_id
    ),
    'support_attachments', (
      SELECT count(*)::integer
      FROM public.support_attachments a
      JOIN public.support_tickets t ON t.id = a.ticket_id
      WHERE t.barbershop_id = v_shop_id
    )
  ) INTO v_records;

  SELECT count(*)::integer INTO v_shop_status_history
  FROM public.barbershop_status_history h
  WHERE h.barbershop_id = v_shop_id;

  SELECT count(*)::integer INTO v_owner_status_history
  FROM public.barbershop_status_history h
  WHERE h.actor_user_id = v_user_id;

  SELECT count(*)::integer INTO v_customer_links_other_shops
  FROM public.customers c
  WHERE c.user_id = v_user_id
    AND c.barbershop_id <> v_shop_id;

  SELECT count(*)::integer INTO v_appointment_history
  FROM public.appointment_history h
  WHERE h.barbershop_id = v_shop_id;

  SELECT count(*)::integer INTO v_support_tickets
  FROM public.support_tickets t
  WHERE t.barbershop_id = v_shop_id;

  SELECT count(*)::integer INTO v_support_messages
  FROM public.support_messages m
  JOIN public.support_tickets t ON t.id = m.ticket_id
  WHERE t.barbershop_id = v_shop_id;

  SELECT count(*)::integer INTO v_support_attachments
  FROM public.support_attachments a
  JOIN public.support_tickets t ON t.id = a.ticket_id
  WHERE t.barbershop_id = v_shop_id;

  SELECT jsonb_build_object(
    'barber_photos', (
      SELECT count(*)::integer FROM storage.objects o
      WHERE o.bucket_id = 'barber-photos' AND o.name LIKE v_shop_id::text || '/%'
    ),
    'service_photos', (
      SELECT count(*)::integer FROM storage.objects o
      WHERE o.bucket_id = 'service-photos' AND o.name LIKE v_shop_id::text || '/%'
    ),
    'shop_brand_images', (
      SELECT count(*)::integer FROM storage.objects o
      WHERE o.bucket_id = 'barbershop-logos' AND o.name LIKE v_shop_id::text || '/%'
    ),
    'support_attachments', (
      SELECT count(*)::integer
      FROM storage.objects o
      WHERE o.bucket_id = 'support-attachments'
        AND EXISTS (
          SELECT 1 FROM public.support_tickets t
          WHERE t.barbershop_id = v_shop_id
            AND o.name LIKE t.id::text || '/%'
        )
    )
  ) INTO v_files;

  IF v_shop_status_history > 0 THEN
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
      'code', 'SHOP_STATUS_HISTORY',
      'title', 'Histórico administrativo vinculado à barbearia',
      'description', 'Há registros com vínculo restritivo que precisam ser preservados ou desvinculados antes da exclusão.',
      'count', v_shop_status_history
    ));
  END IF;

  IF v_owner_status_history > 0 THEN
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
      'code', 'OWNER_STATUS_HISTORY',
      'title', 'Histórico administrativo vinculado à conta',
      'description', 'Há registros que referenciam esta conta e impediriam apagar o usuário de autenticação.',
      'count', v_owner_status_history
    ));
  END IF;

  IF v_customer_links_other_shops > 0 THEN
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
      'code', 'CUSTOMER_LINKS_OTHER_SHOPS',
      'title', 'Cadastro de cliente em outra barbearia',
      'description', 'Esta conta também está vinculada como cliente em outro estabelecimento. Essa relação precisa ser tratada sem apagar dados de terceiros.',
      'count', v_customer_links_other_shops
    ));
  END IF;

  IF v_appointment_history > 0 THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'APPOINTMENT_HISTORY_REVIEW',
      'title', 'Histórico de agendamentos para revisar',
      'description', 'O histórico pode conter nomes ou informações pessoais em campos de auditoria e precisa de anonimização adequada.',
      'count', v_appointment_history
    ));
  END IF;

  IF v_support_tickets > 0 OR v_support_messages > 0 OR v_support_attachments > 0 THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'SUPPORT_HISTORY_REVIEW',
      'title', 'Histórico de suporte para revisar',
      'description', 'Chamados, mensagens e anexos precisam de uma decisão de retenção e remoção de dados pessoais.',
      'count', v_support_tickets + v_support_messages + v_support_attachments
    ));
  END IF;

  RETURN jsonb_build_object(
    'shop', jsonb_build_object('name', v_shop_name, 'slug', v_shop_slug),
    'records', v_records,
    'files', v_files,
    'blockers', v_blockers,
    'warnings', v_warnings,
    'is_read_only', true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.preview_my_barbershop_deletion() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_my_barbershop_deletion() TO authenticated;
