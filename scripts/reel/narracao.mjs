// Narração do Reel. Regra do Douglas (23/12): só a voz Aria, que existe dentro do Muse. O gerador entrega o vídeo
// sem voz e este texto por cena; o Muse narra. Nenhuma outra voz entra aqui.
export const VOZ = { nome: 'Aria', id: 'avocado_v2:MAI_01', idioma: 'pt_BR', velocidade: 108 };
export const SEM_VOZ = '-sem-voz'; // no nome do arquivo; o site recusa publicar (src/lib/instagram-core.ts)

// Final de todo vídeo (Douglas, 23/12): depois da pergunta, a chamada e a assinatura.
export const FINAL = ['Segue a gente, curte o vídeo e comenta aqui.', 'Isso é PopCrash!'];

// Estimativa para a velocidade 108: a parte 2 dos 41 reinos deu perto de 17,7 letras por segundo na 140.
const LETRAS_POR_S = 13;
const PAUSA = 0.35;
const INICIO = 0.1;
const FIM = 1.2;

// Algarismo é falado por extenso ("2026" = "dois mil e vinte e seis"): conta como 5 letras.
const letras = (t) => String(t).length + 4 * (String(t).match(/\d/g) || []).length;

/** Janela de cada frase: { total, falas: [{ texto, ini, fim }] }. */
export function janelas(frases) {
  let t = INICIO;
  const falas = frases.map((texto) => {
    const ini = t;
    const fim = ini + Math.max(1.2, letras(texto) / LETRAS_POR_S);
    t = fim + PAUSA;
    return { texto, ini: Number(ini.toFixed(3)), fim: Number(fim.toFixed(3)) };
  });
  return { total: Number((t - PAUSA + FIM).toFixed(3)), falas };
}

const hora = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** Texto para colar no Muse: a voz pedida e cada frase com a janela dela. */
export function textoNarracao({ falas, total }) {
  return [`Voz: ${VOZ.nome} (${VOZ.id}), ${VOZ.idioma}, velocidade ${VOZ.velocidade}. Não trocar a voz.`,
    `Vídeo de ${total.toFixed(1)} s. Gere um áudio por frase e comece cada um no tempo indicado.`, '',
    ...falas.map((f) => `[${hora(f.ini)} a ${hora(f.fim)}] ${f.texto}`)].join('\n');
}
