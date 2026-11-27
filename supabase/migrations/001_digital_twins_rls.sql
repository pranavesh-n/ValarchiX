-- Migration: 001_digital_twins_rls.sql
-- Purpose: Define the digital_twins table schema and enforce strict Row Level Security (RLS)
-- so authenticated users can only access and mutate their own encrypted vault rows
-- (exact user_id match or `${auth.uid()}:*` sub-key prefix such as `:goals` and `:dna:<id>`).

CREATE TABLE IF NOT EXISTS public.digital_twins (
  user_id TEXT PRIMARY KEY,
  encrypted_payload TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index to accelerate prefix lookups like `user_id LIKE '<uid>:dna:%'`
CREATE INDEX IF NOT EXISTS idx_digital_twins_user_id_prefix
  ON public.digital_twins (user_id text_pattern_ops);

-- Enable strict Row Level Security
ALTER TABLE public.digital_twins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.digital_twins FORCE ROW LEVEL SECURITY;

-- Drop existing policies if re-running migration
DROP POLICY IF EXISTS "digital_twins_select_own" ON public.digital_twins;
DROP POLICY IF EXISTS "digital_twins_insert_own" ON public.digital_twins;
DROP POLICY IF EXISTS "digital_twins_update_own" ON public.digital_twins;
DROP POLICY IF EXISTS "digital_twins_delete_own" ON public.digital_twins;

-- SELECT: Authenticated users may only read their own root twin or prefixed rows
CREATE POLICY "digital_twins_select_own"
  ON public.digital_twins
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()::text
    OR user_id LIKE auth.uid()::text || ':%'
  );

-- INSERT: Authenticated users may only insert rows owned by their auth.uid()
CREATE POLICY "digital_twins_insert_own"
  ON public.digital_twins
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()::text
    OR user_id LIKE auth.uid()::text || ':%'
  );

-- UPDATE: Authenticated users may only update their own rows and cannot reassign ownership
CREATE POLICY "digital_twins_update_own"
  ON public.digital_twins
  FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()::text
    OR user_id LIKE auth.uid()::text || ':%'
  )
  WITH CHECK (
    user_id = auth.uid()::text
    OR user_id LIKE auth.uid()::text || ':%'
  );

-- DELETE: Authenticated users may only delete their own rows
CREATE POLICY "digital_twins_delete_own"
  ON public.digital_twins
  FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()::text
    OR user_id LIKE auth.uid()::text || ':%'
  );
