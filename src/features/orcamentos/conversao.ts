// Conversão dos orçamentos (11.2, PR C3).
//
// Cartão do Início: os orçamentos que esperam a cliente (sem resposta ou
// aguardando o pagamento online) e ainda valem, o valor somado e quantos
// vencem nos próximos 3 dias.
//
// Relatório: dos orçamentos enviados no período, quantos a cliente aprovou.
// O cancelado pela clínica (cancelou ou duplicou para mudar) não conta: a
// cliente não chegou a decidir, e o duplicado entra pelo orçamento novo.
import { diasParaVencer, type StatusOrcamento } from './orcamentos';

/** Quantos dias à frente o cartão do Início chama de "vencendo". */
export const DIAS_VENCENDO = 3;

const ESPERANDO: readonly StatusOrcamento[] = ['enviado', 'aguardando_pagamento'];
const somar = (a: number, b: number) => Math.round((a + b) * 100) / 100;

export interface ResumoAbertos {
  quantidade: number;
  valor: number;
  vencendo: number;
}

export function resumoAbertos(
  linhas: { status: StatusOrcamento; total: number; validade: string }[],
  hoje: string,
): ResumoAbertos {
  const r: ResumoAbertos = { quantidade: 0, valor: 0, vencendo: 0 };
  for (const o of linhas) {
    if (!ESPERANDO.includes(o.status)) continue;
    const dias = diasParaVencer(o.validade, hoje);
    if (dias < 0) continue;
    r.quantidade++;
    r.valor = somar(r.valor, o.total);
    if (dias <= DIAS_VENCENDO) r.vencendo++;
  }
  return r;
}

export interface LinhaConversao {
  status: StatusOrcamento;
  total: number;
  profissionalId: string | null;
  profissionalNome: string | null;
}

export interface ConversaoProfissional {
  id: string | null;
  nome: string | null;
  enviados: number;
  aprovados: number;
  /** 0 a 100. */
  taxa: number;
  valorAprovado: number;
}

export interface ResumoConversao {
  enviados: number;
  aprovados: number;
  recusados: number;
  vencidos: number;
  emAberto: number;
  cancelados: number;
  /** 0 a 100. */
  taxa: number;
  valorEnviado: number;
  valorAprovado: number;
  porProfissional: ConversaoProfissional[];
}

const taxa = (aprovados: number, enviados: number) => (enviados > 0 ? (aprovados / enviados) * 100 : 0);

export function resumoConversao(linhas: LinhaConversao[]): ResumoConversao {
  const r: ResumoConversao = {
    enviados: 0,
    aprovados: 0,
    recusados: 0,
    vencidos: 0,
    emAberto: 0,
    cancelados: 0,
    taxa: 0,
    valorEnviado: 0,
    valorAprovado: 0,
    porProfissional: [],
  };
  const porProf = new Map<string, ConversaoProfissional>();

  for (const o of linhas) {
    if (o.status === 'cancelado') {
      r.cancelados++;
      continue;
    }
    if (o.status === 'rascunho') continue;
    const aprovado = o.status === 'aprovado';
    r.enviados++;
    r.valorEnviado = somar(r.valorEnviado, o.total);
    if (aprovado) {
      r.aprovados++;
      r.valorAprovado = somar(r.valorAprovado, o.total);
    } else if (o.status === 'recusado') r.recusados++;
    else if (o.status === 'vencido') r.vencidos++;
    else r.emAberto++;

    const chave = o.profissionalId ?? '';
    const p = porProf.get(chave) ?? {
      id: o.profissionalId,
      nome: o.profissionalNome,
      enviados: 0,
      aprovados: 0,
      taxa: 0,
      valorAprovado: 0,
    };
    p.enviados++;
    if (aprovado) {
      p.aprovados++;
      p.valorAprovado = somar(p.valorAprovado, o.total);
    }
    porProf.set(chave, p);
  }

  r.taxa = taxa(r.aprovados, r.enviados);
  r.porProfissional = [...porProf.values()]
    .map((p) => ({ ...p, taxa: taxa(p.aprovados, p.enviados) }))
    .sort(
      (a, b) =>
        Number(a.id === null) - Number(b.id === null) ||
        b.aprovados - a.aprovados ||
        b.valorAprovado - a.valorAprovado ||
        (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'),
    );
  return r;
}
