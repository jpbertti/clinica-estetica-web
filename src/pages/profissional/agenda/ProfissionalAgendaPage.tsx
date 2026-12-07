import { AgendaScreen } from '@/features/agenda/AgendaScreen';

/** Agenda da profissional: só a própria (item 7.4). */
export default function ProfissionalAgendaPage() {
  return <AgendaScreen escopo="profissional" />;
}
