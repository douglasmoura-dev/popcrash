// Roda o fill-news em intervalo fixo, num container só para isso (Coolify, alvo "worker" do Dockerfile).
// INTERVAL_MIN (opcional) padrão 60.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { alertConfig, decidir, enviar, horasSemPublicar, ultimaPublicada } from './alerta.mjs';
import { horarioAtual } from './reel/horario.mjs';

const INTERVAL_MS = Math.max(5, Number(process.env.INTERVAL_MIN || 60)) * 60_000;
const script = fileURLToPath(new URL('./fill-news.mjs', import.meta.url));
// 20/12: uma rodada travou depois do agente de aprovação (sem "terminou" no log) e o worker ficou 19h sem rodar,
// porque run() pula enquanto a anterior não sai. Passou de FILL_MAX_MIN (padrão 110), a rodada é encerrada.
const FILL_MAX_MS = Math.max(10, Number(process.env.FILL_MAX_MIN || 110)) * 60_000;
let running = false;
let child = null;

// 21/12: alerta por e-mail quando passar ALERT_HOURS sem matéria publicada, a rodada estourar o prazo ou falhar 3x seguidas.
const alerta = alertConfig();
const estadoAlerta = new Map();
let falhasSeguidas = 0;
async function conferir({ travou, code }) {
  const now = Date.now();
  falhasSeguidas = code === 0 ? 0 : falhasSeguidas + 1;
  const msgs = [
    ...decidir({ tipo: 'travou', ativo: travou, now, repeatMs: alerta.repeatMs, estado: estadoAlerta,
      assunto: 'PopCrash: rodada do robô travou', texto: `A rodada do fill-news passou de ${FILL_MAX_MS / 60_000} min e foi encerrada.` }),
    ...decidir({ tipo: 'falhou', ativo: falhasSeguidas >= 3, now, repeatMs: alerta.repeatMs, estado: estadoAlerta,
      assunto: 'PopCrash: robô falhando', texto: `${falhasSeguidas} rodadas seguidas do fill-news terminaram com erro (último código ${code}).` }),
  ];
  try {
    const ultima = await ultimaPublicada();
    if (ultima !== undefined) {
      const h = horasSemPublicar(ultima, now);
      msgs.push(...decidir({ tipo: 'parado', ativo: h === null || h >= alerta.hours, now, repeatMs: alerta.repeatMs, estado: estadoAlerta,
        assunto: 'PopCrash: robô sem publicar',
        texto: h === null ? 'Nenhuma matéria publicada no banco.' : `Nenhuma matéria publicada há ${Math.floor(h)} h (limite ${alerta.hours} h).` }));
    }
  } catch (e) {
    console.error(`[alerta] não consegui ler a última publicada: ${e instanceof Error ? e.message : e}`);
  }
  for (const m of msgs) await enviar(m, alerta);
}

function run() {
  if (running) return;
  running = true;
  console.log(`[worker] ${new Date().toISOString()} rodando fill-news`);
  child = spawn(process.execPath, [script], { stdio: 'inherit' });
  const proc = child;
  let travou = false;
  const prazo = setTimeout(() => {
    travou = true;
    console.error(`[worker] fill-news passou de ${FILL_MAX_MS / 60_000} min: encerrando`);
    proc.kill('SIGTERM');
    setTimeout(() => proc.exitCode === null && proc.signalCode === null && proc.kill('SIGKILL'), 30_000).unref();
  }, FILL_MAX_MS);
  const fim = (msg) => {
    clearTimeout(prazo);
    running = false;
    child = null;
    console.log(`[worker] fill-news ${msg}`);
  };
  proc.on('exit', (code, signal) => {
    fim(`terminou com código ${code}${signal ? ` (${signal})` : ''}`);
    conferir({ travou, code: code ?? signal }).catch(() => {});
  });
  // spawn que falha (ex.: sem memória) não dispara 'exit': sem isto o worker ficaria "rodando" para sempre.
  proc.on('error', (e) => { if (proc.exitCode === null && running && child === proc) fim(`não iniciou: ${e.message}`); });
}

run();
setInterval(run, INTERVAL_MS);

// #206: cobertura ao vivo. A cada AO_VIVO_MIN (padrão 5, mínimo 2) relê a fonte das matérias com bloco AoVivo em
// andamento e grava as entradas novas. AO_VIVO_MIN=0 desliga. Roda separado do fill-news (que é de hora em hora).
const AO_VIVO_MIN = Number(process.env.AO_VIVO_MIN ?? 5);
const aoVivoScript = fileURLToPath(new URL('./ao-vivo.mjs', import.meta.url));
let aoVivo = null;
function runAoVivo() {
  if (aoVivo) return;
  aoVivo = spawn(process.execPath, [aoVivoScript], { stdio: 'inherit' });
  // Segurança extra além do prazo interno do ao-vivo.mjs: processo travado é morto antes da próxima rodada.
  const trava = setTimeout(() => aoVivo?.kill('SIGKILL'), Math.max(2, AO_VIVO_MIN) * 60_000 - 10_000);
  aoVivo.on('exit', () => { clearTimeout(trava); aoVivo = null; });
}
if (AO_VIVO_MIN > 0) setInterval(runAoVivo, Math.max(2, AO_VIVO_MIN) * 60_000);

// 23/12: Reels do @popcrashbr. REEL_HORAS (ex.: "10,16,19", hora de Brasília) liga.
// Depois de 3 falhas seguidas espera 2 h (o tamanho da janela): não fica gastando IA à toa.
const REEL_MAX_MS = 25 * 60_000;
const reelScript = fileURLToPath(new URL('./reel.mjs', import.meta.url));
let reel = null;
let reelFalhas = 0;
let reelEspera = 0;
function runReel() {
  if (reel || Date.now() < reelEspera || horarioAtual() === null) return;
  reel = spawn(process.execPath, [reelScript], { stdio: 'inherit' });
  const proc = reel;
  const trava = setTimeout(() => proc.kill('SIGKILL'), REEL_MAX_MS);
  const fim = (ok) => {
    clearTimeout(trava);
    if (reel !== proc) return;
    reel = null;
    reelFalhas = ok ? 0 : reelFalhas + 1;
    if (reelFalhas < 3) return;
    reelFalhas = 0;
    reelEspera = Date.now() + 2 * 3_600_000;
    enviar({ assunto: 'PopCrash: Reel não saiu', texto: 'O gerador de Reel falhou 3 vezes seguidas neste horário. O próximo horário tenta de novo.' }, alerta).catch(() => {});
  };
  proc.on('exit', (code) => fim(code === 0));
  proc.on('error', () => fim(false));
}
if (process.env.REEL_HORAS) setInterval(runReel, 10 * 60_000);

// Coolify para o container com SIGTERM: repassa ao fill-news e espera ele fechar a conexão com o banco.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    aoVivo?.kill(sig);
    reel?.kill(sig);
    if (!child) process.exit(0);
    child.once('exit', () => process.exit(0));
    child.kill(sig);
  });
}
