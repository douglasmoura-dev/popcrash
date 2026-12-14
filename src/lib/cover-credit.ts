// Banco sem coluna cover_credit: o crédito fica no fim do texto ("Imagem: crédito, licença").
// A licença é o último trecho depois da vírgula só se parecer licença; senão tudo é crédito.
export function creditFromContent(content: string): { credit: string; license: string } {
  const m = content.match(/<p><em>Imagem: ([^<]*)<\/em><\/p>\s*$/);
  if (!m) return { credit: '', license: '' };
  const txt = m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  const at = txt.lastIndexOf(', ');
  const lic = at > 0 ? txt.slice(at + 2) : '';
  return /cc|licen|dom[ií]nio|divulga|uso|copyright|©/i.test(lic) ? { credit: txt.slice(0, at), license: lic } : { credit: txt, license: '' };
}
