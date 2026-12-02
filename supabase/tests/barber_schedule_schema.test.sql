BEGIN;
SELECT plan(8);

SELECT has_table('public', 'barber_weekly_hours', 'weekly barber schedule table is present');
SELECT has_table('public', 'barber_time_blocks', 'one-off barber time blocks table is present');

SELECT ok(
  (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.barber_weekly_hours'::regclass),
  'weekly schedule table has row-level security enabled'
);
SELECT ok(
  (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.barber_time_blocks'::regclass),
  'time blocks table has row-level security enabled'
);

SELECT ok(
  EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND tablename = 'barber_weekly_hours'
    AND policyname = 'Owner manages barber weekly hours'
    AND roles = ARRAY['authenticated']::name[]),
  'weekly schedule is managed only through the authenticated owner policy'
);
SELECT ok(
  EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND tablename = 'barber_time_blocks'
    AND policyname = 'Owner manages barber time blocks'
    AND roles = ARRAY['authenticated']::name[]),
  'time blocks are managed only through the authenticated owner policy'
);

SELECT ok(
  EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.barber_weekly_hours'::regclass
      AND conname = 'barber_weekly_hours_no_overlap' AND contype = 'x'),
  'weekly schedules reject overlapping shifts'
);
SELECT ok(
  EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.barber_time_blocks'::regclass
      AND conname = 'barber_time_blocks_no_overlap' AND contype = 'x'),
  'time blocks reject overlapping blocks'
);

SELECT * FROM finish();
ROLLBACK;
