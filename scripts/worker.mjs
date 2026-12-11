// Roda o fill-news em intervalo fixo, num container só para isso (Coolify, alvo "worker" do Dockerfile).
// INTERVAL_MIN (opcional) padrão 60.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const INTERVAL_MS = Math.max(5, Number(process.env.INTERVAL_MIN || 60)) * 60_000;
const script = fileURLToPath(new URL('./fill-news.mjs', import.meta.url));
let running = false;

function run() {
  if (running) return;
  running = true;
  console.log(`[worker] ${new Date().toISOString()} rodando fill-news`);
  const child = spawn(process.execPath, [script], { stdio: 'inherit' });
  child.on('exit', (code) => {
    running = false;
    console.log(`[worker] fill-news terminou com código ${code}`);
  });
}

run();
setInterval(run, INTERVAL_MS);
