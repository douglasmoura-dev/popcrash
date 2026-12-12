-- RLS ligado com política explícita para o papel que roda a migração (o usuário do app).
-- Outros papéis ficam sem acesso. Se o app usar outro usuário, rode a migração com ele.
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  EXECUTE format('DROP POLICY IF EXISTS posts_app_rw ON posts');
  EXECUTE format('CREATE POLICY posts_app_rw ON posts TO %I USING (true) WITH CHECK (true)', current_user);
END $$;
