CREATE UNIQUE INDEX customers_shop_email_normalized_unique
ON public.customers (barbershop_id, lower(btrim(email)))
WHERE email IS NOT NULL AND btrim(email) <> '';
