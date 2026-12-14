// Roda o fill-news em intervalo fixo, num container só para isso (Coolify, alvo "worker" do Dockerfile).
// INTERVAL_MIN (opcional) padrão 60.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const INTERVAL_MS = Math.max(5, Number(process.env.INTERVAL_MIN || 60)) * 60_000;
const script = fileURLToPath(new URL('./fill-news.mjs', import.meta.url));
let running = false;
let child = null;

function run() {
  if (running) return;
  running = true;
  console.log(`[worker] ${new Date().toISOString()} rodando fill-news`);
  child = spawn(process.execPath, [script], { stdio: 'inherit' });
  child.on('exit', (code) => {
    running = false;
    child = null;
    console.log(`[worker] fill-news terminou com código ${code}`);
  });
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
