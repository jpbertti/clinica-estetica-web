// Cartão "Sem confirmação" do Início (item 13.6): quem recebeu o lembrete e
// não confirmou dentro do prazo. A clínica liga, manda WhatsApp, marca que
// confirmou por telefone ou libera o horário (nunca sai sozinho). O admin vê
// todos; a profissional, só os dela. Some quando não há ninguém ou se der erro.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { confirmacaoRepo, type SemConfirmacao } from '@/repositories/confirmacao';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { ContatoCliente } from './ContatoCliente';
import { EsperaParaHorarioModal } from './EsperaParaHorarioModal';
import { quandoCurto } from './confirmacao';
import { consultaSemConfirmacao } from '@/features/painel/consultas';

const CalendarioHorario = iconeSistema('calendario-horario');
const CalendarioConfirmado = iconeSistema('calendario-confirmado');
const CalendarioCancelado = iconeSistema('calendario-cancelado');

export function ResumoSemConfirmacao({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const qc = useQueryClient();
  const clinicaNome = useAuth((s) => s.getClinicaAtiva()?.nome ?? '');
  const podeEspera = useAuth((s) => s.hasPermissao('lista_espera'));
  const { data, isError } = useQuery({ ...consultaSemConfirmacao(clinicaId), ...DE_APOIO });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [liberar, setLiberar] = useState<SemConfirmacao | null>(null);
  const [liberando, setLiberando] = useState(false);
  const [espera, setEspera] = useState<SemConfirmacao | null>(null);

  if (isError || !data || data.length === 0) {
    return espera ? <EsperaParaHorarioModal horario={espera} clinicaNome={clinicaNome} onClose={() => setEspera(null)} /> : null;
  }

  const atualizar = () => {
    void qc.invalidateQueries({ queryKey: consultaSemConfirmacao(clinicaId).queryKey });
    void qc.invalidateQueries({ queryKey: ['appointments'] });
  };

  const confirmouTelefone = async (item: SemConfirmacao) => {
    setOcupado(item.agendamentoId);
    try {
      await confirmacaoRepo.confirmarPelaClinica(item.agendamentoId);
      toast.success(t('presenca.confirmouTelefoneToast'));
      atualizar();
    } catch (e) {
      toast.error(humanizeError(e, t('presenca.erroConfirmar')));
    } finally {
      setOcupado(null);
    }
  };

  const confirmarLiberar = async () => {
    if (!liberar) return;
    setLiberando(true);
    try {
      const r = await confirmacaoRepo.liberarHorario(liberar.agendamentoId);
      toast.success(t(r.reembolsoPendente ? 'presenca.liberadoReembolso' : 'presenca.liberado'));
      if (podeEspera) setEspera(liberar);
      setLiberar(null);
      atualizar();
    } catch (e) {
      toast.error(humanizeError(e, t('presenca.erroLiberar')));
    } finally {
      setLiberando(false);
    }
  };

  return (
    <section>
      <div className="mb-4 flex items-center gap-3">
        <CalendarioHorario />
        <div>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('presenca.cardTitulo')}</h2>
          <p className="text-sm text-ink-muted">
            {data.length === 1 ? t('presenca.cardUm') : t('presenca.cardN', { n: data.length })}
          </p>
        </div>
      </div>
      <ul className="flex flex-col gap-3">
        {data.map((item) => {
          const quando = quandoCurto(item.dataHora);
          return (
            <li key={item.agendamentoId} className="rounded-2xl bg-status-warning-light p-4 shadow-card ring-1 ring-status-warning/30">
              <p className="font-semibold text-ink">{item.clienteNome}</p>
              <p className="mt-0.5 text-sm text-ink-muted">
                {t('presenca.linha', { servico: item.servicoNome, quando })}
                {item.profissionalNome ? ` · ${t('presenca.comProfissional', { nome: item.profissionalNome })}` : ''}
              </p>
              {item.clienteTelefone ? (
                <ContatoCliente
                  className="mt-3 grid grid-cols-2 gap-2"
                  tamanho="sm"
                  telefone={item.clienteTelefone}
                  mensagem={t('presenca.mensagemCliente', {
                    cliente: item.clienteNome,
                    clinica: clinicaNome,
                    servico: item.servicoNome,
                    quando,
                  })}
                />
              ) : (
                <p className="mt-3 text-xs text-ink-muted">{t('presenca.semTelefone')}</p>
              )}
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<CalendarioConfirmado />}
                  loading={ocupado === item.agendamentoId}
                  onClick={() => void confirmouTelefone(item)}
                >
                  {t('presenca.confirmouTelefone')}
                </Button>
                <Button size="sm" variant="outline" leftIcon={<CalendarioCancelado />} onClick={() => setLiberar(item)}>
                  {t('presenca.liberar')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={!!liberar}
        variant="danger"
        icon={<CalendarioCancelado />}
        title={t('presenca.liberarTitulo')}
        message={
          liberar
            ? t('presenca.liberarTexto', {
                cliente: liberar.clienteNome,
                servico: liberar.servicoNome,
                quando: quandoCurto(liberar.dataHora),
              })
            : ''
        }
        confirmLabel={t('presenca.liberar')}
        loading={liberando}
        onConfirm={() => void confirmarLiberar()}
        onCancel={() => setLiberar(null)}
      />
      {espera && <EsperaParaHorarioModal horario={espera} clinicaNome={clinicaNome} onClose={() => setEspera(null)} />}
    </section>
  );
}
