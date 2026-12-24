// Corpo da agenda: título do dia (ou do mês) e a vista escolhida, com os
// estados de carregando, erro e vazio.
import { XCircle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/common/EmptyState';
import { AppointmentRow, GridView, MonthlyView, MultiProfGridView, type ActionId } from '@/components/agenda/AgendaViews';
import type { AppointmentModel } from '@/types/models';
import { capitalizar } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import type { Agenda } from './useAgenda';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioAgenda = iconeSistema('vazio-agenda');

type OnAction = (action: ActionId, appt: AppointmentModel) => void;

/** Dia da semana + quantos atendimentos, e a data em Playfair. */
export function TituloDaLista({ agenda }: { agenda: Agenda }) {
  const tr = useT();
  const lang = useI18n((s) => s.lang);
  const { viewMode, selectedDate, appointments } = agenda;
  const contagem = tr(appointments.length === 1 ? 'agenda.countOne' : 'agenda.countMany', { n: appointments.length });
  return (
    <div key={viewMode === 'monthly' ? 'mes' : selectedDate.toDateString()} className="anim-swap mb-4">
      {viewMode === 'monthly' ? (
        <>
          <p className="eyebrow">{tr('agenda.wholeMonth')}</p>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{contagem}</h2>
        </>
      ) : (
        <>
          <p className="eyebrow">
            {capitalizar(selectedDate.toLocaleDateString(lang, { weekday: 'long' }))}
            {' · '}
            {contagem}
          </p>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">
            {selectedDate.toLocaleDateString(lang, { day: 'numeric', month: 'long' })}
          </h2>
        </>
      )}
    </div>
  );
}

export function AgendaConteudo({ agenda, onAction }: { agenda: Agenda; onAction: OnAction }) {
  const tr = useT();
  const { loading, error, appointments, viewMode, todos, activeCaixaId } = agenda;

  if (loading) {
    return (
      <Card>
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="skeleton h-10 w-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-3 w-1/3" />
                <div className="skeleton h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </Card>
    );
  }
  if (error) {
    return (
      <EmptyState
        icon={<XCircle className="h-10 w-10 text-status-error" />}
        title={tr('comum.errorLoading')}
        description={error}
        action={
          <button type="button" onClick={agenda.recarregar} className="text-sm font-bold text-primary underline">
            {tr('comum.tryAgain')}
          </button>
        }
      />
    );
  }
  if (appointments.length === 0) {
    return (
      <EmptyState
        icon={<VazioAgenda />}
        title={viewMode === 'monthly' ? tr('agenda.emptyMonth') : tr('agenda.emptyDay')}
      />
    );
  }
  if (viewMode === 'monthly') {
    return (
      <MonthlyView
        grouped={agenda.monthlyGrouped}
        onAction={onAction}
        activeCaixaId={activeCaixaId}
        showProfessional={todos}
      />
    );
  }
  if (viewMode === 'grid' && todos) {
    return (
      <MultiProfGridView
        professionals={agenda.professionals.map((p) => ({ id: p.id, nome: p.nomeCompleto, avatarUrl: p.avatarUrl }))}
        appointments={appointments}
        lunchByProf={agenda.lunchByProf}
        blocksByProf={agenda.blocksByProf}
        openHour={agenda.openHour}
        closeHour={agenda.closeHour}
        onAction={onAction}
        activeCaixaId={activeCaixaId}
      />
    );
  }
  if (viewMode === 'grid') {
    return (
      <GridView
        appointments={appointments}
        lunch={agenda.lunch}
        blocks={agenda.agendaBlocks}
        onAction={onAction}
        activeCaixaId={activeCaixaId}
      />
    );
  }
  return (
    <Card className="!p-0">
      <ul className="divide-y divide-divider">
        {appointments.map((a) => (
          <li key={a.id} className="px-4 py-3 md:px-6">
            <AppointmentRow
              appt={a}
              onAction={(action) => onAction(action, a)}
              activeCaixaId={activeCaixaId}
              showProfessional={todos}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}
