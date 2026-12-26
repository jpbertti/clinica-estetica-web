// Depois de liberar um horário (13.6): quem da lista de espera cabe nele.
// Encaixar leva para o novo agendamento já com a cliente, o serviço e a
// profissional do horário que abriu; o WhatsApp vai com a mensagem pronta.
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { confirmacaoRepo, type SemConfirmacao } from '@/repositories/confirmacao';
import { useEncaixar } from '@/features/listaEspera/useEncaixar';
import { useT } from '@/i18n';
import { ContatoCliente } from './ContatoCliente';
import { quandoCurto } from './confirmacao';

const CalendarioCancelado = iconeSistema('calendario-cancelado');
const ListaEspera = iconeSistema('lista-espera');
const CalendarioAgendar = iconeSistema('calendario-agendar');

export function EsperaParaHorarioModal({
  horario,
  clinicaNome,
  onClose,
}: {
  horario: SemConfirmacao;
  clinicaNome: string;
  onClose: () => void;
}) {
  const t = useT();
  const encaixar = useEncaixar();
  const quando = quandoCurto(horario.dataHora);
  const { data, isLoading, isError } = useQuery({
    ...DE_APOIO,
    queryKey: ['confirmacao', 'espera', horario.agendamentoId],
    queryFn: () => confirmacaoRepo.esperaParaHorario(horario.agendamentoId),
  });

  return (
    <Modal
      open
      onClose={onClose}
      icon={<CalendarioCancelado />}
      title={t('presenca.liberado')}
      subtitle={t('presenca.linha', { servico: horario.servicoNome, quando })}
      footer={
        <Button variant="cancel" className="w-full" onClick={onClose}>
          {t('presenca.fechar')}
        </Button>
      }
    >
      <div className="mb-3 flex items-center gap-2">
        <ListaEspera />
        <h3 className="font-semibold text-ink">{t('presenca.esperaTitulo')}</h3>
      </div>
      {isLoading ? null : isError || !data || data.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('presenca.esperaVazia')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.map((e) => (
            <li key={e.esperaId} className="rounded-2xl bg-bg p-3">
              <p className="font-semibold text-ink">{e.clienteNome}</p>
              <p className="mt-0.5 text-sm text-ink-muted">
                {e.servicoNome ?? t('presenca.qualquerServico')} · {e.profissionalNome ?? t('presenca.qualquerProfissional')}
              </p>
              {e.preferencia && <p className="mt-0.5 text-xs text-ink-muted">{e.preferencia}</p>}
              <div className="mt-2 flex flex-col gap-2">
                <Button
                  size="sm"
                  className="w-full"
                  leftIcon={<CalendarioAgendar />}
                  onClick={async () => {
                    const ok = await encaixar({
                      id: e.esperaId,
                      clienteId: e.clienteId,
                      clienteNome: e.clienteNome,
                      servicoId: horario.servicoId,
                      servicoNome: horario.servicoNome,
                      profissionalId: horario.profissionalId,
                    });
                    if (ok) onClose();
                  }}
                >
                  {t('presenca.encaixar')}
                </Button>
                <ContatoCliente
                  className="grid grid-cols-2 gap-2"
                  tamanho="sm"
                  telefone={e.clienteTelefone}
                  mensagem={t('presenca.mensagemEspera', { cliente: e.clienteNome, clinica: clinicaNome, quando })}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
