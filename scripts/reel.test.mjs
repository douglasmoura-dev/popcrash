import assert from 'node:assert/strict';
import { test } from 'node:test';
import { opcoes, ordena } from './reel.mjs';
import { horarioAtual } from './reel/horario.mjs';
import { grupos, legendaAss, tempoDasPalavras } from './reel/legenda.mjs';
import { trailerDaFicha } from './reel/midia.mjs';
import { FINAL, janelas, textoNarracao } from './reel/narracao.mjs';
import { nomesInventados, numerosInventados, validaRoteiro } from './reel/roteiro.mjs';
import { trilhaWav } from './reel/trilha.mjs';

const FONTE = `Hades II chega ao PlayStation 5 em 14 de abril. A Supergiant Games anunciou a data em um trailer novo, com Melinoë
  enfrentando Cronos. O jogo saiu do acesso antecipado em 2025 e vendeu 3,5 milhões de cópias no PC.`;
const BOM = {
  frases: ['Hades II já tem data no PlayStation 5.', 'O jogo chega em 14 de abril, com um trailer novo da Supergiant Games.',
    'A princesa Melinoë enfrenta o titã Cronos em combates rápidos e cheios de poderes.',
    'No PC, ele já vendeu 3,5 milhões de cópias desde o acesso antecipado.', 'Agora quem joga no console também entra na briga.'],
  pergunta: 'Você vai jogar de novo ou começar do zero?',
};

test('horário: só dentro da janela, na hora de Brasília, e só os que o site publica', () => {
  const as = (utc) => new Date(`2026-12-24T${utc}:00Z`);
  assert.equal(horarioAtual('10,16,19', as('13:00')), 10);
  assert.equal(horarioAtual('10,16,19', as('15:00')), null); // 12h: já é a vez da publicação
  assert.equal(horarioAtual('16', as('20:59')), 16);
  assert.equal(horarioAtual('16', as('13:30')), null);
  assert.equal(horarioAtual('11', as('14:30')), null);
  assert.equal(horarioAtual('', as('19:00')), null);
});

test('roteiro bom passa; número, nome e tamanho errados não passam', () => {
  assert.deepEqual(validaRoteiro(BOM, FONTE), BOM);
  const troca = (i, f) => ({ ...BOM, frases: BOM.frases.map((x, k) => (k === i ? f : x)) });
  assert.throws(() => validaRoteiro(troca(1, 'O jogo chega em 15 de abril, com um trailer novo da Supergiant Games.'), FONTE), /número fora da matéria: 15/);
  assert.throws(() => validaRoteiro(troca(2, 'A princesa Melinoë enfrenta o titã Zagreus em combates rápidos e cheios de poderes.'), FONTE), /nome fora da matéria: Zagreus/);
  assert.throws(() => validaRoteiro(troca(4, 'Agora quem joga no console entra na briga amanhã.'), FONTE), /dia relativo no roteiro: amanhã/);
  assert.throws(() => validaRoteiro({ ...BOM, frases: BOM.frases.slice(0, 2) }, FONTE), /roteiro com 2 frases/);
  assert.throws(() => validaRoteiro({ ...BOM, pergunta: 'Comente aí' }, FONTE), /falta a pergunta final/);
  assert.deepEqual(numerosInventados('1.200 e 3,5', '1200 e 3,5'), []);
  assert.deepEqual(nomesInventados('Hoje a Sony falou.', 'nada'), ['Sony']);
});

test('fila: precisa de trailer ou imagens, e não repete assunto recente', () => {
  const p = (id, x) => ({ id, niche: 'games', jogo: null, assunto: `a${id}`, imagens: [], ...x });
  const fila = ordena([p(1), p(2, { imagens: Array(5) }), p(3, { jogo: 'Hades II' }), p(4, { jogo: 'X', assunto: 'repetido' })], [{ assunto: 'repetido', niche: 'filmes' }]);
  assert.deepEqual(fila.map((x) => x.id), [3, 2]);
});

test('legenda: grupos curtos, tempo contínuo e sem comando ASS vindo do texto', () => {
  const ws = tempoDasPalavras({ texto: 'Hades II já tem data no console.', ini: 1, fim: 3 });
  assert.equal(ws[0].ini, 1);
  assert.ok(Math.abs(ws.at(-1).fim - 3) < 1e-9);
  assert.ok(grupos(ws).every((g) => g.map((x) => x.w).join(' ').length <= 38));
  const ass = legendaAss([{ texto: 'Oi.', ini: 0, fim: 1 }]);
  assert.match(ass, /\[Script Info\][\s\S]+\[V4\+ Styles\][\s\S]+\[Events\]/);
  assert.match(ass, /^Dialogue: 1,0:00:00\.00,0:00:01\.00,Fala,/m);
  assert.doesNotMatch(legendaAss([{ texto: 'oi {\\pos(1,1)}', ini: 0, fim: 1 }]), /\\pos/);
});

test('narração: janelas em ordem, no ritmo da velocidade 108, e texto com a voz pedida', () => {
  const j = janelas([...BOM.frases, BOM.pergunta, ...FINAL]);
  assert.equal(j.falas.length, 8);
  assert.equal(j.falas.at(-1).texto, 'Isso é PopCrash!');
  assert.ok(j.falas.every((f, i) => f.fim > f.ini && f.ini >= (j.falas[i - 1]?.fim ?? 0)));
  assert.ok(j.falas.every((f) => f.texto.length / (f.fim - f.ini) <= 13.01));
  assert.ok(j.total > j.falas.at(-1).fim && j.total < 60);
  const dois = janelas(['Em 2026, sai.', 'Em maio, sai.']).falas;
  assert.ok(dois[0].fim - dois[0].ini > dois[1].fim - dois[1].ini);
  const t = textoNarracao(j);
  assert.match(t, /avocado_v2:MAI_01.*velocidade 108/);
  assert.match(t, /^\[0:00\.1 a 0:0\d\.\d\] Hades II já tem data/m);
});

test('trilha: wav do tamanho do vídeo, sem estourar e terminando em silêncio', () => {
  const b = trilhaWav(4);
  assert.equal(b.toString('latin1', 0, 4), 'RIFF');
  assert.equal(b.length, 44 + 4 * 24000 * 2);
  const x = new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length));
  assert.ok(x.some((v) => Math.abs(v) > 3000));
  assert.ok(x.every((v) => Math.abs(v) < 32767));
  assert.equal(Math.abs(x.at(-1)), 0);
});

test('trailer: só endereço https da Steam', () => {
  assert.equal(trailerDaFicha({ movies: [{ hls_h264: 'https://video.akamai.steamstatic.com/a.m3u8' }] }), 'https://video.akamai.steamstatic.com/a.m3u8');
  assert.equal(trailerDaFicha({ movies: [{ mp4: { max: 'https://steamstatic.com.mal.io/a.mp4' } }] }), null);
  assert.equal(trailerDaFicha({ movies: [{ mp4: { max: 'http://cdn.steamstatic.com/a.mp4' } }] }), 'https://cdn.steamstatic.com/a.mp4');
  assert.equal(trailerDaFicha({ movies: [] }), null);
  assert.equal(trailerDaFicha({}), null);
});

test('argumentos: só o modo sem nada depende do horário', () => {
  assert.deepEqual(opcoes([]), { teste: false, id: null, automatico: true });
  assert.deepEqual(opcoes(['--teste', '7']), { teste: true, id: 7, automatico: false });
  assert.throws(() => opcoes(['--id']), /falta o id/);
  assert.throws(() => opcoes(['--id', '7;']), /id inválido/);
});
