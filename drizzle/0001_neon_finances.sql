-- PostgreSQL equivalent of the original D1 state document.
CREATE TABLE IF NOT EXISTS public.finance_state (
 user_id TEXT PRIMARY KEY NOT NULL,
 data JSONB NOT NULL,
 revision BIGINT NOT NULL DEFAULT 1,
 CONSTRAINT finance_state_revision_nonnegative CHECK (revision >= 0),
 CONSTRAINT finance_state_data_object CHECK (jsonb_typeof(data) = 'object')
);
