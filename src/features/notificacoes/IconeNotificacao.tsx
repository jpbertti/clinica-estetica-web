import type { ComponentType } from 'react';
import { CreditCard, Layers, RotateCcw } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Calendario = iconeSistema('calendario');
const CalendarioCancelado = iconeSistema('calendario-cancelado');
const CalendarioReagendamento = iconeSistema('calendario-reagendamento');
const CalendarioConfirmado = iconeSistema('calendario-confirmado');
const CalendarioHorario = iconeSistema('calendario-horario');
const Brilho = iconeSistema('brilho');
const Avaliar = iconeSistema('vazio-avaliacoes');
const Cartao = iconeSistema('cartao');
const Fidelidade = iconeSistema('vazio-fidelidade');
const Usuario = iconeSistema('user');
const NovoProfissional = iconeSistema('adicionar-profissional');
const Orcamento = iconeSistema('orcamentos');
const LinkPagamento = iconeSistema('link-pagamento');
const Aniversario = iconeSistema('aniversario');
const Presente = iconeSistema('presente');
const Orientacoes = iconeSistema('orientacao-pos-atendimento');
const Insumos = iconeSistema('insumos');
const Sino = iconeSistema('vazio-notificacoes');

type Icone = ComponentType<{ className?: string }>;

/** Tipo de notificação → ícone ilustrado combinado com o usuário (DESIGN.md › Ícones ilustrados). */
const ILUSTRADO: Record<string, Icone> = {
  agendamento: Calendario,
  cancelamento: CalendarioCancelado,
  reagendamento: CalendarioReagendamento,
  confirmado: CalendarioConfirmado,
  concluido: CalendarioConfirmado,
  status_change: CalendarioHorario,
  avaliacao: Brilho,
  avaliacao_recebida: Brilho,
  boas_vindas: Brilho,
  avaliar: Avaliar,
  avaliacao_baixa: Avaliar,
  pagamento: Cartao,
  fidelidade: Fidelidade,
  novo_usuario: Usuario,
  novo_profissional: NovoProfissional,
  orcamento: Orcamento,
  link_pagamento: LinkPagamento,
  aniversario: Aniversario,
  orientacoes: Orientacoes,
  insumos_alerta: Insumos,
  sem_confirmacao: CalendarioHorario,
  horario_liberado: CalendarioCancelado,
};

/** Ainda sem desenho combinado: seguem de traço. Os demais (o antigo sino) usam vazio-notificacoes. */
const DE_TRACO: Record<string, Icone> = {
  assinatura: CreditCard,
  novo_procedimento: Layers,
  retorno: RotateCcw,
};

/**
 * Ícone da notificação, no admin, no profissional e no cliente. No aniversário,
 * o cliente vê o presente (é o presente da clínica para ele); a clínica vê o
 * aniversario. `className` só vale para os de traço.
 */
export function IconeNotificacao({
  tipo,
  paraCliente = false,
  className = 'h-5 w-5',
}: {
  tipo?: string | null;
  paraCliente?: boolean;
  className?: string;
}) {
  if (tipo === 'aniversario' && paraCliente) return <Presente />;
  const Ilustrado = tipo ? ILUSTRADO[tipo] : undefined;
  if (Ilustrado) return <Ilustrado />;
  const Traco = tipo ? DE_TRACO[tipo] : undefined;
  if (Traco) return <Traco className={className} />;
  return <Sino />;
}
