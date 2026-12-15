// Links externos: Google Maps pelo endereço e WhatsApp pelo telefone.

/** Busca no Google Maps pelo nome e endereço (null sem endereço). */
export function linkMaps(nome: string | null | undefined, endereco: string | null | undefined): string | null {
  const end = (endereco ?? '').trim();
  if (!end) return null;
  const q = [nome?.trim(), end].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/** Link do WhatsApp (wa.me) a partir de um telefone brasileiro (null sem número). */
export function linkWhatsApp(telefone: string | null | undefined): string | null {
  const d = (telefone ?? '').replace(/\D/g, '');
  if (!d) return null;
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}`;
}
