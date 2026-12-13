// Nomes de arquivo que quase nunca servem de capa: ícone/logo de app, diagrama, gráfico, linha do tempo, mapa.
// A busca do Commons acha "WhatsApp_Red.png" para WhatsApp e "Harry_Potter_-_books_and_films_timeline.png" para
// Harry Potter; o modelo de visão aceitava porque a imagem "mostra o tema". Filtro barato antes da visão.
const WEAK = /(^|[\s_\-.(])(icon|ícone|icone|logo|logotipo|logotype|wordmark|symbol|símbolo|emblem|favicon|badge|timeline|diagram|diagrama|chart|gráfico|grafico|infographic|infográfico|flowchart|map|mapa|flag|bandeira|qr)(?=$|[\s_\-.()\d])/i;

export function weakCoverName(name = '') {
  const base = decodeURIComponent(String(name).split('/').pop() || '').replace(/^File:/i, '');
  return WEAK.test(base) || /\.svg(\.png)?$/i.test(base);
}
