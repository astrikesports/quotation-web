-- Run once in Supabase SQL Editor before using the Pending Items tab.
ALTER TABLE public.quotations
ADD COLUMN IF NOT EXISTS pending_items JSONB NOT NULL DEFAULT '[]'::jsonb;
