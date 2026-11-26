/** Partes de endereço que uma clínica pode ter. */
export interface EnderecoPartes {
  endereco?: string | null;
  rua?: string | null;
  numero?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
}

const limpo = (s?: string | null) => (s ?? '').trim();
const igual = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0;

/**
 * Endereço em duas linhas:
 *   linha1 = "Rua, Nº, Bairro"
 *   linha2 = "Cidade, UF"
 * Usa as partes separadas quando existem. Sem elas, parte o texto salvo
 * ("Rua, Nº - Bairro - Cidade - UF") e tira do fim a cidade e a UF.
 * Uma linha vazia volta como null.
 */
export function enderecoEmLinhas(e: EnderecoPartes): { linha1: string | null; linha2: string | null } {
  const cidade = limpo(e.cidade);
  const uf = limpo(e.uf).toUpperCase();
  const linha2 = [cidade, uf].filter(Boolean).join(', ') || null;

  let partes: string[];
  if (limpo(e.rua)) {
    partes = [limpo(e.rua), limpo(e.numero), limpo(e.bairro)];
  } else {
    partes = limpo(e.endereco).split(/\s+-\s+/).map((p) => p.trim());
    // Tira cidade e UF repetidas no fim do texto.
    while (partes.length > 0) {
      const ultima = partes[partes.length - 1];
      if (!ultima || (uf && igual(ultima, uf)) || (cidade && igual(ultima, cidade))) partes.pop();
      else break;
    }
  }
  const linha1 = partes.filter(Boolean).join(', ') || null;

  // Sem cidade/UF e sem partes: mostra o texto como está.
  if (!linha1 && !linha2 && limpo(e.endereco)) return { linha1: limpo(e.endereco), linha2: null };
  return { linha1, linha2 };
}
