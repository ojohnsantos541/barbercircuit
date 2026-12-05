-- Private image attachments for BarberCircuit support tickets.
-- Images are limited to five per ticket, 5 MB each, and common web image formats.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'support-attachments',
  'support-attachments',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']::text[];

CREATE TABLE IF NOT EXISTS public.support_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  message_id uuid REFERENCES public.support_messages(id) ON DELETE CASCADE,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  object_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(trim(file_name)) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_attachments_path_matches_ticket
    CHECK (object_path LIKE ticket_id::text || '/%')
);

CREATE INDEX IF NOT EXISTS support_attachments_ticket_created_idx
  ON public.support_attachments (ticket_id, created_at ASC);

ALTER TABLE public.support_attachments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.support_attachments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.support_attachments TO authenticated;
GRANT SELECT, INSERT ON TABLE public.support_attachments TO service_role;

DROP POLICY IF EXISTS "Requesters read own support attachments" ON public.support_attachments;
CREATE POLICY "Requesters read own support attachments"
  ON public.support_attachments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.support_tickets AS t
      WHERE t.id = support_attachments.ticket_id
        AND t.requester_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Requesters attach images to own open tickets" ON public.support_attachments;
CREATE POLICY "Requesters attach images to own open tickets"
  ON public.support_attachments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.support_tickets AS t
      WHERE t.id = support_attachments.ticket_id
        AND t.requester_user_id = (SELECT auth.uid())
        AND t.status NOT IN ('resolved', 'closed')
        AND (
          support_attachments.message_id IS NULL
          OR EXISTS (
            SELECT 1
            FROM public.support_messages AS m
            WHERE m.id = support_attachments.message_id
              AND m.ticket_id = support_attachments.ticket_id
              AND m.sender_user_id = (SELECT auth.uid())
              AND m.sender_type = 'requester'
          )
        )
    )
  );

DROP POLICY IF EXISTS "Requesters upload images to own open support tickets" ON storage.objects;
CREATE POLICY "Requesters upload images to own open support tickets"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'support-attachments'
    AND EXISTS (
      SELECT 1
      FROM public.support_tickets AS t
      WHERE t.id::text = (storage.foldername(name))[1]
        AND t.requester_user_id = (SELECT auth.uid())
        AND t.status NOT IN ('resolved', 'closed')
    )
  );

DROP POLICY IF EXISTS "Requesters read images from own support tickets" ON storage.objects;
CREATE POLICY "Requesters read images from own support tickets"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'support-attachments'
    AND EXISTS (
      SELECT 1
      FROM public.support_tickets AS t
      WHERE t.id::text = (storage.foldername(name))[1]
        AND t.requester_user_id = (SELECT auth.uid())
    )
  );
