import type { FidelidadeRecompensaModel } from '@/types/models';

type Recompensa = Pick<FidelidadeRecompensaModel, 'tipo' | 'valor' | 'servicoId'>;

/**
 * A recompensa pode ser usada neste agendamento? Serviço grátis de um serviço
 * específico só vale nele. Sem o serviço do agendamento, quem decide é o banco
 * (fidelidade_resgatar), que recusa com mensagem.
 */
export const recompensaValeNoAgendamento = (r: Recompensa, servicoId?: string | null): boolean =>
  !(r.tipo === 'servico_gratis' && r.servicoId && servicoId && r.servicoId !== servicoId);

/**
 * Desconto (R$) que a recompensa dá sobre o preço, a mesma conta de
 * fidelidade_resgatar. Produto grátis e brinde são entregues na clínica e não
 * mexem no valor do serviço.
 */
export const descontoDaRecompensa = (r: Recompensa | undefined, preco: number): number => {
  if (!r || preco <= 0) return 0;
  switch (r.tipo) {
    case 'desconto_percentual':
      return Math.round(preco * Math.min(Math.max(r.valor ?? 0, 0), 100)) / 100;
    case 'credito_reais':
      return Math.min(Math.max(r.valor ?? 0, 0), preco);
    case 'servico_gratis':
      return preco;
    default:
      return 0;
  }
};
