-- PostgreSQL financial document. Apply only to an explicitly approved database.
-- user_id is a server-side environment scope; authentication remains in Blob.
CREATE TABLE IF NOT EXISTS public.finance_state (
 user_id TEXT PRIMARY KEY NOT NULL,
 data JSONB NOT NULL,
 revision BIGINT NOT NULL DEFAULT 1,
 CONSTRAINT finance_state_revision_nonnegative CHECK (revision >= 0),
 CONSTRAINT finance_state_data_object CHECK (jsonb_typeof(data) = 'object')
);
