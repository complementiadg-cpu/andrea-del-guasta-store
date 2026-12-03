-- Run before deploying the shared finalizer/webhook. No public reads are added.
ALTER TABLE public."Ordini"
  ADD COLUMN IF NOT EXISTS owner_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS customer_notified_at timestamptz;