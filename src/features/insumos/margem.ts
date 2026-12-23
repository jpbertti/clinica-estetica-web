// Relatório "Margem por procedimento" (item 11.4): por serviço, a receita dos
// atendimentos concluídos no período, o custo dos insumos que eles gastaram e
// a comissão; a margem é o que sobra. Sessão de pacote tem valor 0, então a
// margem dela sai negativa (o pacote é pago na contratação).

export interface LinhaMargemBanco {
  servicoId: string | null;
  servicoNome: string | null;
  atendimentos: number;
  receita: number;
  custoInsumos: number;
  comissao: number;
}

export interface LinhaMargem extends LinhaMargemBanco {
  margem: number;
  /** % da receita; null sem receita. */
  pct: number | null;
  custoPorAtendimento: number;
}

/** O banco aceita até 366 dias: período maior fica nos últimos 366 dias até o fim. */
export const DIAS_MAX_MARGEM = 366;

const dia = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function periodoDaMargem(inicio: Date, fim: Date): { de: string; ate: string; cortado: boolean } {
  const ate = dia(fim);
  const limite = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() - DIAS_MAX_MARGEM);
  const cortado = inicio < limite;
  return { de: dia(cortado ? limite : inicio), ate, cortado };
}

export function relatorioMargem(linhas: LinhaMargemBanco[]) {
  const porServico: LinhaMargem[] = linhas
    .map((l) => {
      const margem = l.receita - l.custoInsumos - l.comissao;
      return {
        ...l,
        margem,
        pct: l.receita > 0 ? (margem / l.receita) * 100 : null,
        custoPorAtendimento: l.atendimentos > 0 ? l.custoInsumos / l.atendimentos : 0,
      };
    })
    .sort((a, b) => b.margem - a.margem || (a.servicoNome ?? '').localeCompare(b.servicoNome ?? '', 'pt-BR'));
  const soma = (k: 'atendimentos' | 'receita' | 'custoInsumos' | 'comissao') => linhas.reduce((s, l) => s + l[k], 0);
  const receita = soma('receita');
  const custoInsumos = soma('custoInsumos');
  const comissao = soma('comissao');
  const margem = receita - custoInsumos - comissao;
  return {
    atendimentos: soma('atendimentos'),
    receita,
    custoInsumos,
    comissao,
    margem,
    pct: receita > 0 ? (margem / receita) * 100 : null,
    porServico,
  };
}
export type RelatorioMargem = ReturnType<typeof relatorioMargem>;
