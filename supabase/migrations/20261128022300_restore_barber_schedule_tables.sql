-- Restore the barber schedule tables that exist in production but were
-- missing from the repository migration history. This migration must run
-- before public_online_booking_slots_and_atomic_reservation.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

-- The composite foreign keys below guarantee that a schedule row cannot
-- reference a barber from a different barbershop.
CREATE UNIQUE INDEX IF NOT EXISTS barbers_id_shop_unique
  ON public.barbers (id, barbershop_id);

CREATE TABLE IF NOT EXISTS public.barber_weekly_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barbershop_id uuid NOT NULL,
  barber_id uuid NOT NULL,
  day_of_week integer NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT barber_weekly_hours_barbershop_id_fkey
    FOREIGN KEY (barbershop_id) REFERENCES public.barbershops(id) ON DELETE CASCADE,
  CONSTRAINT barber_weekly_hours_barber_same_shop_fk
    FOREIGN KEY (barber_id, barbershop_id)
    REFERENCES public.barbers(id, barbershop_id) ON DELETE CASCADE,
  CONSTRAINT barber_weekly_hours_day_of_week_check
    CHECK (day_of_week >= 0 AND day_of_week <= 6),
  CONSTRAINT barber_weekly_hours_valid_range
    CHECK (start_time < end_time),
  CONSTRAINT barber_weekly_hours_no_overlap
    EXCLUDE USING gist (
      barber_id WITH =,
      day_of_week WITH =,
      tsrange(
        timestamp '2000-01-01' + start_time,
        timestamp '2000-01-01' + end_time,
        '[)'
      ) WITH &&
    )
);

CREATE INDEX IF NOT EXISTS barber_weekly_hours_barber_shop_fk_idx
  ON public.barber_weekly_hours (barber_id, barbershop_id);
CREATE INDEX IF NOT EXISTS barber_weekly_hours_shop_barber_day_idx
  ON public.barber_weekly_hours (barbershop_id, barber_id, day_of_week, start_time);

ALTER TABLE public.barber_weekly_hours ENABLE ROW LEVEL SECURITY;
-- Production may already have these policies because the tables predate
-- this recovered migration. Recreate them safely when the migration is replayed.
DROP POLICY IF EXISTS "Owner manages barber weekly hours"
  ON public.barber_weekly_hours;
CREATE POLICY "Owner manages barber weekly hours"
  ON public.barber_weekly_hours
  FOR ALL TO authenticated
  USING (public.is_shop_owner(barbershop_id))
  WITH CHECK (public.is_shop_owner(barbershop_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.barber_weekly_hours TO authenticated;
GRANT ALL ON public.barber_weekly_hours TO service_role;

CREATE TABLE IF NOT EXISTS public.barber_time_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barbershop_id uuid NOT NULL,
  barber_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT barber_time_blocks_barbershop_id_fkey
    FOREIGN KEY (barbershop_id) REFERENCES public.barbershops(id) ON DELETE CASCADE,
  CONSTRAINT barber_time_blocks_barber_same_shop_fk
    FOREIGN KEY (barber_id, barbershop_id)
    REFERENCES public.barbers(id, barbershop_id) ON DELETE CASCADE,
  CONSTRAINT barber_time_blocks_valid_range
    CHECK (starts_at < ends_at),
  CONSTRAINT barber_time_blocks_no_overlap
    EXCLUDE USING gist (
      barber_id WITH =,
      tstzrange(starts_at, ends_at, '[)') WITH &&
    )
);

CREATE INDEX IF NOT EXISTS barber_time_blocks_barber_shop_fk_idx
  ON public.barber_time_blocks (barber_id, barbershop_id);
CREATE INDEX IF NOT EXISTS barber_time_blocks_shop_barber_start_idx
  ON public.barber_time_blocks (barbershop_id, barber_id, starts_at);

ALTER TABLE public.barber_time_blocks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owner manages barber time blocks"
  ON public.barber_time_blocks;
CREATE POLICY "Owner manages barber time blocks"
  ON public.barber_time_blocks
  FOR ALL TO authenticated
  USING (public.is_shop_owner(barbershop_id))
  WITH CHECK (public.is_shop_owner(barbershop_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.barber_time_blocks TO authenticated;
GRANT ALL ON public.barber_time_blocks TO service_role;
