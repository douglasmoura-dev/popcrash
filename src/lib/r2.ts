// Upload no R2 (bucket público em img.popcrash.com.br) a partir da Vercel.
// Variáveis: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET (padrão popcrash), IMG_PUBLIC_URL.
import { AwsClient } from 'aws4fetch';

export const r2Ready = () => Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY);

export async function uploadR2(key: string, body: Buffer, type: string): Promise<string> {
  if (!r2Ready()) throw new Error('R2 não configurado na Vercel');
  const bucket = process.env.R2_BUCKET || 'popcrash';
  const r2 = new AwsClient({ accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!, service: 's3', region: 'auto' });
  // Assina e manda os bytes direto: com r2.fetch o corpo vira stream (Request) e o R2 responde 411 sem Content-Length.
  const bytes = new Uint8Array(body);
  const signed = await r2.sign(`https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${bucket}/${key}`, {
    method: 'PUT', body: bytes, headers: { 'Content-Type': type },
  });
  const res = await fetch(signed.url, { method: 'PUT', headers: signed.headers, body: bytes });
  if (!res.ok) throw new Error(`não salvei a imagem no R2 (HTTP ${res.status})`);
  return `${(process.env.IMG_PUBLIC_URL || 'https://img.popcrash.com.br').replace(/\/$/, '')}/${key}`;
}
