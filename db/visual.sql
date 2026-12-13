-- Visual Asset Library (#147). Só tabelas novas: posts não muda. Idempotente.
-- Aplicar com: node scripts/visual/migrate.mjs (já liga RLS e tira anon/authenticated, como o lock-public)
CREATE TABLE IF NOT EXISTS visual_assets (
  id            BIGSERIAL PRIMARY KEY,
  sha256        TEXT        NOT NULL UNIQUE,          -- bytes da imagem original
  phash         TEXT        NOT NULL,                 -- pHash DCT 64 bits em hex (duplicata: Hamming <= 10)
  url           TEXT        NOT NULL,                 -- endereço servido (R2 se pode guardar, senão original)
  original_url  TEXT        NOT NULL,
  source        TEXT        NOT NULL,
  source_page   TEXT        NOT NULL DEFAULT '',
  credit        TEXT        NOT NULL DEFAULT '',
  license       TEXT        NOT NULL DEFAULT '',
  rights        TEXT        NOT NULL,
  width         INT         NOT NULL,
  height        INT         NOT NULL,
  mime          TEXT        NOT NULL DEFAULT 'image/jpeg',
  framing       TEXT        NOT NULL DEFAULT 'any',
  focal_x       REAL,
  focal_y       REAL,
  variants      JSONB       NOT NULL DEFAULT '{}',    -- {"640": url, "1200": url, ...}
  verdict       JSONB       NOT NULL DEFAULT '{}',    -- último veredito do validador (#146)
  embedding     REAL[],                               -- opcional (CLIP/SigLIP), sem pgvector obrigatório
  status        TEXT        NOT NULL DEFAULT 'active',
  status_reason TEXT,
  checked_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at  TIMESTAMPTZ,
  CONSTRAINT visual_assets_status_check CHECK (status IN ('active', 'revoked', 'expired')),
  CONSTRAINT visual_assets_rights_check CHECK (rights IN ('licensed', 'press_kit', 'stock', 'own', 'ai_illustration', 'unknown', 'revoked'))
);
CREATE INDEX IF NOT EXISTS visual_assets_phash_idx ON visual_assets (phash);
CREATE INDEX IF NOT EXISTS visual_assets_original_idx ON visual_assets (original_url);

-- Entidades que o recurso mostra (um recurso pode ter várias: elenco, comparação).
CREATE TABLE IF NOT EXISTS visual_asset_entities (
  asset_id  BIGINT NOT NULL REFERENCES visual_assets(id) ON DELETE CASCADE,
  kind      TEXT   NOT NULL,
  name_key  TEXT   NOT NULL,                          -- nome normalizado (sem acento, minúsculo)
  name      TEXT   NOT NULL,
  version   TEXT   NOT NULL DEFAULT '',
  PRIMARY KEY (asset_id, kind, name_key, version)
);
CREATE INDEX IF NOT EXISTS visual_asset_entities_key_idx ON visual_asset_entities (kind, name_key, version);

-- Histórico de uso: qual matéria usou, em que papel (capa, bloco, galeria).
CREATE TABLE IF NOT EXISTS visual_asset_uses (
  id        BIGSERIAL PRIMARY KEY,
  asset_id  BIGINT      NOT NULL REFERENCES visual_assets(id) ON DELETE CASCADE,
  post_id   INT,
  role      TEXT        NOT NULL,                     -- cover | inline | gallery | avatar | og
  used_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visual_asset_uses_post_idx ON visual_asset_uses (post_id);
CREATE INDEX IF NOT EXISTS visual_asset_uses_asset_idx ON visual_asset_uses (asset_id);

-- Cache de pesquisa (inclusive abstenções), para não repetir busca externa da mesma entidade.
CREATE TABLE IF NOT EXISTS visual_searches (
  request_key TEXT        PRIMARY KEY,
  asset_ids   BIGINT[]    NOT NULL DEFAULT '{}',
  abstained   BOOLEAN     NOT NULL DEFAULT false,
  cost        JSONB       NOT NULL DEFAULT '{}',
  expires_at  TIMESTAMPTZ NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Mesmo padrão do lock-public: RLS ligado sem policies (site e fill-news conectam como postgres, que ignora RLS)
-- e nenhum acesso para os papéis da API pública do Supabase.
ALTER TABLE visual_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE visual_asset_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE visual_asset_uses ENABLE ROW LEVEL SECURITY;
ALTER TABLE visual_searches ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON visual_assets, visual_asset_entities, visual_asset_uses, visual_searches FROM anon, authenticated;
    REVOKE ALL ON SEQUENCE visual_assets_id_seq, visual_asset_uses_id_seq FROM anon, authenticated;
  END IF;
END $$;
