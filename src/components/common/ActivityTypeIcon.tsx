import type { ComponentType } from 'react';
import { User } from 'lucide-react';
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
};

/**
 * Ícone por tipo de atividade, o mesmo no feed do painel, na central de
 * atividades e no detalhe. Os ilustrados têm tamanho fixo; `className` só vale
 * para o "cliente", que segue de traço até chegar o desenho dele.
 */
export function ActivityTypeIcon({ tipo, className = 'h-5 w-5' }: { tipo: string; className?: string }) {
  if (tipo === 'cliente') return <User className={className} />;
  const Icone = ICONE_POR_TIPO[tipo] ?? Calendario;
  return <Icone />;
}
