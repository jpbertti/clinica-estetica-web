import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  FileSignature,
  FileText,
  History,
  Hourglass,
  Images,
  ExternalLink,
  Sparkles,
  Star,
  XCircle, CalendarX } from 'lucide-react';
import { linkMaps, linkWhatsApp } from '@/utils/links';
import type {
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
import { configuracoesRepo } from '@/repositories/configuracoes';
import { captureError } from '@/lib/monitoring';
import { diaMes, moeda, dataLonga, horaMin } from '@/utils/format';
import { seloAgendamento } from '@/utils/seloPagamento';
import { CpfModal } from '@/components/dialogs/CpfModal';
import { Modal } from '@/components/dialogs/Modal';
import { ReciboPrint } from '@/features/recibo/ReciboPrint';
import { Download, Printer, Receipt } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { RescheduleModal } from '@/components/agenda/RescheduleModal';
import { useT, useI18n } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { COLOR_ACCENT, COLOR_ERROR, COLOR_INFO, COLOR_PRIMARY } from '@/theme/tokens';
import { Avatar } from '@/components/common/Avatar';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import type { EstadoAgendamento } from '@/types/navegacao';
import { useEvento } from '@/hooks/useEvento';
import { faltasRepo } from '@/repositories/faltas';
import { caminhoCancelamento } from '@/features/faltas/cliente';

const Calendario = iconeSistema('calendario');
const Localizacao = iconeSistema('localizacao');
const Telefone = iconeSistema('telefone');
const Cartao = iconeSistema('cartao');

function toBeginningOfSentenceCase(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

export default function DetalhesAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { state } = useLocation();
  const stateAppt = (state as EstadoAgendamento | null)?.appointment;
  const [appointment, setAppointment] = useState(stateAppt);
  const { nomeComercial, endereco, cidade, uf, logoUrl, telefoneFixo, whatsapp } = useAppConfig();
  // Contato da clínica DO agendamento (pode diferir da clínica ativa). Sempre
  // exibimos nome, endereço e telefone nos detalhes.
  const [clinicInfo, setClinicInfo] = useState<{ nome: string | null; endereco: string | null; telefone: string | null; whatsapp: string | null; cidade: string | null; uf: string | null; logoUrl: string | null } | null>(null);
  const [showReschedule, setShowReschedule] = useState(false);
  const [reciboOpen, setReciboOpen] = useState(false);
  const [fichas, setFichas] = useState<FichaAnamneseModel[]>([]);
  const [termos, setTermos] = useState<TermoAssinadoModel[]>([]);
  const [fotos, setFotos] = useState<FotoSessaoModel[]>([]);
  const [pkgCtx, setPkgCtx] = useState<PackagePayCtx | null>(null);
  const [showCpf, setShowCpf] = useState(false);
  const [conferindoCancelamento, setConferindoCancelamento] = useState(false);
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
    configuracoesRepo
      .infoPublica(cid)
      .then((data) => {
        if (cancel || !data) return;
        setClinicInfo({
          nome: data.nome_comercial ?? null,
          endereco: data.endereco ?? null,
          telefone: data.telefone_fixo || data.whatsapp || null,
          whatsapp: data.whatsapp || data.telefone_fixo || null,
          cidade: data.cidade ?? null,
          uf: data.uf ?? null,
          logoUrl: data.logo_url ?? null,
        });
      })
      // Informativo: sem os dados da clínica a tela segue, mas a falha fica registrada.
      .catch((e) => captureError(e, { onde: 'detalhesAgendamento.infoClinica' }));
    return () => { cancel = true; };
  }, [appointment?.clinicaId]);

  // Sessão de pacote: carrega o valor do pacote para exibir como total a pagar
  // (a primeira sessão "paga" o pacote inteiro; o valor por sessão é R$ 0).
  const carregarPacote = useEvento(() => {
    if (!appointment?.pacoteContratadoId) {
      setPkgCtx(null);
      return;
    }
    let cancel = false;
    loadPackagePayCtx(appointment)
      .then((ctx) => { if (!cancel) setPkgCtx(ctx); })
      .catch(() => { /* sem acesso / sem contrato */ });
    return () => { cancel = true; };
  });
  useEffect(() => carregarPacote(), [appointment?.id, appointment?.pacoteContratadoId, carregarPacote]);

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
        title={t('cancelarAgendamento.notFound')}
        description={t('naoEncontrado.apptDesc')}
        action={<Button onClick={() => navigate('/agenda')}>{t('naoEncontrado.toAgenda')}</Button>}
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
        label: t('agendamentoDetalhe.statusFinished'),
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
  const startTime = horaMin(dt);
  const endTime = horaMin(endDt);

  const isRestricted = (dt.getTime() - Date.now()) / (1000 * 60 * 60) < 24;

  // O banco diz o caminho (política de faltas, 13.2): no prazo, o cancelamento
  // de sempre; fora dele, com a taxa da reserva; sem taxa, falar com a clínica.
  // Sem resposta, vale a regra antiga das 24 h.
  const handleCancel = async () => {
    setConferindoCancelamento(true);
    const previa = await faltasRepo.previaCancelamento(appointment.id).catch((e) => {
      captureError(e, { onde: 'agendamento.previaCancelamento' });
      return undefined;
    });
    setConferindoCancelamento(false);
    const caminho = previa === undefined ? (isRestricted ? 'falar_com_clinica' : 'normal') : caminhoCancelamento(previa);
    if (caminho === 'falar_com_clinica') setShowReschedule(true);
    else navigate('/cancelar-agendamento', { state: { appointment } });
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
    ? `${appointment.servicoNome ?? t('comum.servico')} - ${t('agendamentoDetalhe.session')} ${appointment.sessaoNumero}`
    : appointment.servicoNome ?? t('comum.servico');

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
  const formaPaga = appointment.formaPagamento ? t(`formaPagamento.${appointment.formaPagamento}`) : null;
  // Selo lido do registro do servidor (valor pago online), não do "pago" da tela.
  const selo = seloAgendamento(appointment);

  const doCheckout = () => {
    navigate('/checkout', {
      state: {
        appointmentId: appointment.id,
        clinicaId: appointment.clinicaId,
        payCfg,
        bookingData: {
          serviceId: appointment.servicoId,
          serviceName: titulo,
          price: moeda(valorAPagar),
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
              {t('agendamentoDetalhe.ratedEdit')}
            </Button>
          );
        }
        return (
          <p className="flex items-center justify-center gap-2 text-center text-sm font-semibold text-primary">
            <Star className="h-4 w-4 text-accent-bright" fill="currentColor" />
            {t('agendamentoDetalhe.rated')}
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
          {t('agendamentoDetalhe.rate')}
        </Button>
      );
    }
    if (isCancelado) return null;
    return (
      <>
        <Button size="lg" className="w-full" onClick={() => setShowReschedule(true)}>
          {t('agendamentoDetalhe.reschedule')}
        </Button>
        <button
          type="button"
          onClick={handleCancel}
          disabled={conferindoCancelamento}
          aria-busy={conferindoCancelamento}
          className="h-11 w-full rounded-xl text-sm font-semibold text-status-error transition-colors hover:bg-status-error-light disabled:opacity-60"
        >
          {t('cancelarAgendamento.title')}
        </button>
      </>
    );
  };

  const hasActions = !isCancelado;
  const temRegistros = fichas.length + termos.length + fotos.length > 0;
  const endereco_ = clinicInfo?.endereco || endereco || null;
  const telefone_ = clinicInfo?.telefone || telefoneFixo || whatsapp || null;
  const nomeClinica_ = clinicInfo?.nome || appointment.clinicaNome || nomeComercial;
  // WhatsApp: o número de WhatsApp da clínica; sem ele, o telefone.
  const whatsapp_ = clinicInfo?.whatsapp || whatsapp || telefone_;

  const totalLabel =
    appointment.sessaoNumero != null && appointment.sessaoNumero > 1
      ? t('agendamentoDetalhe.duration')
      : pkgCtx
        ? t('agendamentoDetalhe.totalPackage')
        : t('confirmacao.totalService');
  const totalValor =
    appointment.sessaoNumero != null && appointment.sessaoNumero > 1
      ? `${duracao} min`
      : pkgCtx
        ? moeda(pkgCtx.amount)
        : appointment.valorTotal != null
          ? moeda(appointment.valorTotal)
          : t('agendamentoDetalhe.onRequest');

  // Sem altura mínima nem pb a mais: o espaço do fim já vem do AppShell (acima da barra de baixo).
  return (
    <div className="-mx-4 -mt-6 bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl pt-6">
        <PageHeader back title={t('agendamentoDetalhe.header')} className="mb-0" />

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

            <p className="eyebrow mt-6">{t('agendamentoDetalhe.eyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{titulo}</h2>
            {appointment.sessaoNumero != null && (
              <p className="mt-1 text-sm text-ink-muted">
                {appointment.pacoteNome ? `${t('agendamentoDetalhe.planPrefix')}${appointment.pacoteNome}` : t('agendamentoDetalhe.partOfPackage')}
              </p>
            )}

            <div className="mt-4 overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <div className="divide-y divide-divider">
                <Linha
                  icone={<Calendario />}
                  label={t('agendamentoDetalhe.dateTime')}
                  valor={dataLonga(dt, lang)}
                  apoio={
                    <>
                      {t('agendamentoDetalhe.from')} <span className="num">{startTime}</span> {t('agendamentoDetalhe.to')}{' '}
                      <span className="num">{endTime}</span>
                    </>
                  }
                />
                <Linha
                  icone={<Avatar src={appointment.profissionalAvatar} name={appointment.profissionalNome ?? ''} size={40} />}
                  semFundo
                  label={t('comum.profissional')}
                  valor={appointment.profissionalNome ?? t('comum.profissional')}
                  destaque
                  apoio={toBeginningOfSentenceCase(appointment.profissionalCargo ?? t('reserva.specialist'))}
                />
                <Linha
                  icone={<Localizacao />}
                  label={t('agendamentoDetalhe.location')}
                  valor={nomeClinica_}
                  destaque
                  apoio={endereco_ ?? undefined}
                  href={linkMaps(nomeClinica_, endereco_)}
                  acao={t('agendamentoDetalhe.openMaps')}
                />
                <Linha
                  icone={<Telefone />}
                  label={t('agendamentoDetalhe.clinicPhone')}
                  valor={telefone_ ?? t('comum.naoInformado')}
                  num={!!telefone_}
                  href={linkWhatsApp(telefone_ ? whatsapp_ : null)}
                  acao={t('agendamentoDetalhe.openWhatsapp')}
                />
              </div>

              <div className="space-y-3 border-t border-divider px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="eyebrow-sm">{totalLabel}</span>
                  <span className="num text-xl font-bold text-primary">{totalValor}</span>
                </div>
                {!isPacote && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="eyebrow-sm">{t('agendamentoDetalhe.payment')}</span>
                    {isCancelado && appointment.reembolsadoEm ? (
                      <Selo icone={<BadgeCheck />} className="bg-primary/10 text-primary">
                        {t('agendamentoDetalhe.devolvidoEm', { data: diaMes(appointment.reembolsadoEm) })}
                      </Selo>
                    ) : isCancelado && appointment.reembolsoPendente ? (
                      <Selo icone={<Hourglass />} className="bg-accent/10 text-accent">
                        {t('agendamentoDetalhe.devolucaoPendente')}
                      </Selo>
                    ) : selo?.tipo === 'online' ? (
                      <Selo icone={<BadgeCheck />} className="bg-primary/10 text-primary">
                        {formaPaga ? `${t('agendamentoDetalhe.paidOnline')} · ${formaPaga}` : t('agendamentoDetalhe.paidOnline')}
                      </Selo>
                    ) : selo?.tipo === 'parcial' ? (
                      <Selo icone={<BadgeCheck />} className="bg-primary/10 text-primary">
                        {t('agendamentoDetalhe.paidPartial', { pct: selo.pct })}
                      </Selo>
                    ) : isPaid ? (
                      <Selo icone={<BadgeCheck />} className="bg-primary/10 text-primary">
                        {formaPaga ? `${t('agendamentoDetalhe.paid')} · ${formaPaga}` : t('agendamentoDetalhe.paid')}
                      </Selo>
                    ) : sinalPago ? (
                      <Selo icone={<BadgeCheck />} className="bg-primary/10 text-primary">
                        {t('agendamentoDetalhe.depositPaid')} · <span className="num">{moeda(appointment.valorPago ?? 0)}</span>
                      </Selo>
                    ) : isCancelado ? (
                      <span className="text-sm text-ink-muted">{t('agendamentoDetalhe.semPagamento')}</span>
                    ) : (
                      <Selo icone={<Building2 />} className="bg-accent/10 text-accent">
                        {t('agendamentoDetalhe.payAtClinic')}
                      </Selo>
                    )}
                  </div>
                )}
              </div>
            </div>

            {!isPacote && isCancelado && appointment.reembolsoPendente && !appointment.reembolsadoEm && (
              <p className="mt-3 text-center text-sm text-ink-muted">{t('agendamentoDetalhe.devolucaoPendenteApoio')}</p>
            )}

            {!isPacote && sinalPago && !isCancelado && valorAPagar > 0 && (
              <p className="mt-3 text-center text-sm text-ink-muted">
                {t('agendamentoDetalhe.remainingA')}
                <span className="num">{moeda(Math.max(valorAPagar - (appointment.valorPago ?? 0), 0))}</span>
                {t('agendamentoDetalhe.remainingB')}
              </p>
            )}

            {(canPayOnline || (appointment.pago && appointment.valorTotal != null)) && (
              <div className="mt-4 space-y-3">
                {canPayOnline && (
                  <Button size="lg" className="w-full" leftIcon={<Cartao />} onClick={goCheckout}>
                    {t('opcoesPagamento.payOnlineTitle')}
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
                    {t('agendamentoDetalhe.receipt')}
                  </Button>
                )}
              </div>
            )}
          </section>

          {/* Ficha, termo e fotos do atendimento */}
          {temRegistros && (
            <section>
              <p className="eyebrow">{t('agendamentoDetalhe.docsEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('agendamentoDetalhe.docsTitle')}</h2>
              <MenuList className="mt-4">
                {fichas.map((f) => (
                  <MenuItem
                    key={f.id}
                    icone={<FileText />}
                    titulo={`${t('agendamentoDetalhe.formPrefix')}${f.modeloNome ?? f.tipo}`}
                    descricao={t('agendamentoDetalhe.formSection')}
                    onClick={() => navigate(`/minha-ficha/${f.id}`)}
                  />
                ))}
                {termos.map((tm) => (
                  <MenuItem
                    key={tm.id}
                    icone={<FileSignature />}
                    titulo={tm.titulo}
                    descricao={t('agendamentoDetalhe.termSection')}
                    onClick={() => navigate(`/meu-termo/${tm.id}`)}
                  />
                ))}
                {fotos.map((s) => (
                  <MenuItem
                    key={s.id}
                    icone={<Images />}
                    titulo={s.titulo}
                    descricao={t('agendamentoDetalhe.photosSection')}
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
        <RescheduleModal
          appointment={appointment}
          restricted={isRestricted}
          onClose={() => setShowReschedule(false)}
        />
      )}

      {/* Recibo: pré-visualização + Imprimir / Salvar PDF */}
      <Modal
        open={reciboOpen}
        onClose={() => setReciboOpen(false)}
        title={t('agendamentoDetalhe.receipt')}
        icon={<Receipt className="h-5 w-5" />}
        size="md"
        footer={
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              {t('agendamentoDetalhe.print')}
            </Button>
            <Button leftIcon={<Download className="h-4 w-4" />} onClick={() => window.print()}>
              {t('agendamentoDetalhe.savePdf')}
            </Button>
          </div>
        }
      >
        <div className="space-y-2 text-sm text-ink">
          <p>
            {t('agendamentoDetalhe.receiptA')}<strong>{appointment.clienteNome ?? t('comum.cliente')}</strong>{t('agendamentoDetalhe.receiptB')}
            <strong>{moeda(appointment.valorTotal ?? 0)}</strong>{t('agendamentoDetalhe.receiptC')}
            <strong>{appointment.servicoNome ?? t('comum.atendimento')}</strong>{t('agendamentoDetalhe.receiptD')}
          </p>
          <div className="rounded-xl bg-bg p-3 text-xs text-ink-muted">
            {t('agendamentoDetalhe.receiptDateLabel')}{new Date(appointment.dataPagamento ?? appointment.dataHora).toLocaleDateString(lang)}
            {appointment.profissionalNome ? `${t('agendamentoDetalhe.receiptProfPrefix')}${appointment.profissionalNome}` : ''}
          </div>
          <p className="text-xs text-ink-muted">
            {t('agendamentoDetalhe.pdfHintA')}<strong>{t('agendamentoDetalhe.savePdf')}</strong>{t('agendamentoDetalhe.pdfHintB')}
          </p>
        </div>
      </Modal>

      {reciboOpen && (
        <ReciboPrint
          clienteNome={appointment.clienteNome ?? t('comum.cliente')}
          servicoNome={appointment.servicoNome ?? t('comum.atendimento')}
          valor={appointment.valorTotal ?? 0}
          formaPagamento={appointment.formaPagamento}
          data={appointment.dataPagamento ?? appointment.dataHora}
          profissionalNome={appointment.profissionalNome}
          // O recibo é da clínica do atendimento, que pode não ser a que está aberta no app.
          clinicaNome={nomeClinica_}
          logoUrl={clinicInfo ? clinicInfo.logoUrl : logoUrl}
          endereco={clinicInfo ? clinicInfo.endereco : endereco}
          cidade={clinicInfo ? clinicInfo.cidade : cidade}
          uf={clinicInfo ? clinicInfo.uf : uf}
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
  href,
  acao,
}: {
  icone: React.ReactNode;
  semFundo?: boolean;
  label: string;
  valor: string;
  apoio?: React.ReactNode;
  destaque?: boolean;
  num?: boolean;
  /** Com link, a linha inteira abre fora do app (Maps, WhatsApp). */
  href?: string | null;
  /** O que o link faz, para o leitor de tela ("Abrir no Google Maps"). */
  acao?: string;
}) {
  const conteudo = (
    <>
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
        <p className="eyebrow-sm">{label}</p>
        <p className={`text-base font-semibold ${destaque ? 'text-primary' : 'text-ink'} ${num ? 'num' : ''}`}>{valor}</p>
        {apoio && <p className="text-sm text-ink-muted">{apoio}</p>}
      </div>
      {href && <ExternalLink className="h-4 w-4 shrink-0 text-accent-bright" aria-hidden />}
    </>
  );
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={acao ? `${label}: ${valor}. ${acao}` : undefined}
        className="press flex items-center gap-4 px-5 py-4 transition-colors hover:bg-bg"
      >
        {conteudo}
      </a>
    );
  }
  return <div className="flex items-center gap-4 px-5 py-4">{conteudo}</div>;
}

function Selo({ icone, className, children }: { icone: React.ReactNode; className: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold [&>svg]:h-4 [&>svg]:w-4 ${className}`}>
      {icone}
      <span>{children}</span>
    </span>
  );
}
