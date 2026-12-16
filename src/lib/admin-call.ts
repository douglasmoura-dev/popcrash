// Chamada de Server Action feita à mão no cliente (aba Blocos, fotos do elenco). Sem isto, um deploy novo com a página
// aberta ("Failed to find Server Action") ou uma resposta que não chega deixava a tela em "A IA está lendo…" para sempre
// (Douglas, 16/12: "estou aqui há mais de 1 min"). Aqui: prazo no cliente e erro claro; versão velha recarrega a página.
export const VERSAO_VELHA = /Server Action|ChunkLoadError|Loading chunk|failed to fetch dynamically imported module|older or newer deployment|unexpected response/i;
export const MSG_VERSAO = 'O backoffice foi atualizado. Recarregando a página… depois repita o que estava fazendo.';
const RECARREGA_MS = 1500;

export async function chamar<T>(fn: () => Promise<T>, ms: number, demorou = ''): Promise<T | { error: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (ms <= 0) return await fn(); // sem prazo (ação que termina em redirect: a página navega sozinha)
    return await Promise.race([fn(), new Promise<{ error: string }>((ok) => { timer = setTimeout(() => ok({ error: demorou }), ms); })]);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (VERSAO_VELHA.test(msg)) {
      setTimeout(() => window.location.reload(), RECARREGA_MS);
      return { error: MSG_VERSAO };
    }
    return { error: 'Não deu certo (conexão ou servidor). Tente de novo.' };
  } finally {
    clearTimeout(timer);
  }
}
