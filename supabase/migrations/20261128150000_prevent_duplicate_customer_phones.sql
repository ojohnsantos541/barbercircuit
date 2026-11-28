-- Prevent duplicate customer phone numbers within the same barbershop.
-- Compare digits only so punctuation and spacing do not bypass the constraint.
CREATE UNIQUE INDEX IF NOT EXISTS customers_shop_phone_digits_unique
ON public.customers (
  barbershop_id,
  (regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'))
)
WHERE phone IS NOT NULL
  AND regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') <> '';