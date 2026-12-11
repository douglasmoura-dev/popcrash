-- Schema do PopCrash para Postgres próprio (substitui o Supabase).
-- Idempotente: pode rodar mais de uma vez (npm run db:migrate).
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

-- Crédito da capa (Wikimedia Commons exige atribuição; IA gerada é sinalizada).
ALTER TABLE posts ADD COLUMN IF NOT EXISTS cover_credit     TEXT;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS cover_license    TEXT;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS cover_source_url TEXT;

DO $$ BEGIN
  ALTER TABLE posts ADD CONSTRAINT posts_status_check
    CHECK (status IN ('published', 'draft', 'archived'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS posts_status_created_idx ON posts (status, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_niche_idx ON posts (niche);
-- Único: o script de notícias deduplica por artigo de origem.
DROP INDEX IF EXISTS posts_source_article_idx;
CREATE UNIQUE INDEX IF NOT EXISTS posts_source_article_uidx
  ON posts (source_article_id) WHERE source_article_id IS NOT NULL;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS posts_set_updated_at ON posts;
CREATE TRIGGER posts_set_updated_at BEFORE UPDATE ON posts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Capas geradas por IA (fallback), servidas em /api/covers/:id.
CREATE TABLE IF NOT EXISTS covers (
  id         SERIAL PRIMARY KEY,
  mime       TEXT        NOT NULL,
  data       BYTEA       NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
