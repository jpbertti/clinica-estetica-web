// Agenda da equipe (item 7.4). Uma tela só para o admin e a profissional:
//   admin        todos os profissionais da clínica, com o seletor e o botão
//                "Novo agendamento"; grade com uma coluna por profissional.
//   profissional só a própria agenda.
// Os dados vêm de useAgenda e as ações de useAcoesAgenda.
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { useT } from '@/i18n';
import { useAgenda, type EscopoAgenda } from './useAgenda';
import { useAcoesAgenda } from './useAcoesAgenda';
import { MesEDias, SeletorProfissional, VistaEFiltro } from './AgendaControles';
import { AgendaConteudo, TituloDaLista } from './AgendaConteudo';
import { DialogosAgenda } from './DialogosAgenda';

export function AgendaScreen({ escopo }: { escopo: EscopoAgenda }) {
  const navigate = useNavigate();
  const tr = useT();
  const { userId, userTipo, clinicaAtivaId } = useAuth();
  const agenda = useAgenda({ escopo, clinicaId: clinicaAtivaId, userId });
  const acoes = useAcoesAgenda({
    escopo,
    clinicaId: clinicaAtivaId,
    userId,
    userTipo,
    activeCaixaId: agenda.activeCaixaId,
    recarregar: agenda.recarregar,
  });
  const ehAdmin = escopo === 'admin';

  return (
    <div className="min-w-0">
      <PageHeader
        title={tr('navegacao.agenda')}
        actions={
          ehAdmin ? (
            <>
              {/* Celular: só ícone */}
              <Button
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => navigate('/admin/agendamentos/novo')}
                className="sm:hidden"
                aria-label={tr('profissional.novoAgendamento')}
              >
                <span className="sr-only">{tr('profissional.novoAgendamento')}</span>
              </Button>
              {/* Desktop: texto + ícone */}
              <Button
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => navigate('/admin/agendamentos/novo')}
                className="hidden sm:inline-flex"
              >
                {tr('profissional.novoAgendamento')}
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="mb-8 flex flex-col gap-4">
        {ehAdmin && (
          <SeletorProfissional
            professionals={agenda.professionals}
            value={agenda.selectedProfId}
            onChange={agenda.setSelectedProfId}
          />
        )}
        <VistaEFiltro
          viewMode={agenda.viewMode}
          onViewMode={agenda.setViewMode}
          statusFilter={agenda.statusFilter}
          onStatusFilter={agenda.setStatusFilter}
        />
        <MesEDias
          selectedDate={agenda.selectedDate}
          onSelect={agenda.setSelectedDate}
          onChangeMonth={agenda.changeMonth}
          isUnavailable={agenda.isDayUnavailable}
          mostrarDias={agenda.viewMode !== 'monthly'}
        />
      </div>

      {!agenda.loading && !agenda.error && <TituloDaLista agenda={agenda} />}
      <AgendaConteudo agenda={agenda} onAction={acoes.acao} />

      <DialogosAgenda escopo={escopo} userId={userId} acoes={acoes} recarregar={agenda.recarregar} />
    </div>
  );
}
