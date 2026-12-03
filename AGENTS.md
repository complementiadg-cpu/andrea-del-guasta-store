 # Architecture rules

- Render the existing storefront at `/` and retain `/dev-home` as a compatible entry point so previous test links continue to work.
- Keep payment finalization in `supabase/functions/_shared/`; the signed Stripe webhook and browser confirmation must use the same logic to prevent divergent order states and duplicate notifications.
- Persist per-recipient notification timestamps and use stable Resend idempotency keys; payment state alone must never suppress retries after a delivery failure.