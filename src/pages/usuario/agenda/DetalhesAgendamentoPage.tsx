import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BadgeCheck,
  Building2,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  FileSignature,
  FileText,
  History,
  Hourglass,
  Images,
  MapPin,
  Phone,
  Sparkles,
  Star,
  XCircle, CalendarX } from 'lucide-react';
import type {
  AppointmentModel,
  EvaluationModel,
  FichaAnamneseModel,
  FotoSessaoModel,
  TermoAssinadoModel,
} from '@/types/models';
import { anamneseRepo, appointmentsRepo, fotosAntesDepoisRepo, pagamentosRepo, termosAssinadosRepo } from '@/repositories';
import type { PagamentoConfigPublico } from '@/types/models';
import { loadPackagePayCtx, type PackagePayCtx } from '@/features/atendimentos/packagePayment';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { perfilRepo } from '@/repositories/perfil';
import { supabase } from '@/lib/supabase';
import { currency } from '@/utils/format';
import { CpfModal } from '@/components/dialogs/CpfModal';
import { Modal } from '@/components/dialogs/Modal';
import { ReciboPrint } from '@/features/recibo/ReciboPrint';
import { Download, Printer, Receipt } from 'lucide-react';
import { RescheduleSheet } from './_RescheduleSheet';
import { useT, useI18n } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { COLOR_ACCENT, COLOR_ERROR, COLOR_INFO, COLOR_PRIMARY } from '@/theme/tokens';
import { Avatar } from '@/components/common/Avatar';
import { MenuList, MenuItem } from '@/components/ui/MenuList';


function fmtTime(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function toBeginningOfSentenceCase(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

export default function DetalhesAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const formatFullDate = (d: Date) =>
    new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  const { state } = useLocation();
  const stateAppt = (state as any)?.appointment as
    | (AppointmentModel & { evaluation?: EvaluationModel | null })
    | undefined;
  const [appointment, setAppointment] = useState(stateAppt);
  const { nomeComercial, endereco, cidade, uf, logoUrl, telefoneFixo, whatsapp } = useAppConfig();
  // Contato da clínica DO agendamento (pode diferir da clínica ativa). Sempre
  // exibimos nome, endereço e telefone nos detalhes.
  const [clinicInfo, setClinicInfo] = useState<{ nome: string | null; endereco: string | null; telefone: string | null } | null>(null);
  const [showReschedule, setShowReschedule] = useState(false);
  const [reciboOpen, setReciboOpen] = useState(false);
  const [fichas, setFichas] = useState<FichaAnamneseModel[]>([]);
  const [termos, setTermos] = useState<TermoAssinadoModel[]>([]);
  const [fotos, setFotos] = useState<FotoSessaoModel[]>([]);
  const [pkgCtx, setPkgCtx] = useState<PackagePayCtx | null>(null);
  const [showCpf, setShowCpf] = useState(false);
  const userId = useAuth((s) => s.userId);
  const [payCfg, setPayCfg] = useState<PagamentoConfigPublico | null>(null);

  // Atualiza com dados frescos do BD (status, pagamento, avaliação) — o objeto
  // veio do state da navegação e pode estar desatualizado (ex.: após avaliar).
  useEffect(() => {
    const id = stateAppt?.id;
    if (!id) return;
    let cancel = false;
    appointmentsRepo
      .getById(id)
      .then((fresh) => { if (!cancel && fresh) setAppointment(fresh); })
      .catch(() => { /* mantém o snapshot do state */ });
    return () => { cancel = true; };
  }, [stateAppt?.id]);

  // Config de pagamento da clínica (se oferece pagamento online).
  useEffect(() => {
    const cid = appointment?.clinicaId;
    if (!cid) return;
    let cancel = false;
    pagamentosRepo.getConfigPublica(cid)
      .then((c) => { if (!cancel) setPayCfg(c); })
      .catch(() => { /* sem config / indisponível */ });
    return () => { cancel = true; };
  }, [appointment?.clinicaId]);

  // Carrega nome/endereço/telefone da clínica do agendamento (config pública).
  useEffect(() => {
    const cid = appointment?.clinicaId;
    if (!cid) { setClinicInfo(null); return; }
    let cancel = false;
    supabase
      .from('configuracoes_clinica')
      .select('nome_comercial, endereco, telefone_fixo, whatsapp')
      .eq('clinica_id', cid)
      .maybeSingle()
      .then(({ data }) => {
        if (cancel || !data) return;
        setClinicInfo({
          nome: data.nome_comercial ?? null,
          endereco: data.endereco ?? null,
          telefone: data.telefone_fixo || data.whatsapp || null,
        });
      });
    return () => { cancel = true; };
  }, [appointment?.clinicaId]);

  // Sessão de pacote: carrega o valor do pacote para exibir como total a pagar
  // (a primeira sessão "paga" o pacote inteiro; o valor por sessão é R$ 0).
  useEffect(() => {
    if (!appointment?.pacoteContratadoId) {
      setPkgCtx(null);
      return;
    }
    let cancel = false;
    loadPackagePayCtx(appointment)
      .then((ctx) => { if (!cancel) setPkgCtx(ctx); })
      .catch(() => { /* sem acesso / sem contrato */ });
    return () => { cancel = true; };
  }, [appointment?.id, appointment?.pacoteContratadoId]);

  useEffect(() => {
    const apptId = appointment?.id;
    if (!apptId) return;
    let cancel = false;
    anamneseRepo
      .listByAppointment(apptId)
      .then((list) => { if (!cancel) setFichas(list); })
      .catch(() => { /* sem fichas / sem acesso */ });
    termosAssinadosRepo
      .listByAppointment(apptId)
      .then((list) => { if (!cancel) setTermos(list); })
      .catch(() => { /* sem termos / sem acesso */ });
    fotosAntesDepoisRepo
      .listByAppointment(apptId)
      .then((list) => { if (!cancel) setFotos(list); })
      .catch(() => { /* sem fotos / sem acesso */ });
    return () => { cancel = true; };
  }, [appointment?.id]);

  if (!appointment) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<CalendarX />}
        title={t('cancelAppt.notFound')}
        description={t('nf.apptDesc')}
        action={<Button onClick={() => navigate('/agenda')}>{t('nf.toAgenda')}</Button>}
      />
    );
  }

  const status = (appointment.status ?? '').toLowerCase();
  const isCancelado = status === 'cancelado';
  const isFinalizado = status === 'concluido';

  const statusInfo = (() => {
    if (isCancelado) {
      return {
        color: COLOR_ERROR,
        bg: `${COLOR_ERROR}1A`,
        label: t('status.cancelado'),
        Icon: XCircle,
      };
    }
    if (isFinalizado) {
      return {
        color: COLOR_INFO,
        bg: `${COLOR_INFO}1A`,
        label: t('apd.statusFinished'),
        Icon: History,
      };
    }
    if (status === 'confirmado') {
      return {
        color: COLOR_PRIMARY,
        bg: `${COLOR_PRIMARY}1A`,
        label: t('status.confirmado'),
        Icon: CheckCircle2,
      };
    }
    return {
      color: COLOR_ACCENT,
      bg: `${COLOR_ACCENT}1A`,
      label: t('status.pendente'),
      Icon: Hourglass,
    };
  })();

  const dt = new Date(appointment.dataHora);
  const duracao = appointment.servicoDuracao ?? 60;
  const endDt = new Date(dt.getTime() + duracao * 60000);
  const startTime = fmtTime(dt);
  const endTime = fmtTime(endDt);

  const isRestricted = (dt.getTime() - Date.now()) / (1000 * 60 * 60) < 24;

  const handleCancel = () => {
    if (isRestricted) {
      setShowReschedule(true);
    } else {
      navigate('/cancelar-agendamento', { state: { appointment } });
    }
  };

  const hasEvaluation = !!appointment.evaluation;
  // Edição da avaliação liberada por 7 dias a partir da data em que foi avaliada.
  const canEditEvaluation = (() => {
    const iso = appointment.evaluation?.criadoEm;
    if (!iso) return false;
    const dias = (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24);
    return dias <= 7;
  })();

  const titulo = appointment.sessaoNumero
    ? `${appointment.servicoNome ?? t('common.servico')} - ${t('apd.session')} ${appointment.sessaoNumero}`
    : appointment.servicoNome ?? t('common.servico');

  // Sessão de pacote → mostra a foto do pacote; senão, a foto do serviço.
  const heroImage = pkgCtx?.contract.template?.imagemUrl ?? appointment.servicoImagem;

  // ---- Pagamento ----
  // Pacotes são pagos no contrato (fluxo próprio) — não exibe esse bloco aqui.
  const isPacote = !!appointment.pacoteContratadoId;
  const isPaid = !!appointment.pago;
  const valorAPagar = appointment.valorTotal ?? 0;
  const sinalPago = !isPaid && appointment.pagamentoTipo === 'sinal' && (appointment.valorPago ?? 0) > 0;
  const canPayOnline =
    !isPaid && !sinalPago && !isCancelado && !isPacote && valorAPagar > 0 && !!payCfg?.ativo;
  const formaPaga = appointment.formaPagamento ? t(`forma.${appointment.formaPagamento}`) : null;

  const doCheckout = () => {
    navigate('/checkout', {
      state: {
        appointmentId: appointment.id,
        clinicaId: appointment.clinicaId,
        payCfg,
        bookingData: {
          serviceId: appointment.servicoId,
          serviceName: titulo,
          price: currency(valorAPagar),
          priceValue: valorAPagar,
        },
        successTo: '/agenda',
      },
    });
  };

  // Pagamento online exige CPF (gateway). Coleta uma única vez se não houver.
  const goCheckout = async () => {
    if (!userId) return doCheckout();
    try {
      const cpf = await perfilRepo.getCpf(userId);
      if (cpf) doCheckout();
      else setShowCpf(true);
    } catch {
      setShowCpf(true);
    }
  };

  // Ações do agendamento: no fim da página, sem grudar na tela (reagendar e cancelar não concluem a tela).
  const renderActions = () => {
    if (isFinalizado) {
      if (hasEvaluation) {
        if (canEditEvaluation) {
          return (
            <Button
              size="lg"
              className="w-full"
              leftIcon={<Star className="h-4 w-4 text-accent-bright" fill="currentColor" />}
              onClick={() =>
                navigate(`/avaliar-atendimento?id=${appointment.id}`, {
                  state: { appointment, initialEvaluation: appointment.evaluation },
                })
              }
            >
              {t('apd.ratedEdit')}
            </Button>
          );
        }
        return (
          <p className="flex items-center justify-center gap-2 text-center text-sm font-semibold text-primary">
            <Star className="h-4 w-4 text-accent-bright" fill="currentColor" />
            {t('apd.rated')}
          </p>
        );
      }
      return (
        <Button
          size="lg"
          className="w-full"
          leftIcon={<Star className="h-4 w-4" />}
          onClick={() => navigate(`/avaliar-atendimento?id=${appointment.id}`, { state: { appointment } })}
        >
          {t('apd.rate')}
        </Button>
      );
    }
    if (isCancelado) return null;
    return (
      <>
        <Button size="lg" className="w-full" onClick={() => setShowReschedule(true)}>
          {t('apd.reschedule')}
        </Button>
        <button
          type="button"
          onClick={handleCancel}
          className="h-11 w-full rounded-xl text-sm font-semibold text-status-error transition-colors hover:bg-status-error-light"
        >
          {t('cancelAppt.title')}
        </button>
      </>
    );
  };

  const hasActions = !isCancelado;
  const temRegistros = fichas.length + termos.length + fotos.length > 0;
  const endereco_ = clinicInfo?.endereco || endereco || null;
  const telefone_ = clinicInfo?.telefone || telefoneFixo || whatsapp || null;

  const totalLabel =
    appointment.sessaoNumero != null && appointment.sessaoNumero > 1
      ? t('apd.duration')
      : pkgCtx
        ? t('apd.totalPackage')
        : t('cfm.totalService');
  const totalValor =
    appointment.sessaoNumero != null && appointment.sessaoNumero > 1
      ? `${duracao} min`
      : pkgCtx
        ? currency(pkgCtx.amount)
        : appointment.valorTotal != null
          ? currency(appointment.valorTotal)
          : t('apd.onRequest');

  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100dvh-7rem)] bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-3xl pb-10 pt-6">
        <PageHeader back title={t('apd.header')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* O atendimento: capa, nome e resumo num cartão só */}
          <section>
            <div className="relative overflow-hidden rounded-2xl shadow-card">
              {heroImage ? (
                <img
                  loading="eager"
                  decoding="async"
                  src={heroImage}
                  alt={appointment.servicoNome ?? ''}
                  className="h-48 w-full object-cover md:h-64"
                />
              ) : (
                <div className="flex h-48 w-full items-center justify-center bg-accent/10 md:h-64">
                  <Sparkles className="h-12 w-12 text-accent-bright" />
                </div>
              )}
              {/* Selo de status sobre a foto */}
              <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 shadow-card">
                <statusInfo.Icon className="h-4 w-4" style={{ color: statusInfo.color }} />
                <span className="text-xs font-semibold" style={{ color: statusInfo.color }}>
                  {statusInfo.label}
                </span>
              </span>
            </div>

            <p className="eyebrow mt-6">{t('apd.eyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{titulo}</h2>
            {appointment.sessaoNumero != null && (
              <p className="mt-1 text-sm text-ink-muted">
                {appointment.pacoteNome ? `${t('apd.planPrefix')}${appointment.pacoteNome}` : t('apd.partOfPackage')}
              </p>
            )}

            <div className="mt-4 overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <div className="divide-y divide-divider">
                <Linha
                  icone={<CalendarDays />}
                  label={t('apd.dateTime')}
                  valor={formatFullDate(dt)}
                  apoio={
                    <>
                      {t('apd.from')} <span className="num">{startTime}</span> {t('apd.to')}{' '}
                      <span className="num">{endTime}</span>
                    </>
                  }
                />
                <Linha
                  icone={<Avatar src={appointment.profissionalAvatar} name={appointment.profissionalNome ?? ''} size={40} />}
                  semFundo
                  label={t('common.profissional')}
                  valor={appointment.profissionalNome ?? t('common.profissional')}
                  destaque
                  apoio={toBeginningOfSentenceCase(appointment.profissionalCargo ?? t('bk.specialist'))}
                />
                <Linha
                  icone={<MapPin />}
                  label={t('apd.location')}
                  valor={clinicInfo?.nome || appointment.clinicaNome || nomeComercial}
                  destaque
                  apoio={endereco_ ?? undefined}
                />
                <Linha
                  icone={<Phone />}
                  label={t('apd.clinicPhone')}
                  valor={telefone_ ?? t('common.naoInformado')}
                  num={!!telefone_}
                />
              </div>

              <div className="space-y-3 border-t border-divider px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-ink">{totalLabel}</span>
                  <span className="num text-xl font-bold text-primary">{totalValor}</span>
                </div>
                {!isPacote && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="meta-label">{t('apd.payment')}</span>
                    {isPaid ? (
                      <Selo icone={<BadgeCheck />} className="bg-primary/10 text-primary">
                        {formaPaga ? `${t('apd.paid')} · ${formaPaga}` : t('apd.paid')}
                      </Selo>
                    ) : sinalPago ? (
                      <Selo icone={<BadgeCheck />} className="bg-primary/10 text-primary">
                        {t('apd.depositPaid')} · <span className="num">{currency(appointment.valorPago ?? 0)}</span>
                      </Selo>
                    ) : (
                      <Selo icone={<Building2 />} className="bg-accent/10 text-accent">
                        {t('apd.payAtClinic')}
                      </Selo>
                    )}
                  </div>
                )}
              </div>
            </div>

            {!isPacote && sinalPago && valorAPagar > 0 && (
              <p className="mt-3 text-center text-sm text-ink-muted">
                {t('apd.remainingA')}
                <span className="num">{currency(Math.max(valorAPagar - (appointment.valorPago ?? 0), 0))}</span>
                {t('apd.remainingB')}
              </p>
            )}

            {(canPayOnline || (appointment.pago && appointment.valorTotal != null)) && (
              <div className="mt-4 space-y-3">
                {canPayOnline && (
                  <Button size="lg" className="w-full" leftIcon={<CreditCard className="h-4 w-4" />} onClick={goCheckout}>
                    {t('opt.payOnlineTitle')}
                  </Button>
                )}
                {appointment.pago && appointment.valorTotal != null && (
                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full"
                    leftIcon={<Receipt className="h-4 w-4" />}
                    onClick={() => setReciboOpen(true)}
                  >
                    {t('apd.receipt')}
                  </Button>
                )}
              </div>
            )}
          </section>

          {/* Ficha, termo e fotos do atendimento */}
          {temRegistros && (
            <section>
              <p className="eyebrow">{t('apd.docsEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('apd.docsTitle')}</h2>
              <MenuList className="mt-4">
                {fichas.map((f) => (
                  <MenuItem
                    key={f.id}
                    icone={<FileText />}
                    titulo={`${t('apd.formPrefix')}${f.modeloNome ?? f.tipo}`}
                    descricao={t('apd.formSection')}
                    onClick={() => navigate(`/minha-ficha/${f.id}`)}
                  />
                ))}
                {termos.map((tm) => (
                  <MenuItem
                    key={tm.id}
                    icone={<FileSignature />}
                    titulo={tm.titulo}
                    descricao={t('apd.termSection')}
                    onClick={() => navigate(`/meu-termo/${tm.id}`)}
                  />
                ))}
                {fotos.map((s) => (
                  <MenuItem
                    key={s.id}
                    icone={<Images />}
                    titulo={s.titulo}
                    descricao={t('apd.photosSection')}
                    onClick={() => navigate(`/minha-foto/${s.id}`)}
                  />
                ))}
              </MenuList>
            </section>
          )}

          {hasActions && <div className="space-y-3">{renderActions()}</div>}
        </div>
      </div>

      {showReschedule && (
        <RescheduleSheet
          appointment={appointment}
          restricted={isRestricted}
          onClose={() => setShowReschedule(false)}
        />
      )}

      {/* Recibo: pré-visualização + Imprimir / Salvar PDF */}
      <Modal
        open={reciboOpen}
        onClose={() => setReciboOpen(false)}
        title={t('apd.receipt')}
        icon={<Receipt className="h-5 w-5" />}
        size="md"
        footer={
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              {t('apd.print')}
            </Button>
            <Button leftIcon={<Download className="h-4 w-4" />} onClick={() => window.print()}>
              {t('apd.savePdf')}
            </Button>
          </div>
        }
      >
        <div className="space-y-2 text-sm text-ink">
          <p>
            {t('apd.receiptA')}<strong>{appointment.clienteNome ?? t('common.cliente')}</strong>{t('apd.receiptB')}
            <strong>{currency(appointment.valorTotal ?? 0)}</strong>{t('apd.receiptC')}
            <strong>{appointment.servicoNome ?? t('common.atendimento')}</strong>{t('apd.receiptD')}
          </p>
          <div className="rounded-xl bg-bg p-3 text-xs text-ink-muted">
            {t('apd.receiptDateLabel')}{new Date(appointment.dataPagamento ?? appointment.dataHora).toLocaleDateString(lang)}
            {appointment.profissionalNome ? `${t('apd.receiptProfPrefix')}${appointment.profissionalNome}` : ''}
          </div>
          <p className="text-xs text-ink-muted">
            {t('apd.pdfHintA')}<strong>{t('apd.savePdf')}</strong>{t('apd.pdfHintB')}
          </p>
        </div>
      </Modal>

      {reciboOpen && (
        <ReciboPrint
          clienteNome={appointment.clienteNome ?? t('common.cliente')}
          servicoNome={appointment.servicoNome ?? t('common.atendimento')}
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

      {showCpf && userId && (
        <CpfModal
          userId={userId}
          onDone={() => {
            setShowCpf(false);
            doCheckout();
          }}
          onClose={() => setShowCpf(false)}
        />
      )}
    </div>
  );
}

/* =============== Sub-componentes =============== */

/** Linha do resumo: ícone redondo, rótulo, valor e apoio. Verde no que é (nome), tinta no dado. */
function Linha({
  icone,
  semFundo,
  label,
  valor,
  apoio,
  destaque,
  num,
}: {
  icone: React.ReactNode;
  semFundo?: boolean;
  label: string;
  valor: string;
  apoio?: React.ReactNode;
  destaque?: boolean;
  num?: boolean;
}) {
  return (
    <div className="flex items-center gap-4 px-5 py-4">
      <span
        className={
          semFundo
            ? 'shrink-0'
            : 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5'
        }
      >
        {icone}
      </span>
      <div className="min-w-0 flex-1">
        <p className="meta-label">{label}</p>
        <p className={`text-base font-semibold ${destaque ? 'text-primary' : 'text-ink'} ${num ? 'num' : ''}`}>{valor}</p>
        {apoio && <p className="text-sm text-ink-muted">{apoio}</p>}
      </div>
    </div>
  );
}

function Selo({ icone, className, children }: { icone: React.ReactNode; className: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold [&>svg]:h-4 [&>svg]:w-4 ${className}`}>
      {icone}
      <span>{children}</span>
    </span>
  );
}
