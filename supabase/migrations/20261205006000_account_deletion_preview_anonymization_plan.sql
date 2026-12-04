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

  SELECT b.id, b.name, b.slug INTO v_shop_id, v_shop_name, v_shop_slug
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
      SELECT count(*)::integer FROM public.support_messages m
      JOIN public.support_tickets t ON t.id = m.ticket_id WHERE t.barbershop_id = v_shop_id
    ),
    'support_attachments', (
      SELECT count(*)::integer FROM public.support_attachments a
      JOIN public.support_tickets t ON t.id = a.ticket_id WHERE t.barbershop_id = v_shop_id
    )
  ) INTO v_records;

  SELECT count(*)::integer INTO v_shop_status_history
  FROM public.barbershop_status_history h WHERE h.barbershop_id = v_shop_id;
  SELECT count(*)::integer INTO v_owner_status_history
  FROM public.barbershop_status_history h WHERE h.actor_user_id = v_user_id;
  SELECT count(*)::integer INTO v_customer_links_other_shops
  FROM public.customers c WHERE c.user_id = v_user_id AND c.barbershop_id <> v_shop_id;
  SELECT count(*)::integer INTO v_appointment_history
  FROM public.appointment_history h WHERE h.barbershop_id = v_shop_id;
  SELECT count(*)::integer INTO v_support_tickets
  FROM public.support_tickets t WHERE t.barbershop_id = v_shop_id;
  SELECT count(*)::integer INTO v_support_messages
  FROM public.support_messages m JOIN public.support_tickets t ON t.id = m.ticket_id
  WHERE t.barbershop_id = v_shop_id;
  SELECT count(*)::integer INTO v_support_attachments
  FROM public.support_attachments a JOIN public.support_tickets t ON t.id = a.ticket_id
  WHERE t.barbershop_id = v_shop_id;

  SELECT jsonb_build_object(
    'barber_photos', (
      SELECT count(*)::integer FROM storage.objects o
      WHERE o.bucket_id = 'barber-photos' AND o.name LIKE v_shop_id::text || '/%'
        AND o.name NOT LIKE '%/.emptyFolderPlaceholder'
    ),
    'service_photos', (
      SELECT count(*)::integer FROM storage.objects o
      WHERE o.bucket_id = 'service-photos' AND o.name LIKE v_shop_id::text || '/%'
        AND o.name NOT LIKE '%/.emptyFolderPlaceholder'
    ),
    'shop_brand_images', (
      SELECT count(*)::integer FROM storage.objects o
      WHERE o.bucket_id = 'barbershop-logos' AND o.name LIKE v_shop_id::text || '/%'
        AND o.name NOT LIKE '%/.emptyFolderPlaceholder'
    ),
    'support_attachments', (
      SELECT count(*)::integer FROM storage.objects o
      WHERE o.bucket_id = 'support-attachments'
        AND EXISTS (
          SELECT 1 FROM public.support_tickets t
          WHERE t.barbershop_id = v_shop_id AND o.name LIKE t.id::text || '/%'
        )
        AND o.name NOT LIKE '%/.emptyFolderPlaceholder'
    )
  ) INTO v_files;

  IF v_shop_status_history > 0 OR v_owner_status_history > 0 THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'STATUS_HISTORY_ANONYMIZED',
      'title', 'Histórico administrativo será preservado sem identificação pessoal',
      'description', 'Os eventos serão mantidos, mas os vínculos e justificativas pessoais serão removidos.',
      'count', v_shop_status_history + v_owner_status_history
    ));
  END IF;

  IF v_customer_links_other_shops > 0 THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'CUSTOMER_LINKS_OTHER_SHOPS_PRESERVED',
      'title', 'Cadastro em outra barbearia será preservado',
      'description', 'Somente o vínculo com o login será removido. O cadastro de cliente da outra barbearia não será apagado.',
      'count', v_customer_links_other_shops
    ));
  END IF;

  IF v_appointment_history > 0 THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'APPOINTMENT_HISTORY_ANONYMIZED',
      'title', 'Histórico de agendamentos será mantido sem dados pessoais',
      'description', 'Os eventos permanecem para auditoria, mas nomes, identificadores de pessoas e detalhes antigos/novos serão removidos.',
      'count', v_appointment_history
    ));
  END IF;

  IF v_support_tickets > 0 OR v_support_messages > 0 OR v_support_attachments > 0 THEN
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'code', 'SUPPORT_HISTORY_ANONYMIZED',
      'title', 'Histórico de suporte será anonimizado',
      'description', 'O conteúdo pessoal será substituído por texto neutro e os anexos serão removidos.',
      'count', v_support_tickets + v_support_messages + v_support_attachments
    ));
  END IF;

  RETURN jsonb_build_object(
    'shop', jsonb_build_object('name', v_shop_name, 'slug', v_shop_slug),
    'records', v_records,
    'files', v_files,
    'blockers', '[]'::jsonb,
    'warnings', v_warnings,
    'is_read_only', true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.preview_my_barbershop_deletion() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_my_barbershop_deletion() TO authenticated;
