import type { ComponentType } from 'react';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Calendario = iconeSistema('calendario');
const CalendarioConfirmado = iconeSistema('calendario-confirmado');
const CalendarioCancelado = iconeSistema('calendario-cancelado');
const CalendarioReagendamento = iconeSistema('calendario-reagendamento');
const CalendarioHorario = iconeSistema('calendario-horario');
const Lapis = iconeSistema('lapis');
const Venda = iconeSistema('venda');
const Configuracao = iconeSistema('configuracao2');
const Brilho = iconeSistema('brilho');
const CaixaRegistradora = iconeSistema('caixa-registradora');
const Profissional = iconeSistema('vazio-profissionais');
const Cliente = iconeSistema('user');

/** Tipo de atividade → ícone ilustrado combinado com o usuário (DESIGN.md › Ícones ilustrados). */
const ICONE_POR_TIPO: Record<string, ComponentType<{ className?: string }>> = {
  agendamento: Calendario,
  confirmacao: CalendarioConfirmado,
  cancelamento: CalendarioCancelado,
  reagendamento: CalendarioReagendamento,
  status_change: CalendarioHorario,
  mudanca_status: CalendarioHorario,
  edicao: Lapis,
  pagamento: Venda,
  venda: Venda,
  configuracao: Configuracao,
  avaliacao: Brilho,
  caixa: CaixaRegistradora,
  profissional: Profissional,
  cliente: Cliente,
};

/**
 * O banco grava o cancelamento de agendamento como "mudança de status"
 * (fn_audit_agendamento), com o status novo em `metadata.changes`.
 */
function cancelouAgendamento(metadata?: Record<string, unknown> | null): boolean {
  const changes = metadata?.changes;
  if (!Array.isArray(changes)) return false;
  return changes.some(
    (c) => !!c && typeof c === 'object' && (c as { field?: unknown }).field === 'status' && (c as { new?: unknown }).new === 'cancelado',
  );
}

/**
 * Ícone por tipo de atividade, o mesmo no feed do painel, na central de
 * atividades e no detalhe. Todos ilustrados, com o tamanho fixo da biblioteca.
 */
export function ActivityTypeIcon({ tipo, metadata }: { tipo: string; metadata?: Record<string, unknown> | null }) {
  const Icone =
    (tipo === 'mudanca_status' || tipo === 'status_change') && cancelouAgendamento(metadata)
      ? CalendarioCancelado
      : ICONE_POR_TIPO[tipo] ?? Calendario;
  return <Icone />;
}
