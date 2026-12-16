// Retorno do procedimento (12.1) e clientes sumidas (12.2): tipos e regras da
// tela, sem acesso ao banco. A situação de cada retorno vem pronta do banco
// (fn_retornos, migration 20261226000000_retornos.sql).

export type SituacaoRetorno = 'voltou' | 'agendado' | 'dispensado' | 'atrasado' | 'vence_logo' | 'a_vencer';
export type CanalContato = 'automatico' | 'app' | 'whatsapp';
export type TipoContato = 'retorno' | 'sumida';

export interface Retorno {
  agendamentoId: string;
  clienteId: string;
  clienteNome: string;
  clienteTelefone: string | null;
  clienteTemEmail: boolean;
  recebeRetorno: boolean;
  servicoId: string;
  servicoNome: string;
  feitoEm: string;
  retornoDias: number;
  /** AAAA-MM-DD. */
  dataRetorno: string;
  situacao: SituacaoRetorno;
  agendadoId: string | null;
  agendadoEm: string | null;
  /** AAAA-MM-DD em que sai (ou saiu) o aviso automático. */
  avisoEm: string;
  ultimoContatoEm: string | null;
  ultimoContatoCanal: CanalContato | null;
}

export interface ClienteSumida {
  clienteId: string;
  clienteNome: string;
  clienteTelefone: string | null;
  clienteTemEmail: boolean;
  recebeRetorno: boolean;
  ultimoAgendamentoId: string;
  ultimaVisita: string;
  ultimoServico: string | null;
  visitas: number;
  totalGasto: number;
  ultimoContatoEm: string | null;
  ultimoContatoCanal: CanalContato | null;
}

export interface RetornoDaCliente {
  agendamentoId: string;
  servicoId: string;
  servicoNome: string;
  feitoEm: string;
  dataRetorno: string;
  situacao: SituacaoRetorno;
  agendadoEm: string | null;
}

export interface ConfigRetornos {
  ativo: boolean;
  antecedenciaDias: number;
  canalApp: boolean;
  canalEmail: boolean;
  textoRetorno: string;
  textoSumida: string;
}

/** Os mesmos padrões do banco (retornos_config). */
export const TEXTO_RETORNO_PADRAO =
  'Oi, {{cliente}}! Já está na hora do retorno de {{servico}} na {{clinica}}. Quer agendar? {{link}}';
export const TEXTO_SUMIDA_PADRAO =
  'Oi, {{cliente}}! Sentimos sua falta na {{clinica}}. Que tal marcar um horário? {{link}}';

export const CONFIG_PADRAO: ConfigRetornos = {
  ativo: true,
  antecedenciaDias: 7,
  canalApp: true,
  canalEmail: true,
  textoRetorno: TEXTO_RETORNO_PADRAO,
  textoSumida: TEXTO_SUMIDA_PADRAO,
};

export const ANTECEDENCIAS = [0, 3, 7, 14] as const;
export const PRAZOS_SUGERIDOS = [30, 60, 90, 120, 180] as const;
export const CORTES_SUMIDAS = [60, 90, 180] as const;
export const VARIAVEIS = ['cliente', 'servico', 'clinica', 'data', 'link'] as const;
export const TEXTO_MAX = 500;

/** O prazo do serviço é válido? (vazio = sem retorno) */
export const prazoValido = (dias: number | null) => dias == null || (Number.isInteger(dias) && dias >= 7 && dias <= 730);

/**
 * Números do topo da aba Retornos, para o mês `mes` (AAAA-MM). Os atrasados de
 * meses anteriores entram só na conta de atrasados. "Voltaram" = voltou ou já
 * marcou, sobre os retornos do mês que não foram dispensados.
 */
export function resumoRetornos(lista: Retorno[], mes: string) {
  const doMes = lista.filter((r) => r.dataRetorno.startsWith(mes));
  const voltaram = doMes.filter((r) => r.situacao === 'voltou' || r.situacao === 'agendado').length;
  const base = doMes.filter((r) => r.situacao !== 'dispensado').length;
  return {
    total: doMes.length,
    agendados: doMes.filter((r) => r.situacao === 'agendado').length,
    atrasados: lista.filter((r) => r.situacao === 'atrasado').length,
    voltaramPct: base ? Math.round((voltaram / base) * 100) : 0,
  };
}

export type FiltroRetorno = 'todos' | 'atrasados' | 'vence_logo' | 'agendados' | 'dispensados';

/** Filtro da aba: "Todos" esconde os dispensados (eles têm o próprio filtro). */
export function filtrarRetornos(lista: Retorno[], filtro: FiltroRetorno, servicoId: string | null): Retorno[] {
  return lista.filter((r) => {
    if (servicoId && r.servicoId !== servicoId) return false;
    switch (filtro) {
      case 'atrasados':
        return r.situacao === 'atrasado';
      case 'vence_logo':
        return r.situacao === 'vence_logo';
      case 'agendados':
        return r.situacao === 'agendado' || r.situacao === 'voltou';
      case 'dispensados':
        return r.situacao === 'dispensado';
      default:
        return r.situacao !== 'dispensado';
    }
  });
}

/** Os serviços que aparecem na lista, para o filtro por serviço. */
export function servicosDaLista(lista: Retorno[]): { id: string; nome: string }[] {
  const m = new Map<string, string>();
  for (const r of lista) m.set(r.servicoId, r.servicoNome);
  return [...m].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Monta a mensagem pronta com as variáveis. */
export function montarMensagem(
  texto: string,
  v: { cliente: string; servico?: string | null; clinica: string; data?: string | null; link: string },
): string {
  const primeiro = v.cliente.trim().split(/\s+/)[0] ?? '';
  return texto
    .replaceAll('{{cliente}}', primeiro)
    .replaceAll('{{servico}}', v.servico ?? '')
    .replaceAll('{{clinica}}', v.clinica)
    .replaceAll('{{data}}', v.data ?? '')
    .replaceAll('{{link}}', v.link)
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** Link de agendar que vai na mensagem: o serviço na página da clínica, ou a clínica. */
export function linkAgendar(origem: string, slug: string | null | undefined, servicoId?: string | null): string {
  if (!slug) return origem;
  const base = `${origem}/c/${encodeURIComponent(slug)}`;
  return servicoId ? `${base}/servico-detalhes?id=${encodeURIComponent(servicoId)}` : base;
}

/** Dias inteiros entre duas datas AAAA-MM-DD (b - a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

/** Primeiro dia do mês (AAAA-MM-01) de um AAAA-MM. */
export const inicioDoMes = (mes: string) => `${mes}-01`;
