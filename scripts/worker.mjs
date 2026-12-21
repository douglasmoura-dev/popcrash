// Roda o fill-news em intervalo fixo, num container só para isso (Coolify, alvo "worker" do Dockerfile).
// INTERVAL_MIN (opcional) padrão 60.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const INTERVAL_MS = Math.max(5, Number(process.env.INTERVAL_MIN || 60)) * 60_000;
const script = fileURLToPath(new URL('./fill-news.mjs', import.meta.url));
// 20/12: uma rodada travou depois do agente de aprovação (sem "terminou" no log) e o worker ficou 19h sem rodar,
// porque run() pula enquanto a anterior não sai. Passou de FILL_MAX_MIN (padrão 110), a rodada é encerrada.
const FILL_MAX_MS = Math.max(10, Number(process.env.FILL_MAX_MIN || 110)) * 60_000;
let running = false;
let child = null;

function run() {
  if (running) return;
  running = true;
  console.log(`[worker] ${new Date().toISOString()} rodando fill-news`);
  child = spawn(process.execPath, [script], { stdio: 'inherit' });
  const proc = child;
  const prazo = setTimeout(() => {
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
  proc.on('exit', (code, signal) => fim(`terminou com código ${code}${signal ? ` (${signal})` : ''}`));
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

// Coolify para o container com SIGTERM: repassa ao fill-news e espera ele fechar a conexão com o banco.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    aoVivo?.kill(sig);
    if (!child) process.exit(0);
    child.once('exit', () => process.exit(0));
    child.kill(sig);
  });
}
