// Evolução por sessão (item 11.3): tipos e regras puras da tela. A trava de
// 24 h e quem pode escrever ficam no banco (migration 20261229000000); aqui só
// o que a tela precisa para avisar antes.

export const UNIDADES = ['U', 'ml', 'mg', 'seringa', 'ampola', 'frasco', 'unidade'] as const;
export type Unidade = (typeof UNIDADES)[number];

/** Áreas que aparecem como botões; a profissional também escreve outras. */
export const AREAS_SUGERIDAS = [
  'Testa',
  'Glabela',
  'Pés de galinha',
  'Olheiras',
  'Malar',
  'Sulco nasogeniano',
  'Lábios',
  'Mento',
  'Mandíbula',
  'Pescoço',
  'Colo',
  'Abdômen',
  'Flancos',
  'Coxas',
  'Glúteos',
  'Braços',
] as const;

export const LIMITES = { texto: 2000, areas: 30, area: 60, parametros: 30, produtos: 20, produto: 120, lote: 60 } as const;

export interface ProdutoEvolucao {
  produto: string;
  lote: string;
  validade: string; // AAAA-MM-DD ou ''
  quantidade: string; // como digitado ('24', '1,5') ou ''
  unidade: Unidade | '';
}

export interface ParametroEvolucao {
  nome: string;
  valor: string;
}

export interface Adendo {
  id: string;
  texto: string;
  autorNome: string | null;
  criadoEm: string;
}

export interface Evolucao {
  id: string;
  clinicaId: string;
  clienteId: string;
  agendamentoId: string | null;
  profissionalId: string | null;
  profissionalNome: string | null;
  servicoNome: string | null;
  dataAtendimento: string;
  procedimento: string | null;
  areas: string[];
  parametros: ParametroEvolucao[];
  intercorrencias: string | null;
  orientacoes: string | null;
  produtos: ProdutoEvolucao[];
  adendos: Adendo[];
  criadoEm: string;
  fechaEm: string;
}

export const produtoVazio = (): ProdutoEvolucao => ({ produto: '', lote: '', validade: '', quantidade: '', unidade: '' });
export const parametroVazio = (): ParametroEvolucao => ({ nome: '', valor: '' });

/** Ainda dá para editar (antes de fecha_em)? */
export const editavel = (fechaEm: string | null | undefined, agora = new Date()): boolean =>
  !fechaEm || new Date(fechaEm).getTime() > agora.getTime();

/** Validade vencida no dia do atendimento (aviso, não impede de salvar). */
export function validadeVencida(validade: string, dataAtendimento: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validade)) return false;
  const dia = diaLocal(dataAtendimento);
  return validade < dia;
}

/** AAAA-MM-DD do instante, no fuso de Brasília (o mesmo do banco). */
export function diaLocal(iso: string): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
  return partes;
}

/** '1,5' ou '1.5' vira 1.5; vazio vira null; texto que não é número vira NaN. */
export function lerQuantidade(q: string): number | null {
  const limpo = q.trim().replace(',', '.');
  if (!limpo) return null;
  return /^\d+(\.\d+)?$/.test(limpo) ? Number(limpo) : Number.NaN;
}

export type ErroEvolucao = 'produtoSemNome' | 'quantidadeInvalida' | 'muitosProdutos' | 'textoLongo';

/** Confere o que o banco também confere, para a mensagem sair na linha certa. */
export function conferir(f: {
  procedimento: string;
  intercorrencias: string;
  orientacoes: string;
  produtos: ProdutoEvolucao[];
}): { erro: ErroEvolucao; linha?: number } | null {
  if ([f.procedimento, f.intercorrencias, f.orientacoes].some((x) => x.length > LIMITES.texto)) {
    return { erro: 'textoLongo' };
  }
  const usados = f.produtos.filter(linhaPreenchida);
  if (usados.length > LIMITES.produtos) return { erro: 'muitosProdutos' };
  for (const [i, p] of f.produtos.entries()) {
    if (!linhaPreenchida(p)) continue;
    if (!p.produto.trim()) return { erro: 'produtoSemNome', linha: i };
    const q = lerQuantidade(p.quantidade);
    if (q !== null && (Number.isNaN(q) || q <= 0 || q > 99999)) return { erro: 'quantidadeInvalida', linha: i };
  }
  return null;
}

/** Linha com algo escrito (linha toda vazia é ignorada ao salvar). */
export const linhaPreenchida = (p: ProdutoEvolucao) =>
  !!(p.produto.trim() || p.lote.trim() || p.validade || p.quantidade.trim() || p.unidade);

/** Argumentos de salvar_evolucao, já sem linhas vazias. */
export function paraSalvar(agendamentoId: string, f: {
  procedimento: string;
  areas: string[];
  parametros: ParametroEvolucao[];
  intercorrencias: string;
  orientacoes: string;
  produtos: ProdutoEvolucao[];
}) {
  return {
    p_agendamento: agendamentoId,
    p_procedimento: f.procedimento.trim(),
    p_areas: f.areas,
    p_parametros: f.parametros
      .filter((x) => x.nome.trim())
      .map((x) => ({ nome: x.nome.trim(), valor: x.valor.trim() })),
    p_intercorrencias: f.intercorrencias.trim(),
    p_orientacoes: f.orientacoes.trim(),
    p_produtos: f.produtos.filter(linhaPreenchida).map((p) => ({
      produto: p.produto.trim(),
      lote: p.lote.trim() || null,
      validade: p.validade || null,
      quantidade: lerQuantidade(p.quantidade),
      unidade: p.unidade || null,
    })),
  };
}

/** Quantidade para mostrar: 24 → '24', 1.5 → '1,5'. */
export const quantidadeTexto = (q: number | null | undefined) =>
  q == null ? '' : String(q).replace('.', ',');

/** "24 U", "1 seringa": quantidade e unidade juntas para listas. */
export function dose(p: { quantidade: string; unidade: string }): string {
  return [p.quantidade, p.unidade].filter(Boolean).join(' ');
}

/**
 * O atendimento aceita evolução? Não cancelado nem falta, e já no dia (ou
 * depois), no fuso de Brasília. O banco confere de novo.
 */
export function podeTerEvolucao(a: { status: string; dataHora: string }, agora = new Date()): boolean {
  if (a.status === 'cancelado' || a.status === 'no_show' || a.status === 'ausente') return false;
  return diaLocal(a.dataHora) <= diaLocal(agora.toISOString());
}

/** Concluído e sem evolução: ganha o aviso "Evolução pendente". */
export const evolucaoPendente = (a: { status: string }, comEvolucao: Set<string>, id: string) =>
  a.status === 'concluido' && !comEvolucao.has(id);
