-- Preserve administrative audit rows without blocking a requested account deletion.
-- If the shop or actor is deleted, keep the event but detach the deleted identity.
ALTER TABLE public.barbershop_status_history
  ALTER COLUMN barbershop_id DROP NOT NULL,
  ALTER COLUMN actor_user_id DROP NOT NULL;

ALTER TABLE public.barbershop_status_history
  DROP CONSTRAINT IF EXISTS barbershop_status_history_barbershop_id_fkey,
  DROP CONSTRAINT IF EXISTS barbershop_status_history_actor_user_id_fkey;

ALTER TABLE public.barbershop_status_history
  ADD CONSTRAINT barbershop_status_history_barbershop_id_fkey
    FOREIGN KEY (barbershop_id) REFERENCES public.barbershops(id) ON DELETE SET NULL,
  ADD CONSTRAINT barbershop_status_history_actor_user_id_fkey
    FOREIGN KEY (actor_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

-- A customer record belonging to another shop must survive; only detach its Auth identity.
ALTER TABLE public.customers
  DROP CONSTRAINT IF EXISTS customers_user_id_fkey;

ALTER TABLE public.customers
  ADD CONSTRAINT customers_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
