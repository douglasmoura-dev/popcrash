import test from 'node:test';
import assert from 'node:assert/strict';
import { fixGenericCover } from './approve-agent.mjs';

test('troca de capa passa o conteúdo da matéria para a busca (imagens da própria matéria)', async () => {
  let seen = null;
  const post = { id: 1, title: 'Filme X estreia', excerpt: 'resumo', niche: 'filmes', content: '<!--a2ui:abc--><p>texto</p>' };
  const ok = await fixGenericCover(post, {
    db: { unsafe: async () => [] },
    ask: async () => 'Filme X',
    fallbackPrefix: 'https://img.example/fallback/',
    realCover: async (out) => { seen = out; return null; },
    withCredit: (c) => c,
    columns: new Set(),
  });
  assert.equal(ok, false);
  assert.equal(seen.content, post.content);
  assert.equal(seen.image_query, 'Filme X');
});
