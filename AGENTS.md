 # Architecture rules

- Keep the Services editorial gallery in its own component using the shared carousel and a separate responsive asset list, so its sizing and media stay independent of the home banner.
- Keep Services offering copy and responsive photo sources in a dedicated content list; use shared photography tokens for text overlays to preserve readability in both themes.

- Render the existing storefront at `/` and retain `/dev-home` as a compatible entry point so previous test links continue to work.
- Keep payment finalization in `supabase/functions/_shared/`; the signed Stripe webhook and browser confirmation must use the same logic to prevent divergent order states and duplicate notifications.
- Persist per-recipient notification timestamps and use stable Resend idempotency keys; payment state alone must never suppress retries after a delivery failure.
- Use optimized Cloudinary URLs for user-provided Services photography so images also resolve on external hosting without Lovable asset routing.
