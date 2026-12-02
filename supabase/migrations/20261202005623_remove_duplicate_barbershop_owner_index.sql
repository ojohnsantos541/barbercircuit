-- Remove the redundant unique index on barbershops.owner_user_id.
-- Keep barbershops_one_per_owner, which enforces the same uniqueness rule.
-- Catalog inspection confirmed the duplicate index is not backing a constraint.
DROP INDEX IF EXISTS public.barbershops_one_per_owner_uidx;
