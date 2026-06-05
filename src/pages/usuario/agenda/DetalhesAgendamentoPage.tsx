import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileSignature,
  FileText,
  History,
  Hourglass,
  Images,
  ListOrdered,
  MapPin,
  Sparkles,
  Star,
  XCircle,
} from 'lucide-react';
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
import { currency } from '@/utils/format';
import { Modal } from '@/components/dialogs/Modal';
import { ReciboPrint } from '@/features/recibo/ReciboPrint';
import { Download, Printer, Receipt } from 'lucide-react';
import { RescheduleSheet } from './_RescheduleSheet';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const FORMA_LABEL: Record<string, string> = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  convenio: 'Convênio',
};

function fmtTime(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatFullDate(d: Date) {
  return `${d.getDate()} de ${MESES[d.getMonth()]}, ${d.getFullYear()}`;
}

function toBeginningOfSentenceCase(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

export default function DetalhesAgendamentoPage() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const stateAppt = (state as any)?.appointment as
    | (AppointmentModel & { evaluation?: EvaluationModel | null })
    | undefined;
  const [appointment, setAppointment] = useState(stateAppt);
  const { nomeComercial, endereco, cidade, uf, logoUrl } = useAppConfig();
  const [showReschedule, setShowReschedule] = useState(false);
  const [reciboOpen, setReciboOpen] = useState(false);
  const [fichas, setFichas] = useState<FichaAnamneseModel[]>([]);
  const [termos, setTermos] = useState<TermoAssinadoModel[]>([]);
  const [fotos, setFotos] = useState<FotoSessaoModel[]>([]);
  const [pkgCtx, setPkgCtx] = useState<PackagePayCtx | null>(null);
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
      <div className="p-6">
        <p className="text-sm text-ink-muted">Agendamento não encontrado.</p>
        <button
          onClick={() => navigate('/agenda')}
          className="mt-3 text-primary underline"
        >
          Voltar
        </button>
      </div>
    );
  }

  const status = (appointment.status ?? '').toLowerCase();
  const isCancelado = status === 'cancelado';
  const isFinalizado = status === 'concluido';

  const statusInfo = (() => {
    if (isCancelado) {
      return {
        color: '#B00020',
        bg: 'rgba(176,0,32,0.1)',
        label: 'CANCELADO',
        Icon: XCircle,
      };
    }
    if (isFinalizado) {
      return {
        color: '#1565C0',
        bg: 'rgba(21,101,192,0.1)',
        label: 'FINALIZADO',
        Icon: History,
      };
    }
    if (status === 'confirmado') {
      return {
        color: COLOR_PRIMARY,
        bg: `${COLOR_PRIMARY}1A`,
        label: 'CONFIRMADO',
        Icon: CheckCircle2,
      };
    }
    return {
      color: COLOR_ACCENT,
      bg: `${COLOR_ACCENT}1A`,
      label: 'PENDENTE',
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
    ? `${appointment.servicoNome ?? 'Serviço'} - Sessão ${appointment.sessaoNumero}`
    : appointment.servicoNome ?? 'Serviço';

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
  const formaPaga = appointment.formaPagamento ? FORMA_LABEL[appointment.formaPagamento] : null;

  const goCheckout = () => {
    navigate('/checkout', {
      state: {
        appointmentId: appointment.id,
        clinicaId: appointment.clinicaId,
        payCfg,
        bookingData: {
          serviceName: titulo,
          price: currency(valorAPagar),
          priceValue: valorAPagar,
        },
        successTo: '/agenda',
      },
    });
  };

  // Bloco de ações (reutilizado no card desktop e na barra fixa mobile).
  const renderActions = (variant: 'desktop' | 'mobile') => {
    if (isFinalizado) {
      if (hasEvaluation) {
        if (canEditEvaluation) {
          return (
            <button
              onClick={() =>
                navigate(`/avaliar-atendimento?id=${appointment.id}`, {
                  state: { appointment, initialEvaluation: appointment.evaluation },
                })
              }
              className="flex w-full items-center justify-center gap-2 rounded-[15px] py-4 text-base font-bold text-white transition active:scale-[.99] hover:opacity-90"
              style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
            >
              <Star className="h-4 w-4" fill="currentColor" style={{ color: COLOR_ACCENT }} />
              Atendimento avaliado (editar)
            </button>
          );
        }
        return (
          <p
            className="flex items-center justify-center gap-2 text-center text-sm font-bold"
            style={{ color: COLOR_PRIMARY }}
          >
            <Star className="h-4 w-4" fill="currentColor" style={{ color: COLOR_ACCENT }} />
            Atendimento avaliado
          </p>
        );
      }
      return (
        <button
          onClick={() =>
            navigate(`/avaliar-atendimento?id=${appointment.id}`, { state: { appointment } })
          }
          className="flex w-full items-center justify-center gap-2 rounded-[15px] py-4 text-base font-bold uppercase text-white transition active:scale-[.99] hover:opacity-90"
          style={{ backgroundColor: COLOR_ACCENT, letterSpacing: '0.5px' }}
        >
          <Star className="h-4 w-4" />
          Avaliar Atendimento
        </button>
      );
    }
    if (isCancelado) return null;
    return (
      <>
        <button
          onClick={() => setShowReschedule(true)}
          className="w-full rounded-[15px] py-4 text-base font-bold uppercase text-white transition active:scale-[.99]"
          style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
        >
          Reagendar Horário
        </button>
        <button
          onClick={handleCancel}
          className="block w-full text-center text-sm font-bold hover:underline"
          style={{ color: '#B00020' }}
        >
          Cancelar Agendamento
        </button>
      </>
    );
  };

  const hasActions = isFinalizado || (!isCancelado && !isFinalizado);

  return (
    <div
      className="-mx-4 -mt-6 flex min-h-[calc(100vh-7rem)] flex-col md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-5xl">
        {/* Header */}
        <header className="flex items-center gap-2 px-4 py-4 md:px-6 lg:px-8">
          <button
            onClick={() => navigate(-1)}
            className="-ml-1.5 rounded-full p-1.5 transition hover:bg-black/5"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-6 w-6" style={{ color: COLOR_PRIMARY }} />
          </button>
          <h1
            className="flex-1 truncate text-center font-display text-xl font-bold md:text-2xl lg:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            Detalhes do Agendamento
          </h1>
          <div className="w-9 shrink-0" />
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        {/* Main card */}
        <div className="px-4 py-4 md:px-6 lg:px-8">
          <div
            className="overflow-hidden rounded-[30px] bg-white"
            style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.05)' }}
          >
            <div className="lg:grid lg:grid-cols-2 lg:gap-0">
              {/* Image */}
              <div className="relative lg:h-full">
                {heroImage ? (
                  <img
                    src={heroImage}
                    alt={appointment.servicoNome ?? ''}
                    className="h-[250px] w-full object-cover md:h-[300px] lg:h-full lg:min-h-[560px]"
                  />
                ) : (
                  <div
                    className="flex h-[250px] w-full items-center justify-center md:h-[300px] lg:h-full lg:min-h-[560px]"
                    style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
                  >
                    <Sparkles className="h-20 w-20" style={{ color: COLOR_PRIMARY }} />
                  </div>
                )}
                {/* Status badge sobre a imagem */}
                <span
                  className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 shadow-sm backdrop-blur"
                  style={{ backgroundColor: '#FFFFFF' }}
                >
                  <statusInfo.Icon className="h-3.5 w-3.5" style={{ color: statusInfo.color }} />
                  <span
                    className="text-[11px] font-bold uppercase tracking-[0.5px]"
                    style={{ color: statusInfo.color }}
                  >
                    {statusInfo.label}
                  </span>
                </span>
              </div>

              {/* Content */}
              <div className="p-6 md:p-8">
                {/* Title */}
                <h2
                  className="font-display text-2xl font-bold leading-tight md:text-3xl"
                  style={{ color: COLOR_PRIMARY }}
                >
                  {titulo}
                </h2>

                {/* Detail cards */}
                <div className="mt-6 space-y-3">
                  <DetailCard
                    icon={<CalendarDays className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                    label="Data e Horário"
                    value={formatFullDate(dt)}
                    subtitle={`Das ${startTime} às ${endTime}`}
                  />
                  {appointment.sessaoNumero != null && (
                    <DetailCard
                      icon={<ListOrdered className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                      label="Sessão"
                      value={`Sessão ${appointment.sessaoNumero}`}
                      subtitle={
                        appointment.pacoteNome
                          ? `Plano: ${appointment.pacoteNome}`
                          : 'Parte de um pacote contratado'
                      }
                    />
                  )}
                  <DetailCardAvatar
                    image={
                      appointment.profissionalAvatar ??
                      'https://images.unsplash.com/photo-1559599101-f09722fb4948?auto=format&fit=crop&w=200&q=80'
                    }
                    label="Profissional"
                    value={appointment.profissionalNome ?? 'Profissional'}
                    subtitle={toBeginningOfSentenceCase(
                      appointment.profissionalCargo ?? 'Especialista'
                    )}
                  />
                  <DetailCard
                    icon={<MapPin className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                    label="Local"
                    value={nomeComercial}
                    subtitle={endereco ?? '-'}
                  />
                </div>

                {/* Divider + Total */}
                <div className="mt-8 border-t border-[#F0F0F0]" />
                <div className="mt-6 flex items-center justify-between">
                  <span className="text-[15px] font-bold uppercase" style={{ color: COLOR_ACCENT }}>
                    {appointment.sessaoNumero != null && appointment.sessaoNumero > 1
                      ? 'Duração'
                      : pkgCtx
                        ? 'Total do Pacote'
                        : 'Total do Serviço'}
                  </span>
                  <span className="font-display text-[22px] font-bold" style={{ color: COLOR_PRIMARY }}>
                    {appointment.sessaoNumero != null && appointment.sessaoNumero > 1
                      ? `${duracao} min`
                      : pkgCtx
                        ? currency(pkgCtx.amount)
                        : appointment.valorTotal != null
                          ? currency(appointment.valorTotal)
                          : 'Sob consulta'}
                  </span>
                </div>

                {/* Status do pagamento (serviços avulsos) */}
                {!isPacote && (
                  <div className="mt-4">
                    <div
                      className="flex items-center justify-between rounded-[15px] p-4"
                      style={{ backgroundColor: '#F9F9F9' }}
                    >
                      <span
                        className="text-[10px] font-bold uppercase tracking-[1px]"
                        style={{ color: COLOR_ACCENT }}
                      >
                        Pagamento
                      </span>
                      {isPaid ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-bold uppercase tracking-[0.5px]"
                          style={{ backgroundColor: `${COLOR_PRIMARY}14`, color: COLOR_PRIMARY }}
                        >
                          <BadgeCheck className="h-4 w-4" />
                          {formaPaga ? `Pago · ${formaPaga}` : 'Pago'}
                        </span>
                      ) : sinalPago ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-bold uppercase tracking-[0.5px]"
                          style={{ backgroundColor: `${COLOR_PRIMARY}14`, color: COLOR_PRIMARY }}
                        >
                          <BadgeCheck className="h-4 w-4" />
                          Sinal pago · {currency(appointment.valorPago ?? 0)}
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-bold uppercase tracking-[0.5px]"
                          style={{ backgroundColor: `${COLOR_ACCENT}1A`, color: COLOR_ACCENT }}
                        >
                          <Building2 className="h-4 w-4" />
                          Pagamento na clínica
                        </span>
                      )}
                    </div>

                    {sinalPago && valorAPagar > 0 && (
                      <p className="mt-2 text-center text-[13px]" style={{ color: 'rgba(0,0,0,0.55)' }}>
                        Restante de {currency(Math.max(valorAPagar - (appointment.valorPago ?? 0), 0))} a pagar na clínica.
                      </p>
                    )}

                    {canPayOnline && (
                      <button
                        onClick={goCheckout}
                        className="mt-3 flex w-full items-center justify-center gap-2 rounded-[15px] py-3.5 text-base font-bold text-white transition active:scale-[.99] hover:opacity-90"
                        style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
                      >
                        <CreditCard className="h-4 w-4" /> Pagar online agora
                      </button>
                    )}
                  </div>
                )}

                {/* Recibo (quando pago) */}
                {appointment.pago && appointment.valorTotal != null && (
                  <button
                    onClick={() => setReciboOpen(true)}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-bold transition-colors hover:bg-black/5"
                    style={{ borderColor: `${COLOR_ACCENT}66`, color: COLOR_PRIMARY }}
                  >
                    <Receipt className="h-4 w-4" /> Recibo do procedimento
                  </button>
                )}

                {/* Desktop actions inline */}
                {hasActions && (
                  <div className="mt-6 hidden space-y-3 lg:block">{renderActions('desktop')}</div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Ficha do atendimento */}
        {fichas.length > 0 && (
          <div className="px-4 pb-2 md:px-6 lg:px-8">
            <h3 className="mb-2 font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>
              Ficha do atendimento
            </h3>
            <div className="space-y-2">
              {fichas.map((f) => (
                <button
                  key={f.id}
                  onClick={() => navigate(`/minha-ficha/${f.id}`)}
                  className="flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left"
                  style={{ boxShadow: '0 5px 15px rgba(0,0,0,0.04)' }}
                >
                  <span className="rounded-full p-2" style={{ backgroundColor: `${COLOR_PRIMARY}1A`, color: COLOR_PRIMARY }}>
                    <FileText className="h-5 w-5" />
                  </span>
                  <span className="flex-1 font-semibold" style={{ color: COLOR_PRIMARY }}>
                    Ficha {f.modeloNome ?? f.tipo}
                  </span>
                  <ChevronRight className="h-5 w-5" style={{ color: COLOR_ACCENT }} />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Termo de consentimento */}
        {termos.length > 0 && (
          <div className="px-4 pb-2 md:px-6 lg:px-8">
            <h3 className="mb-2 font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>
              Termo de consentimento
            </h3>
            <div className="space-y-2">
              {termos.map((t) => (
                <button
                  key={t.id}
                  onClick={() => navigate(`/meu-termo/${t.id}`)}
                  className="flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left"
                  style={{ boxShadow: '0 5px 15px rgba(0,0,0,0.04)' }}
                >
                  <span className="rounded-full p-2" style={{ backgroundColor: `${COLOR_PRIMARY}1A`, color: COLOR_PRIMARY }}>
                    <FileSignature className="h-5 w-5" />
                  </span>
                  <span className="flex-1 font-semibold" style={{ color: COLOR_PRIMARY }}>
                    {t.titulo}
                  </span>
                  <ChevronRight className="h-5 w-5" style={{ color: COLOR_ACCENT }} />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Fotos antes/depois */}
        {fotos.length > 0 && (
          <div className="px-4 pb-2 md:px-6 lg:px-8">
            <h3 className="mb-2 font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>
              Fotos antes/depois
            </h3>
            <div className="space-y-2">
              {fotos.map((s) => (
                <button
                  key={s.id}
                  onClick={() => navigate(`/minha-foto/${s.id}`)}
                  className="flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left"
                  style={{ boxShadow: '0 5px 15px rgba(0,0,0,0.04)' }}
                >
                  <span className="rounded-full p-2" style={{ backgroundColor: `${COLOR_PRIMARY}1A`, color: COLOR_PRIMARY }}>
                    <Images className="h-5 w-5" />
                  </span>
                  <span className="flex-1 font-semibold" style={{ color: COLOR_PRIMARY }}>
                    {s.titulo}
                  </span>
                  <ChevronRight className="h-5 w-5" style={{ color: COLOR_ACCENT }} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Mobile / tablet sticky bottom actions */}
      {hasActions && (
        <div
          className="sticky bottom-0 z-20 space-y-3 px-4 py-4 md:px-6 lg:hidden"
          style={{ backgroundColor: COLOR_BG, boxShadow: '0 -10px 20px rgba(0,0,0,0.04)' }}
        >
          {renderActions('mobile')}
        </div>
      )}

      <div className="h-8 lg:h-12" />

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
        title="Recibo do procedimento"
        icon={<Receipt className="h-5 w-5" />}
        size="md"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-divider px-4 py-2.5 text-sm font-bold text-primary hover:bg-bg"
            >
              <Printer className="h-4 w-4" /> Imprimir
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold text-white shadow-card hover:opacity-90"
              style={{ backgroundColor: COLOR_PRIMARY }}
            >
              <Download className="h-4 w-4" /> Salvar PDF
            </button>
          </div>
        }
      >
        <div className="space-y-2 text-sm text-ink">
          <p>
            Recebemos de <strong>{appointment.clienteNome ?? 'cliente'}</strong> a quantia de{' '}
            <strong>{currency(appointment.valorTotal ?? 0)}</strong>, referente ao procedimento{' '}
            <strong>{appointment.servicoNome ?? 'atendimento'}</strong>.
          </p>
          <div className="rounded-lg bg-bg p-3 text-xs text-ink-muted">
            Data: {new Date(appointment.dataPagamento ?? appointment.dataHora).toLocaleDateString('pt-BR')}
            {appointment.profissionalNome ? ` · Profissional: ${appointment.profissionalNome}` : ''}
          </div>
          <p className="text-xs text-ink-muted">
            Para salvar em PDF, clique em <strong>Salvar PDF</strong> e escolha “Salvar como PDF” no destino da impressão.
          </p>
        </div>
      </Modal>

      {reciboOpen && (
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
    </div>
  );
}

/* =============== Sub-components =============== */

function DetailCard({
  icon,
  label,
  value,
  subtitle,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  subtitle?: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-[15px] p-4" style={{ backgroundColor: '#F9F9F9' }}>
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
        style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[1px]" style={{ color: COLOR_ACCENT }}>
          {label}
        </p>
        <p className="text-[16px] font-bold leading-snug" style={{ color: COLOR_PRIMARY }}>
          {value}
        </p>
        {subtitle && (
          <p className="mt-0.5 text-[13px] font-semibold" style={{ color: 'rgba(0,0,0,0.5)' }}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}

function DetailCardAvatar({
  image,
  label,
  value,
  subtitle,
}: {
  image: string;
  label: string;
  value: string;
  subtitle?: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-[15px] p-4" style={{ backgroundColor: '#F9F9F9' }}>
      <img src={image} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
      <div className="flex-1 min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[1px]" style={{ color: COLOR_ACCENT }}>
          {label}
        </p>
        <p className="text-[16px] font-bold leading-snug" style={{ color: COLOR_PRIMARY }}>
          {value}
        </p>
        {subtitle && (
          <p className="mt-0.5 text-[13px] font-semibold" style={{ color: 'rgba(0,0,0,0.5)' }}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}
