// ffmpeg/ffprobe sem shell, com prazo; o erro traz só o fim do log.
import { spawn } from 'node:child_process';

function roda(cmd, args, prazo) {
  return new Promise((ok, falha) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: prazo, killSignal: 'SIGKILL' });
    let saida = '';
    let erro = '';
    p.stdout.on('data', (d) => { saida += d; });
    p.stderr.on('data', (d) => { erro = (erro + d).slice(-1500); });
    p.on('error', falha);
    p.on('close', (code, sinal) => (code === 0 ? ok(saida) : falha(new Error(`${cmd} ${sinal || code}: ${erro.trim().slice(-400)}`))));
  });
}
export const ffmpeg = (args, prazo = 300_000) => roda('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], prazo);
export const rodaPython = (args, prazo) => roda(process.env.REEL_PYTHON || '/opt/reel/venv/bin/python', args, prazo);
export async function duracao(arq) {
  const s = Number(await roda('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', arq], 30_000));
  if (!Number.isFinite(s) || s <= 0) throw new Error(`sem duração: ${arq}`);
  return s;
}
