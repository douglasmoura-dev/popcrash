-- Schema do PopCrash para Postgres próprio (substitui o Supabase).
-- Idempotente: pode rodar mais de uma vez.
CREATE TABLE IF NOT EXISTS posts (
  id                SERIAL PRIMARY KEY,
  title             TEXT        NOT NULL,
  slug              TEXT        NOT NULL UNIQUE,
  content           TEXT        NOT NULL,
  excerpt           TEXT,
  cover_url         TEXT,
  niche             TEXT,
  tags              TEXT[]      NOT NULL DEFAULT '{}',
  meta_description  TEXT,
  source_url        TEXT,
  source_article_id TEXT,
  status            TEXT        NOT NULL DEFAULT 'published',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS posts_status_created_idx ON posts (status, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_niche_idx ON posts (niche);
CREATE INDEX IF NOT EXISTS posts_source_article_idx ON posts (source_article_id);

-- Crédito da capa (Wikimedia Commons / Pexels)
ALTER TABLE posts ADD COLUMN IF NOT EXISTS cover_credit     TEXT;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS cover_license    TEXT;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS cover_source_url TEXT;

-- Status válidos
DO $$ BEGIN
  ALTER TABLE posts ADD CONSTRAINT posts_status_check
    CHECK (status IN ('draft', 'published', 'archived'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- updated_at automático
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS posts_set_updated_at ON posts;
CREATE TRIGGER posts_set_updated_at BEFORE UPDATE ON posts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- RLS fica em db/rls.sql e só é aplicado com RLS=1 (scripts/migrate.mjs), porque o banco de produção
-- é compartilhado com o site da Vercel e ligar RLS para o papel errado esconderia os posts do site.
