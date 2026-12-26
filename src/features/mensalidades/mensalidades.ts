import { supabase } from '@/lib/supabase';
import { linkWhatsApp as linkWhatsAppDe } from '@/utils/links';
import { parseData } from '@/utils/format';

/** Uma cobrança da mensalidade do Lembrê (tabela assinaturas_faturas). */
export interface MensalidadeFatura {
  id: string;
  clinicaId: string;
  descricao: string | null;
  valor: number;
  status: 'pendente' | 'pago' | 'vencido' | 'cancelado' | 'estornado';
  /** YYYY-MM-DD */
  vencimento: string | null;
  pagoEm: string | null;
  formaPagamento: string | null;
  urlFatura: string | null;
}

export interface Responsavel {
  nome: string;
  email: string | null;
  telefone: string | null;
}

/** Clínica com contato, assinatura e todas as cobranças (mais recente primeiro). */
export interface MensalidadeClinica {
  id: string;
  nome: string;
  ativo: boolean;
  cidade: string | null;
  uf: string | null;
  telefone: string | null;
  whatsapp: string | null;
  email: string | null;
  plano: string | null;
  statusAssinatura: string | null;
  ciclo: string | null;
  formaPagamento: string | null;
  proximoVencimento: string | null;
  trialAte: string | null;
  responsaveis: Responsavel[];
  faturas: MensalidadeFatura[];
}

/** Situação da clínica num mês. */
export type Situacao = 'pago' | 'aberto' | 'vencido' | 'cancelado' | 'teste' | 'sem';

export const SITUACAO_TOM: Record<Situacao, 'success' | 'warning' | 'error' | 'info' | 'neutral'> = {
  pago: 'success',
  aberto: 'warning',
  vencido: 'error',
  cancelado: 'error',
  teste: 'info',
  sem: 'neutral',
};

/** Ordem na lista: quem precisa de atenção primeiro. */
export const SITUACAO_ORDEM: Record<Situacao, number> = { vencido: 0, aberto: 1, pago: 2, teste: 3, cancelado: 4, sem: 5 };

const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Situação de uma cobrança: "pendente" com vencimento passado conta como vencida. */
export function situacaoFatura(f: MensalidadeFatura): Situacao {
  if (f.status === 'pago') return 'pago';
  if (f.status === 'cancelado' || f.status === 'estornado') return 'cancelado';
  if (f.status === 'vencido') return 'vencido';
  return f.vencimento && f.vencimento < hojeISO() ? 'vencido' : 'aberto';
}

/** Dias de atraso de uma cobrança vencida (0 se não venceu). */
export function diasAtraso(f: MensalidadeFatura): number {
  if (!f.vencimento || situacaoFatura(f) !== 'vencido') return 0;
  const ms = parseData(hojeISO()).getTime() - parseData(f.vencimento).getTime();
  return Math.max(0, Math.round(ms / 86_400_000));
}

/** "YYYY-MM" do mês atual. */
export const mesAtual = () => hojeISO().slice(0, 7);

/** "Novembro de 2026" a partir de "YYYY-MM" ou de uma data. */
export function nomeDoMes(mesOuData: string, lang: string) {
  const [y, m] = mesOuData.slice(0, 7).split('-').map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Soma (ou subtrai) meses de um "YYYY-MM". */
export function somarMes(mes: string, delta: number): string {
  const [y, m] = mes.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export interface LinhaMes {
  clinica: MensalidadeClinica;
  /** Todas as cobranças do mês, a que mais precisa de atenção primeiro. */
  faturas: MensalidadeFatura[];
  /** A primeira delas: dá a situação e o detalhe da linha. */
  fatura: MensalidadeFatura | null;
  situacao: Situacao;
  /** Soma das cobranças do mês que valem (sem canceladas e estornadas). */
  valor: number;
}

/** Mês da cobrança: o do vencimento ou, sem ele, o do pagamento. */
const mesDaFatura = (f: MensalidadeFatura) => (f.vencimento ?? f.pagoEm)?.slice(0, 7);

/** Uma linha por clínica para o mês, com todas as cobranças dela (T-17). */
export function linhasDoMes(clinicas: MensalidadeClinica[], mes: string): LinhaMes[] {
  return clinicas
    .map((c) => {
      const faturas = c.faturas
        .filter((f) => mesDaFatura(f) === mes)
        .sort((a, b) => SITUACAO_ORDEM[situacaoFatura(a)] - SITUACAO_ORDEM[situacaoFatura(b)]);
      const fatura = faturas[0] ?? null;
      const situacao: Situacao = fatura
        ? situacaoFatura(fatura)
        : c.statusAssinatura === 'trial'
          ? 'teste'
          : 'sem';
      const valor = faturas.reduce((soma, f) => (situacaoFatura(f) === 'cancelado' ? soma : soma + f.valor), 0);
      return { clinica: c, faturas, fatura, situacao, valor };
    })
    .sort((a, b) => SITUACAO_ORDEM[a.situacao] - SITUACAO_ORDEM[b.situacao] || a.clinica.nome.localeCompare(b.clinica.nome, 'pt-BR'));
}

export function totaisDoMes(linhas: LinhaMes[]) {
  // O dinheiro soma cobrança por cobrança; a contagem é de clínicas.
  const soma = (s: Situacao) =>
    linhas.flatMap((l) => l.faturas).reduce((acc, f) => (situacaoFatura(f) === s ? acc + f.valor : acc), 0);
  const conta = (s: Situacao) => linhas.filter((l) => l.situacao === s).length;
  return {
    recebido: soma('pago'),
    aberto: soma('aberto'),
    vencido: soma('vencido'),
    pagas: conta('pago'),
    abertas: conta('aberto'),
    vencidas: conta('vencido'),
    semCobranca: linhas.length - conta('pago') - conta('aberto') - conta('vencido'),
  };
}

/** Link do WhatsApp (wa.me) a partir de um telefone brasileiro. */
export function linkWhatsApp(telefone: string): string {
  return linkWhatsAppDe(telefone) ?? '';
}

/** Lê clínicas, assinaturas, cobranças e responsáveis (o super admin lê tudo pela RLS). */
export async function listarMensalidades(): Promise<MensalidadeClinica[]> {
  const [cli, ass, fat, adm] = await Promise.all([
    supabase.from('clinicas').select('id, nome_comercial, ativo, cidade, uf, telefone, whatsapp, email_contato').order('nome_comercial'),
    supabase
      .from('assinaturas_clinicas')
      .select('clinica_id, status, ciclo, forma_pagamento, proximo_vencimento, trial_ate, plano:plano_id ( nome )'),
    supabase
      .from('assinaturas_faturas')
      .select('id, clinica_id, descricao, valor, status, vencimento, pago_em, forma_pagamento, url_fatura')
      .order('vencimento', { ascending: false, nullsFirst: false }),
    supabase
      .from('profissional_clinicas')
      .select('clinica_id, perfil:perfis!profissional_id( nome_completo, email, telefone )')
      .eq('papel', 'admin')
      .eq('ativo', true),
  ]);
  for (const r of [cli, ass, fat, adm]) if (r.error) throw r.error;

  const assPor = new Map((ass.data ?? []).map((a) => [a.clinica_id, a]));

  const fatPor = new Map<string, MensalidadeFatura[]>();
  for (const f of fat.data ?? []) {
    const lista = fatPor.get(f.clinica_id) ?? [];
    lista.push({
      id: f.id,
      clinicaId: f.clinica_id,
      descricao: f.descricao ?? null,
      valor: Number(f.valor ?? 0),
      status: f.status as MensalidadeFatura['status'],
      vencimento: f.vencimento ?? null,
      pagoEm: f.pago_em ?? null,
      formaPagamento: f.forma_pagamento ?? null,
      urlFatura: f.url_fatura ?? null,
    });
    fatPor.set(f.clinica_id, lista);
  }

  const admPor = new Map<string, Responsavel[]>();
  for (const r of adm.data ?? []) {
    if (!r.perfil) continue;
    const lista = admPor.get(r.clinica_id) ?? [];
    lista.push({ nome: r.perfil.nome_completo ?? '', email: r.perfil.email ?? null, telefone: r.perfil.telefone ?? null });
    admPor.set(r.clinica_id, lista);
  }

  return (cli.data ?? []).map((c) => {
    const a = assPor.get(c.id);
    return {
      id: c.id,
      nome: c.nome_comercial ?? '',
      ativo: !!c.ativo,
      cidade: c.cidade ?? null,
      uf: c.uf ?? null,
      telefone: c.telefone ?? null,
      whatsapp: c.whatsapp ?? null,
      email: c.email_contato ?? null,
      plano: a?.plano?.nome ?? null,
      statusAssinatura: a?.status ?? null,
      ciclo: a?.ciclo ?? null,
      formaPagamento: a?.forma_pagamento ?? null,
      proximoVencimento: a?.proximo_vencimento ?? null,
      trialAte: a?.trial_ate ?? null,
      responsaveis: admPor.get(c.id) ?? [],
      faturas: fatPor.get(c.id) ?? [],
    };
  });
}
