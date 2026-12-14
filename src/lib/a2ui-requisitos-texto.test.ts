import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requisitosDoTexto } from '../../scripts/requisitos.mjs';
import { planSurfaceComTexto } from '../../scripts/engine.mjs';
import { splitContent, withSurface } from '../../scripts/a2ui.mjs';

// Matéria como o redator escreveu (post do FF7 Revelation, 14/12): listas em vez do bloco.
const html = '<p>A Square Enix divulgou os requisitos de Final Fantasy 7 Revelation para PC.</p>'
  + '<p>São necessários 255 GB livres em SSD.</p>'
  + '<h2>Requisitos mínimos (1080p, 30 FPS, preset baixo)</h2><ul>'
  + '<li><strong>Processador:</strong> Intel Core i5-8400 ou AMD Ryzen 5 3600</li>'
  + '<li><strong>Placa de vídeo:</strong> NVIDIA GeForce RTX 2060, AMD Radeon RX 6600 ou Intel Arc A580</li>'
  + '<li><strong>Memória:</strong> 16 GB de RAM</li><li><strong>Sistema operacional:</strong> Windows 11</li></ul>'
  + '<h2>Requisitos recomendados (1080p, 60 FPS, preset médio)</h2><ul>'
  + '<li><strong>Processador:</strong> Intel Core i7-10700 ou AMD Ryzen 7 5700X</li>'
  + '<li><strong>Placa de vídeo:</strong> NVIDIA GeForce RTX 3060 ou AMD Radeon RX 7600</li>'
  + '<li><strong>Memória:</strong> 16 GB de RAM</li></ul>'
  + '<p>O jogo chega em abril de 2027.</p>';

// Fonte em inglês: "Minimum"/"Recommended" e "or"/"/".
const source = 'Final Fantasy 7 Revelation PC system requirements. Minimum (1080p, 30 FPS, low preset): OS Windows 11; '
  + 'Processor Intel Core i5-8400 or AMD Ryzen 5 3600; Graphics NVIDIA GeForce RTX 2060 / AMD Radeon RX 6600 / Intel Arc A580; Memory 16 GB RAM. '
  + 'Recommended (1080p, 60 FPS, medium preset): OS Windows 11; Processor Intel Core i7-10700 or AMD Ryzen 7 5700X; '
  + 'Graphics NVIDIA GeForce RTX 3060 or AMD Radeon RX 7600; Memory 16 GB RAM. Storage: 255 GB SSD.';

test('requisitos em lista viram bloco e saem do texto', () => {
  const r = requisitosDoTexto(html) as any;
  assert.equal(r.bloco.niveis.length, 2);
  assert.deepEqual(r.bloco.niveis[0], { nome: 'Mínimos', resolucao: '1080p', fps: '30 FPS', cpu: 'Intel Core i5-8400 ou AMD Ryzen 5 3600',
    gpu: 'NVIDIA GeForce RTX 2060, AMD Radeon RX 6600 ou Intel Arc A580', ram: '16 GB', so: 'Windows 11' });
  assert.equal(r.bloco.apos, 2);
  assert.ok(!/<ul|Requisitos mínimos/.test(r.html));
  assert.ok(r.html.includes('abril de 2027'));
});

test('fonte em inglês: bloco passa e o content fica sem as listas', () => {
  const { surface, content } = planSurfaceComTexto([], source, 'games', html);
  const req = splitContent(withSurface(content, surface)).blocks.find((b: any) => b.component === 'Requisitos');
  assert.ok(req, 'tem Requisitos');
  assert.equal(req.niveis.length, 2);
  assert.equal(req.niveis[0].gpu, 'NVIDIA GeForce RTX 2060, AMD Radeon RX 6600 ou Intel Arc A580');
  assert.ok(!content.includes('<ul'));
});

test('valor que não está na fonte cai; sem bloco válido o texto não muda', () => {
  const fonteSemReq = 'Final Fantasy 7 Revelation chega em abril de 2027.';
  const { content } = planSurfaceComTexto([], fonteSemReq, 'games', html);
  assert.equal(content, html);
});

test('subtítulo-mãe sai junto; subtítulo de outro assunto fica', () => {
  const h = '<p>a</p><h2>Requisitos para PC</h2><h3>Requisitos mínimos</h3><ul><li>Processador: Intel Core i5-8400</li></ul><h2>Lançamento</h2><p>b</p>';
  const r = requisitosDoTexto(h)!;
  assert.equal(r.html, '<p>a</p><h2>Lançamento</h2><p>b</p>');
  assert.equal(requisitosDoTexto('<h2>Elenco</h2><ul><li>Ator: Fulano</li></ul>'), null);
});
