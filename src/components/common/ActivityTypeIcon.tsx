import {
  Activity,
  Banknote,
  Calendar,
  CalendarClock,
  CalendarDays,
  Pencil,
  Plus,
  Settings,
  User,
  Users,
  Wallet,
} from 'lucide-react';

/**
 * Ícone padrão por tipo de atividade do dashboard. Centraliza a escolha do
 * ícone usada no feed, na lista e no detalhe.
 *  - pagamento / venda → dinheiro com "+" (entrada de dinheiro)
 *  - mudança de status → calendário
 */
export function ActivityTypeIcon({ tipo, className = 'h-4 w-4' }: { tipo: string; className?: string }) {
  if (tipo === 'pagamento' || tipo === 'venda') {
    return (
      <span className="relative inline-flex">
        <Banknote className={className} />
        <span className="absolute -right-1 -top-1 flex h-3 w-3 items-center justify-center rounded-full bg-primary text-white">
          <Plus className="h-2 w-2 [--icon-stroke:4]" />
        </span>
      </span>
    );
  }
  switch (tipo) {
    case 'status_change':
    case 'mudanca_status':
      return <CalendarClock className={className} />;
    case 'edicao':
      return <Pencil className={className} />;
    case 'agendamento':
    case 'reagendamento':
    case 'confirmacao':
      return <CalendarDays className={className} />;
    case 'cliente':
      return <User className={className} />;
    case 'configuracao':
      return <Settings className={className} />;
    case 'caixa':
      return <Wallet className={className} />;
    case 'profissional':
      return <Users className={className} />;
    case 'avaliacao':
      return <Activity className={className} />;
    default:
      return <Calendar className={className} />;
  }
}
