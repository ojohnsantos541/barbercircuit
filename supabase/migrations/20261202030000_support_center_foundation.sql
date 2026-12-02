-- BarberCircuit support center foundation.
-- This migration is proposed for review only; it must not be applied without
-- the user's separate, explicit approval after reviewing this exact SQL.

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  requester_type text NOT NULL
    CHECK (requester_type IN ('customer', 'shop_owner')),
  barbershop_id uuid REFERENCES public.barbershops(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  barber_id uuid REFERENCES public.barbers(id) ON DELETE SET NULL,
  subject text NOT NULL
    CHECK (char_length(trim(subject)) BETWEEN 4 AND 120),
  category text NOT NULL
    CHECK (category IN (
      'appointments',
      'account_access',
      'barbershop_profile',
      'team_and_services',
      'billing_questions',
      'technical_issue',
      'other'
    )),
  description text NOT NULL
    CHECK (char_length(trim(description)) BETWEEN 10 AND 5000),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'waiting_user', 'resolved', 'closed')),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

-- Related records may later be deleted. Their foreign keys use ON DELETE SET NULL
-- so support history remains available to the original requester. The INSERT
-- RLS policy below validates the full customer/shop/barber relationship when
-- a new ticket is created; do not add CHECK constraints that would reject the
-- intentional NULL values produced by those ON DELETE actions.

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_type text NOT NULL CHECK (sender_type IN ('requester', 'support')),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_tickets_requester_created_idx
  ON public.support_tickets (requester_user_id, created_at DESC)
  WHERE requester_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS support_tickets_status_priority_created_idx
  ON public.support_tickets (status, priority, created_at DESC);

CREATE INDEX IF NOT EXISTS support_tickets_customer_created_idx
  ON public.support_tickets (customer_id, created_at DESC)
  WHERE customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS support_tickets_barber_created_idx
  ON public.support_tickets (barber_id, created_at DESC)
  WHERE barber_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS support_tickets_shop_created_idx
  ON public.support_tickets (barbershop_id, created_at DESC)
  WHERE barbershop_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS support_messages_ticket_created_idx
  ON public.support_messages (ticket_id, created_at ASC);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

-- Do not expose support data to anonymous visitors. Authenticated users can
-- read only tickets they opened and can create tickets only for themselves.
REVOKE ALL ON TABLE public.support_tickets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.support_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.support_tickets TO authenticated;
GRANT INSERT (
  requester_user_id, requester_type, barbershop_id, customer_id, barber_id,
  subject, category, description
) ON TABLE public.support_tickets TO authenticated;
GRANT SELECT ON TABLE public.support_messages TO authenticated;
GRANT INSERT (ticket_id, sender_user_id, sender_type, body)
  ON TABLE public.support_messages TO authenticated;

DROP POLICY IF EXISTS "Requesters read own support tickets" ON public.support_tickets;
CREATE POLICY "Requesters read own support tickets"
  ON public.support_tickets
  FOR SELECT
  TO authenticated
  USING (requester_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Customers and owners create own support tickets" ON public.support_tickets;
CREATE POLICY "Customers and owners create own support tickets"
  ON public.support_tickets
  FOR INSERT
  TO authenticated
  WITH CHECK (
    requester_user_id = (SELECT auth.uid())
    AND (
      (
        requester_type = 'customer'
        AND (
          (barbershop_id IS NULL AND customer_id IS NULL AND barber_id IS NULL)
          OR EXISTS (
            SELECT 1
            FROM public.customers AS c
            WHERE c.id = customer_id
              AND c.barbershop_id = support_tickets.barbershop_id
              AND c.user_id = (SELECT auth.uid())
              AND (
                barber_id IS NULL
                OR EXISTS (
                  SELECT 1
                  FROM public.barbers AS b
                  WHERE b.id = support_tickets.barber_id
                    AND b.barbershop_id = support_tickets.barbershop_id
                )
              )
          )
        )
      )
      OR (
        requester_type = 'shop_owner'
        AND barbershop_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.barbershops AS s
          WHERE s.id = support_tickets.barbershop_id
            AND s.owner_user_id = (SELECT auth.uid())
        )
        AND (
          customer_id IS NULL
          OR EXISTS (
            SELECT 1
            FROM public.customers AS c
            WHERE c.id = support_tickets.customer_id
              AND c.barbershop_id = support_tickets.barbershop_id
          )
        )
        AND (
          barber_id IS NULL
          OR EXISTS (
            SELECT 1
            FROM public.barbers AS b
            WHERE b.id = support_tickets.barber_id
              AND b.barbershop_id = support_tickets.barbershop_id
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS "Requesters read messages in own support tickets" ON public.support_messages;
CREATE POLICY "Requesters read messages in own support tickets"
  ON public.support_messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.support_tickets AS t
      WHERE t.id = support_messages.ticket_id
        AND t.requester_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Requesters reply to own open support tickets" ON public.support_messages;
CREATE POLICY "Requesters reply to own open support tickets"
  ON public.support_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_user_id = (SELECT auth.uid())
    AND sender_type = 'requester'
    AND EXISTS (
      SELECT 1
      FROM public.support_tickets AS t
      WHERE t.id = support_messages.ticket_id
        AND t.requester_user_id = (SELECT auth.uid())
        AND t.status NOT IN ('resolved', 'closed')
    )
  );

-- Platform staff reads and writes through server functions protected by
-- requirePlatformAdmin and a server-only Supabase secret key. No admin access
-- is granted to browser roles or implemented through client-controlled claims.
