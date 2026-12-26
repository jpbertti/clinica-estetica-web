import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle,
  Clock,
  DollarSign,
  Download,
  FileSignature,
  FileText,
  Images,
  NotebookPen,
  Printer,
  Receipt,
  UserX,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  anamneseRepo,
  appointmentsRepo,
  caixaRepo,
  evolucoesRepo,
  fotosAntesDepoisRepo,
  nfseRepo,
  packagesRepo,
  termosAssinadosRepo,
} from '@/repositories';
import { planErrorMessage } from '@/features/flags/planErrors';
import { loadPackagePayCtx, type PackagePayCtx } from '@/features/atendimentos/packagePayment';
import { useAppConfig } from '@/stores/appConfig';
import type {
  AppointmentModel,
  AppointmentStatus,
  FichaAnamneseModel,
  FotoSessaoModel,
  NfseNotaModel,
  TermoAssinadoModel,
} from '@/types/models';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { PaymentDialog, type PaymentResult } from '@/components/dialogs/PaymentDialog';
import { AdminRescheduleModal } from '@/components/agenda/AdminRescheduleModal';
import { ReciboPrint } from '@/features/recibo/ReciboPrint';
import { moeda, dataBR, dataHoraBR } from '@/utils/format';
import { getPaymentInfo } from '@/utils/formaPagamento';
import { humanizeError } from '@/lib/errors';
import { podeTerEvolucao } from '@/features/evolucao/evolucao';
import { useVeProntuario } from '@/features/clientes/useVeProntuario';
import { esperaODia } from '@/features/agenda/diaFuturo';
import { avisarStatus } from '@/features/agenda/avisarStatus';
import { CancelarAtendimentoDialog } from '@/features/agenda/CancelarAtendimentoDialog';
import { confirmarDevolucao, confirmarFalta, temDevolucaoPendente } from '@/features/agenda/confirmacoes';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';

const STATUS_OPCOES: { value: AppointmentStatus; label: string; icon: typeof CheckCircle; color: string }[] = [
  { value: 'confirmado', label: 'Confirmar', icon: CheckCircle, color: 'text-status-info' },
  { value: 'concluido', label: 'Concluir', icon: CheckCircle, color: 'text-primary' },
  { value: 'pendente', label: 'Voltar p/ pendente', icon: Clock, color: 'text-accent' },
  { value: 'no_show', label: 'No-show', icon: UserX, color: 'text-status-warning' },
  { value: 'cancelado', label: 'Cancelar', icon: XCircle, color: 'text-status-error' },
];

interface Props {
  appointment: AppointmentModel;
  basePath: string;
  clinicaId: string | null;
  actorId: string | null;
  onClose: () => void;
  onChanged: () => void;
}

export function AppointmentActionsModal({ appointment, basePath, clinicaId, actorId, onClose, onChanged }: Props) {
  const navigate = useNavigate();
  const t = useT();
  const semProntuario = useVeProntuario(clinicaId, appointment.clienteId) === false;
  const { descontoMaximoPercentual, nomeComercial, logoUrl, endereco, cidade, uf } = useAppConfig();
  const descontoMaximo = descontoMaximoPercentual;

  const [fichas, setFichas] = useState<FichaAnamneseModel[]>([]);
  const [termos, setTermos] = useState<TermoAssinadoModel[]>([]);
  const [fotos, setFotos] = useState<FotoSessaoModel[]>([]);
  const podeNota = useAuth((s) => s.hasPermissao('financeiro'));
  const podeCaixa = useAuth((s) => s.hasPermissao('caixa'));
  const [notas, setNotas] = useState<NfseNotaModel[]>([]);
  const [temEvolucao, setTemEvolucao] = useState<boolean | null>(null);

  const [statusOpen, setStatusOpen] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<{ target: 'pagar' | 'concluido'; caixaId: string } | null>(null);
  const [pkgCtx, setPkgCtx] = useState<PackagePayCtx | null>(null);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [caixaWarn, setCaixaWarn] = useState(false);
  const [busy, setBusy] = useState(false);

  const ag = appointment.id;
  const pago = !!appointment.pago;
  const payInfo = getPaymentInfo(appointment);

  const loadDocs = () => {
    anamneseRepo.listByAppointment(ag).then(setFichas).catch(() => setFichas([]));
    termosAssinadosRepo.listByAppointment(ag).then(setTermos).catch(() => setTermos([]));
    fotosAntesDepoisRepo.listByAppointment(ag).then(setFotos).catch(() => setFotos([]));
    nfseRepo.listByAppointment(ag).then(setNotas).catch(() => setNotas([]));
    evolucoesRepo.agendamentosComEvolucao([ag]).then((c) => setTemEvolucao(c.has(ag))).catch(() => setTemEvolucao(null));
  };
  useEffect(loadDocs, [ag]);

  const go = (path: string) => { onClose(); navigate(path); };

  const changeStatus = async (value: AppointmentStatus) => {
    if (esperaODia(value, appointment.dataHora)) {
      toast.error(t('agenda.onlyToday'));
      return;
    }
    // Cancelar e marcar falta avisam a cliente: pergunta antes (T-37).
    if (value === 'cancelado') {
      setCancelando(true);
      return;
    }
    if ((value === 'no_show' || value === 'ausente') && !(await confirmarFalta(t, appointment))) return;
    // Concluir sem pagamento → coletar pagamento (caixa + PaymentDialog). Sem a
    // permissão Caixa, conclui e o pagamento fica para quem cuida do caixa (T-10).
    if (value === 'concluido' && !pago && podeCaixa) {
      await openPayment('concluido');
      return;
    }
    setBusy(true);
    try {
      await appointmentsRepo.updateStatus(ag, value);
      toast.success(value === 'concluido' && !pago ? t('agenda.concluidoSemPagamento') : 'Status atualizado.');
      setStatusOpen(false);
      if (actorId) await avisarStatus(appointment, value, actorId);
      onChanged();
    } catch (e) {
      toast.error(humanizeError(e, 'Erro ao alterar status.'));
    } finally {
      setBusy(false);
    }
  };

  const cancelar = async (devolver: boolean) => {
    try {
      const { reembolsoPendente } = await appointmentsRepo.cancelarPelaEquipe(ag, devolver);
      setCancelando(false);
      setStatusOpen(false);
      toast.success(t(reembolsoPendente ? 'agenda.canceladoDevolver' : 'agenda.cancelado'));
      if (actorId) await avisarStatus(appointment, 'cancelado', actorId);
      onChanged();
    } catch (e) {
      toast.error(humanizeError(e, t('comum.updateError')));
    }
  };

  const registrarDevolucao = async () => {
    if (!(await confirmarDevolucao(t, appointment))) return;
    setBusy(true);
    try {
      const valor = await appointmentsRepo.registrarReembolso(ag);
      toast.success(t('agenda.devolucaoFeita', { valor: moeda(valor) }));
      onChanged();
    } catch (e) {
      toast.error(humanizeError(e, t('comum.updateError')));
    } finally {
      setBusy(false);
    }
  };

  const openPayment = async (target: 'pagar' | 'concluido') => {
    // O dinheiro entra no caixa da clínica do atendimento (T-12).
    const cid = appointment.clinicaId ?? clinicaId;
    if (!cid) return;
    const caixa = await caixaRepo.current(cid).catch(() => null);
    if (!caixa) { setCaixaWarn(true); return; }
    // Sessão de pacote não pago → cobra o valor do pacote (uma vez).
    const ctx = appointment.pacoteContratadoId ? await loadPackagePayCtx(appointment) : null;
    setPkgCtx(ctx && !ctx.alreadyPaid ? ctx : null);
    setStatusOpen(false);
    setPaymentTarget({ target, caixaId: caixa.id });
  };

  // Erro sobe para a janela de pagamento, que continua aberta (T-36).
  const handlePaymentConfirm = async (result: PaymentResult) => {
    if (!paymentTarget) return;
    const { target, caixaId } = paymentTarget;
    const concluir = target === 'concluido';
    if (pkgCtx) {
      // Pagamento de pacote: registra no contrato (uma entrada no caixa; sessões herdam).
      await packagesRepo.registerPayment({
        contratoId: pkgCtx.contract.id,
        caixaId,
        pagamento: result,
        agendamentoId: ag,
        concluir,
      });
      toast.success('Pagamento do pacote lançado.');
    } else {
      await appointmentsRepo.receberPagamento({ agendamentoId: ag, caixaId, pagamento: result, concluir });
      toast.success('Pagamento lançado.');
    }
    setPaymentTarget(null);
    setPkgCtx(null);
    onChanged();
  };

  // NFS-e (item 5.2): a mais nova manda; cancelada libera emitir de novo.
  const nota = notas.find((n) => n.status !== 'cancelada') ?? null;

  const avisarNota = (n: NfseNotaModel) => {
    if (n.status === 'emitida') toast.success('NFS-e emitida.');
    else if (n.status === 'erro') toast.error(n.mensagem || 'A prefeitura recusou a nota.');
    else toast.success('NFS-e enviada. A prefeitura pode levar alguns minutos.');
  };

  const emitirNfe = async () => {
    if (!clinicaId) return;
    setBusy(true);
    try {
      const n =
        nota && (nota.status === 'pendente' || nota.status === 'erro')
          ? await nfseRepo.acao(nota.id, 'emitir')
          : await nfseRepo.emitir({
              clinicaId,
              agendamentoId: ag,
              clienteId: appointment.clienteId,
              descricao: appointment.servicoNome ?? 'Atendimento',
              valor: appointment.valorTotal ?? 0,
              criadoPor: actorId,
            });
      avisarNota(n);
    } catch (e) {
      toast.error(planErrorMessage(e) ?? humanizeError(e, 'Erro ao emitir NFS-e.'));
    } finally {
      loadDocs();
      setBusy(false);
    }
  };

  const atualizarNfe = async () => {
    if (!nota) return;
    setBusy(true);
    try {
      const n = await nfseRepo.acao(nota.id, 'consultar');
      if (n.status === 'processando') toast('Ainda na prefeitura. Tente de novo em alguns minutos.');
      else avisarNota(n);
    } catch (e) {
      toast.error(humanizeError(e, 'Erro ao consultar a NFS-e.'));
    } finally {
      loadDocs();
      setBusy(false);
    }
  };

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={appointment.servicoNome ?? 'Atendimento'}
        subtitle={dataHoraBR(appointment.dataHora)}
        size="md"
      >
        <div className="space-y-5">
          {/* Status + valor */}
          <div className="rounded-xl bg-bg p-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-primary">{appointment.status}</span>
              <span className="text-ink-muted">
                {appointment.valorTotal != null ? moeda(appointment.valorTotal) : 'Sem valor'}
                {payInfo.isPaid
                  ? ` · Pago${payInfo.formaLabel ? ` (${payInfo.formaLabel})` : ''}`
                  : payInfo.isSinal
                    ? ' · Sinal pago'
                    : ''}
              </span>
            </div>
            {payInfo.isSinal && (
              <div className="mt-1.5 text-xs text-ink-muted">
                Sinal de {moeda(payInfo.paidAmount)}
                {payInfo.formaLabel ? ` · ${payInfo.formaLabel}` : ''} · falta{' '}
                <span className="font-bold text-status-error">{moeda(payInfo.remaining)}</span>
              </div>
            )}
            {appointment.reembolsadoEm ? (
              <p className="mt-1.5 text-sm text-ink">{t('agendamentoDetalhe.devolvidoEm', { data: dataBR(appointment.reembolsadoEm) })}</p>
            ) : (
              appointment.reembolsoPendente && <p className="mt-1.5 text-sm font-semibold text-status-error">{t('agendaVisao.refundPending')}</p>
            )}
            {appointment.motivoCancelamento && (
              <p className="mt-1.5 text-sm text-ink">
                {t('agendaVisao.motivoCancelamento', { motivo: appointment.motivoCancelamento })}
              </p>
            )}
          </div>

          {/* Ações do atendimento */}
          <Section title="Ações">
            <div className="grid grid-cols-2 gap-2">
              {!appointment.reembolsadoEm && (
                <ActionBtn icon={<CheckCircle className="h-4 w-4" />} label="Alterar status" onClick={() => setStatusOpen((v) => !v)} />
              )}
              {podeCaixa && temDevolucaoPendente(appointment) && (
                <ActionBtn icon={<DollarSign className="h-4 w-4" />} label={t('agenda.devolucaoAcao')} onClick={registrarDevolucao} />
              )}
              {!pago && podeCaixa && appointment.status !== 'cancelado' && (
                <ActionBtn
                  icon={<DollarSign className="h-4 w-4" />}
                  label={payInfo.isSinal ? 'Cobrar restante' : 'Lançar pagamento'}
                  onClick={() => openPayment('pagar')}
                />
              )}
              {!appointment.reembolsadoEm && (
                <ActionBtn icon={<CalendarClock className="h-4 w-4" />} label="Reagendar" onClick={() => setRescheduleOpen(true)} />
              )}
              {pago && appointment.valorTotal != null && (
                <ActionBtn icon={<Printer className="h-4 w-4" />} label="Imprimir recibo" onClick={() => window.print()} />
              )}
            </div>
            {statusOpen && (
              <div className="concentric [--p:8px] mt-2 space-y-1 border border-divider">
                {STATUS_OPCOES.filter((o) => o.value !== appointment.status).map((o) => (
                  <button type="button"
                    key={o.value}
                    disabled={busy}
                    onClick={() => changeStatus(o.value)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-bg"
                  >
                    <o.icon className={`h-4 w-4 ${o.color}`} />
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </Section>

          {/* Prontuário: só quem atende a cliente e o admin da clínica (P-07) */}
          {semProntuario ? (
            <Section title="Ficha / prontuário">
              <p className="px-3 py-2 text-sm text-ink-muted">{t('prontuario.restritoDesc')}</p>
            </Section>
          ) : (
            <>
              {/* Ficha */}
              <Section title="Ficha / prontuário">
                {fichas.map((f) => (
                  <DocRow key={f.id} icon={<FileText className="h-4 w-4" />} label={`Ficha ${f.modeloNome ?? f.tipo}`} onClick={() => go(`${basePath}/anamnese/${f.id}`)} />
                ))}
                <LinkBtn label="Nova ficha" onClick={() => go(`${basePath}?tab=prontuario&novo=1&ag=${ag}`)} />
              </Section>

              {/* Evolução (item 11.3): uma por atendimento */}
              <Section title="Evolução">
                {temEvolucao ? (
                  <DocRow icon={<NotebookPen className="h-4 w-4" />} label="Ver evolução" onClick={() => go(`${basePath}/evolucao/${ag}`)} />
                ) : podeTerEvolucao(appointment) ? (
                  <>
                    {appointment.status === 'concluido' && temEvolucao === false && (
                      <p className="px-3 py-1 text-sm font-semibold text-status-warning">Evolução pendente</p>
                    )}
                    <LinkBtn label="Registrar evolução" onClick={() => go(`${basePath}/evolucao/${ag}`)} />
                  </>
                ) : (
                  <p className="px-3 py-2 text-sm text-ink-muted">Disponível a partir do dia do atendimento.</p>
                )}
              </Section>

              {/* Termos */}
              <Section title="Termos de consentimento">
                {termos.map((termo) => (
                  <DocRow key={termo.id} icon={<FileSignature className="h-4 w-4" />} label={termo.invalidadoEm ? `${termo.titulo} (invalidado)` : termo.titulo} onClick={() => go(`${basePath}/termo/${termo.id}`)} />
                ))}
                <LinkBtn label="Assinar termo" onClick={() => go(`${basePath}?tab=termos&novo=1&ag=${ag}`)} />
              </Section>

              {/* Fotos */}
              <Section title="Fotos antes/depois">
                {fotos.map((s) => (
                  <DocRow key={s.id} icon={<Images className="h-4 w-4" />} label={s.titulo} onClick={() => go(`${basePath}/foto/${s.id}`)} />
                ))}
                <LinkBtn label="Nova sessão de fotos" onClick={() => go(`${basePath}?tab=fotos&novo=1&ag=${ag}`)} />
              </Section>
            </>
          )}

          {/* NFS-e */}
          <Section title="NFS-e">
            {nota?.status === 'emitida' ? (
              <>
                {nota.urlPdf && (
                  <a
                    href={nota.urlPdf}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-bg"
                  >
                    <Download className="h-4 w-4" /> Baixar NFS-e {nota.numero ? `nº ${nota.numero}` : ''}
                  </a>
                )}
                {nota.urlXml && (
                  <a
                    href={nota.urlXml}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink-muted hover:bg-bg"
                  >
                    <Download className="h-4 w-4" /> XML
                  </a>
                )}
                {nota.mensagem && <p className="px-3 py-1 text-xs text-ink-muted">{nota.mensagem}</p>}
              </>
            ) : nota?.status === 'processando' ? (
              <>
                <p className="px-3 py-2 text-sm text-ink-muted">NFS-e na prefeitura. Pode levar alguns minutos.</p>
                <ActionBtn icon={<Receipt className="h-4 w-4" />} label="Atualizar" onClick={atualizarNfe} disabled={busy} />
              </>
            ) : nota ? (
              <>
                <p className={`px-3 py-2 text-sm ${nota.status === 'erro' ? 'text-status-error' : 'text-ink-muted'}`}>
                  {nota.status === 'erro' ? `Não emitida: ${nota.mensagem ?? 'erro no emissor.'}` : 'NFS-e ainda não enviada.'}
                </p>
                {podeNota && (
                  <ActionBtn icon={<Receipt className="h-4 w-4" />} label="Tentar de novo" onClick={emitirNfe} disabled={busy} />
                )}
              </>
            ) : pago && !podeNota ? (
              <p className="px-3 py-2 text-sm text-ink-muted">{t('agenda.nfseSemPermissao')}</p>
            ) : pago ? (
              <ActionBtn icon={<Receipt className="h-4 w-4" />} label="Emitir NFS-e" onClick={emitirNfe} disabled={busy} />
            ) : (
              <p className="px-3 py-2 text-sm text-ink-muted">Disponível depois do pagamento.</p>
            )}
          </Section>
        </div>
      </Modal>

      {/* Recibo (oculto; revelado só na impressão / Salvar PDF) */}
      {pago && appointment.valorTotal != null && (
        <ReciboPrint
          clienteNome={appointment.clienteNome ?? 'Cliente'}
          servicoNome={appointment.servicoNome ?? 'Atendimento'}
          valor={appointment.valorTotal ?? 0}
          formaPagamento={appointment.formaPagamento}
          data={appointment.dataPagamento ?? appointment.dataHora}
          profissionalNome={appointment.profissionalNome}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          endereco={endereco}
          cidade={cidade}
          uf={uf}
        />
      )}

      {paymentTarget && (
        <PaymentDialog
          open
          appointment={appointment}
          descontoMaximoPercentual={descontoMaximo ?? 100}
          valorOverride={pkgCtx?.amount}
          jaPagoOnline={pkgCtx?.jaPagoOnline}
          onClose={() => { setPaymentTarget(null); setPkgCtx(null); }}
          onConfirm={handlePaymentConfirm}
        />
      )}

      {cancelando && (
        <CancelarAtendimentoDialog appointment={appointment} onClose={() => setCancelando(false)} onConfirm={cancelar} />
      )}
      {rescheduleOpen && (
        <AdminRescheduleModal
          appointment={appointment}
          actorId={actorId}
          onClose={() => setRescheduleOpen(false)}
          onRescheduled={() => { setRescheduleOpen(false); onChanged(); }}
        />
      )}

      <Modal
        open={caixaWarn}
        onClose={() => setCaixaWarn(false)}
        title="Caixa fechado"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => setCaixaWarn(false)}>Fechar</Button>
            <Button onClick={() => go('/admin/caixa')}>Abrir caixa</Button>
          </div>
        }
      >
        <p className="text-sm text-ink">É necessário abrir o caixa para lançar pagamentos.</p>
      </Modal>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-2 text-xs font-semibold text-ink-muted">{title}</h4>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function ActionBtn({ icon, label, onClick, disabled }: { icon: React.ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-2 rounded-xl border border-divider px-3 py-3 text-sm font-semibold text-primary transition-colors hover:bg-bg disabled:opacity-50"
    >
      {icon}
      {label}
    </button>
  );
}

function DocRow({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-bg">
      <span className="text-primary">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
    </button>
  );
}

function LinkBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-1 px-3 py-1.5 text-sm font-semibold text-accent hover:underline">
      + {label}
    </button>
  );
}
