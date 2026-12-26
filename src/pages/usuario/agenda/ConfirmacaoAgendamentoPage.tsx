import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, CreditCard, User } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import { appointmentsRepo } from '@/repositories/appointments';
import { professionalsRepo } from '@/repositories/professionals';
import { packagesRepo } from '@/repositories/packages';
import type { PacoteContratadoModel } from '@/types/models';
import { pagamentosRepo } from '@/repositories/pagamentos';
import { notificationsRepo } from '@/repositories/notifications';
import { waitlistRepo } from '@/repositories/waitlist';
import { pacotePrecoVigente } from '@/features/atendimentos/packagePayment';
import type { PagamentoConfigPublico } from '@/types/models';
import { capitalizar, dataLonga, dataBR, horaMin, moeda } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Avatar } from '@/components/common/Avatar';
import { FlowSteps } from '@/components/common/FlowSteps';
import { usePassosReserva } from '@/hooks/usePassosReserva';
import { humanizeError } from '@/lib/errors';
import type { DadosAgendamento } from '@/types/navegacao';
import { captureError } from '@/lib/monitoring';
import { cuponsClinicaRepo } from '@/repositories/cuponsClinica';
import { esquecerCupomDoLink, lerCupomDoLink, type ResultadoCupom } from '@/features/cuponsClinica/cupons';
import { CupomNaConfirmacao } from '@/features/cuponsClinica/CupomNaConfirmacao';
import { useAppConfig } from '@/stores/appConfig';
import { faltasRepo } from '@/repositories/faltas';
import { SITUACAO_VAZIA } from '@/features/faltas/faltas';
import { taxaDaReserva } from '@/features/faltas/cliente';
import { useFaltasNaReserva } from '@/features/faltas/useFaltasNaReserva';
import { AvisoSinalExigido, PoliticaFaltasLinhas, ReservaBloqueadaModal } from '@/features/faltas/AvisosReserva';

const Brilho = iconeSistema('brilho');
const Calendario = iconeSistema('calendario');
const Relogio = iconeSistema('relogio');

export default function ConfirmacaoAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const data = (useLocation().state as { bookingData?: DadosAgendamento } | null)?.bookingData;
  const { userId } = useAuth();
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payCfg, setPayCfg] = useState<PagamentoConfigPublico | null>(null);
  // Cupom da clínica conferido aqui (prévia); é gravado ao confirmar.
  const [cupom, setCupom] = useState<ResultadoCupom | null>(null);
  const [codigoDoLink] = useState(() => lerCupomDoLink(slug));
  // Política de faltas (13.2): bloqueio, sinal exigido e a taxa, para a própria cliente.
  const faltas = useFaltasNaReserva(clinicaId, !!data && !data.clientId);
  const prazoHoras = useAppConfig((s) => s.prazoCancelamentoHoras);
  const whatsappClinica = useAppConfig((s) => s.whatsapp || s.telefoneFixo);
  const [avisoBloqueio, setAvisoBloqueio] = useState(false);

  // Config pública de pagamento da clínica (define se oferece online). O
  // confirmar espera por ela: sem saber se a clínica cobra online, não dá para
  // saber se falta escolher o pagamento.
  const payCfgPromessa = useMemo(
    () => (clinicaId ? pagamentosRepo.getConfigPublica(clinicaId).catch(() => null) : Promise.resolve(null)),
    [clinicaId],
  );
  useEffect(() => {
    let vivo = true;
    payCfgPromessa.then((c) => vivo && setPayCfg(c));
    return () => {
      vivo = false;
    };
  }, [payCfgPromessa]);

  // Pagamento online faz sentido para a cliente agendando para si (sem clientId
  // de admin), serviço avulso (não pacote) e com preço > 0. Pacote é pago no
  // contrato; "A consultar"/0 não tem o que cobrar.
  const cobraOnline = (cfg: PagamentoConfigPublico | null) =>
    !!data && !data.clientId && !data.pacote && (data.priceValue ?? 0) > 0 && !!cfg?.ativo;
  const podePagarOnline = cobraOnline(payCfg);
  const forma = data?.formaPagamento;
  // A clínica cobra online e a cliente ainda não escolheu como pagar (chegou
  // aqui sem passar pelo passo 2): volta para a escolha antes de agendar.
  const voltarParaPagamento = useCallback(
    () => navigate(`${prefix}/opcoes-pagamento`, { replace: true, state: { bookingData: data } }),
    [navigate, prefix, data],
  );
  useEffect(() => {
    if (podePagarOnline && !forma) voltarParaPagamento();
  }, [podePagarOnline, forma, voltarParaPagamento]);

  const passos = usePassosReserva({
    clinicaId,
    valor: data?.priceValue ?? 0,
    pacote: !!data?.pacote,
    paraOutroCliente: !!data?.clientId,
  });

  // Pacote: o contrato diz se ele foi (ou vai ser) pago online. Só a própria cliente.
  const contratoId: string | undefined = data?.contratoId ?? undefined;
  const buscaContrato = !!contratoId && !data?.clientId;
  // undefined = ainda carregando; null = sem contrato (ou falhou ao ler).
  const [contratoLido, setContratoLido] = useState<PacoteContratadoModel | null | undefined>(buscaContrato ? undefined : null);
  useEffect(() => {
    if (!buscaContrato || !contratoId) return;
    let vivo = true;
    packagesRepo
      .getContractById(contratoId)
      .catch(() => null)
      .then((c) => vivo && setContratoLido(c));
    return () => {
      vivo = false;
    };
  }, [buscaContrato, contratoId]);
  const [aceitePacoteNaClinica, setAceitePacoteNaClinica] = useState(false);

  if (!data) {
    return (
      <div className="p-6">
        <p>{t('confirmacao.noData')}</p>
        <button type="button" onClick={() => navigate(prefix || '/')} className="mt-3 text-primary underline">
          {t('comum.voltar')}
        </button>
      </div>
    );
  }

  const date = new Date(data.date);
  const [h, m] = String(data.time).split(':').map((x: string) => parseInt(x, 10));
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m);
  const duration = data.duracaoMinutos ?? 60;
  const end = new Date(start.getTime() + duration * 60000);

  const serviceName = data.serviceName ?? t('comum.procedimento');
  const servicePrice = data.price ?? t('comum.aConsultar');
  const priceValue = data.priceValue ?? 0;
  const serviceImage = data.serviceImage;
  const professionalName = data.professional ?? t('comum.profissional');
  const professionalImage = data.professionalImage;
  const pacoteNome = data.pacoteNome;
  const procedimentoNome = data.procedimentoNome;
  const sessaoNumero = data.sessaoNumero;
  // Primeira sessão de um pacote que não foi pago online: o total mostra o valor do
  // pacote (não "Incluso no pacote") e a cliente confirma que paga direto na clínica.
  // Pago ou escolhido online, segue "Incluso no pacote".
  const contrato = contratoLido ?? null;
  const pacoteOnline = contrato?.pagamentoEscolha === 'online' || !!contrato?.pagoOnline;
  const esperandoContrato = buscaContrato && contratoLido === undefined;
  const pacoteNaClinica =
    !data.clientId &&
    (!!data.pacote || !!contratoId) &&
    (sessaoNumero ?? 1) === 1 &&
    !esperandoContrato &&
    !pacoteOnline &&
    !contrato?.pago;
  const valorPacote = contrato?.valorPago != null
    ? Number(contrato.valorPago)
    : data.pacote
      ? pacotePrecoVigente(data.pacote)
      : null;
  const mostraValorDoPacote = pacoteNaClinica && valorPacote != null;
  // O campo do cupom: a própria cliente, serviço avulso com preço.
  const aceitaCupom = !data.clientId && !data.pacote && !data.contratoId && !!data.serviceId && priceValue > 0;
  // A taxa vale só na reserva avulsa da própria cliente, com valor (igual ao banco).
  const politicaVale = !data.clientId && !data.pacote && !data.contratoId && priceValue > 0;
  const taxa = politicaVale ? taxaDaReserva(faltas.politica, cupom ? cupom.total : priceValue) : null;

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const cfg = await payCfgPromessa;
      const online = cobraOnline(cfg);
      if (online && !forma) {
        voltarParaPagamento();
        return;
      }
      const clientId = data.clientId ?? userId;
      if (!clientId) throw new Error(t('confirmacao.errNoUser'));

      if (!data.serviceId || !data.professionalId || !data.date || !data.time) {
        throw new Error(t('confirmacao.errIncomplete'));
      }

      if (!clinicaId) {
        throw new Error(t('confirmacao.errNoClinic'));
      }

      if (start < new Date()) {
        throw new Error(t('confirmacao.errPast'));
      }

      // 0. Limite de reservas da própria cliente (o banco também recusa).
      //    Perguntar antes evita criar o contrato de pacote à toa.
      if (!data.clientId) {
        const limite = await appointmentsRepo.limiteReserva(clinicaId);
        if (limite) throw new Error(limite);
        // Política de faltas, lida de novo na hora (o banco também recusa e marca o sinal).
        const sit = await faltasRepo.minhaSituacao(clinicaId).catch((e) => {
          captureError(e, { onde: 'confirmacao.situacaoFaltas' });
          return SITUACAO_VAZIA;
        });
        if (sit.bloqueada) {
          setAvisoBloqueio(true);
          return;
        }
        // Com o sinal exigido, "pagar na clínica" não vale: volta para a escolha.
        if (sit.exigeSinal && online && forma !== 'online') {
          voltarParaPagamento();
          return;
        }
      }

      const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).toISOString();
      const endOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59).toISOString();
      const slotEnd = end;

      // 1. Verifica overlap com agendamentos do cliente
      // Sem a resposta (rede, permissão) não dá para saber se há conflito: para.
      const clientBookings = await appointmentsRepo.doClienteNoPeriodo(clientId, startOfDay, endOfDay);

      for (const b of clientBookings ?? []) {
        const bStart = new Date(b.data_hora);
        const sData = b.servicos;
        const bDur = (Array.isArray(sData) ? sData[0]?.duracao_minutos : sData?.duracao_minutos) ?? 60;
        const sName = (Array.isArray(sData) ? sData[0]?.nome : sData?.nome) ?? t('comum.procedimento');
        const pData = b.perfis;
        const pName = (Array.isArray(pData) ? pData[0]?.nome_completo : pData?.nome_completo) ?? t('comum.profissional');
        const bEnd = new Date(bStart.getTime() + bDur * 60000);
        if (start < bEnd && slotEnd > bStart) {
          throw new Error(
            `${t('confirmacao.errConflictA')}${horaMin(bStart)}${t('confirmacao.errConflictB')}${horaMin(bEnd)}${t('confirmacao.errConflictC')}${sName}${t('confirmacao.errConflictWith')}${pName}${t('confirmacao.errConflictD')}`
          );
        }
      }

      // 2. Verifica overlap com agendamentos do profissional
      const profBookings = await appointmentsRepo.doProfissionalNoPeriodo(data.professionalId, startOfDay, endOfDay);

      for (const b of profBookings ?? []) {
        const bStart = new Date(b.data_hora);
        const sData = b.servicos;
        const bDur = (Array.isArray(sData) ? sData[0]?.duracao_minutos : sData?.duracao_minutos) ?? 60;
        const bEnd = new Date(bStart.getTime() + bDur * 60000);
        if (start < bEnd && slotEnd > bStart) {
          throw new Error(t('confirmacao.errProfConflict'));
        }
      }

      // 2b. Bloqueia almoço e bloqueios de agenda do profissional no dia.
      const profDay = await professionalsRepo.getProfessionalBlocksAndLunch(
        clinicaId,
        data.professionalId,
        date
      );
      const lunch = profDay.lunch;
      if (lunch?.hora_inicio && lunch?.hora_fim) {
        const lStart = professionalsRepo.parseTimeToDate(lunch.hora_inicio, date);
        const lEnd = professionalsRepo.parseTimeToDate(lunch.hora_fim, date);
        if (start < lEnd && slotEnd > lStart) {
          throw new Error(t('confirmacao.errLunch'));
        }
      }
      for (const b of profDay.blocks) {
        if (b.dia_todo) {
          throw new Error(t('confirmacao.errBlocked'));
        }
        if (b.hora_inicio && b.hora_fim) {
          const bStart = professionalsRepo.parseTimeToDate(b.hora_inicio, date);
          const bEnd = professionalsRepo.parseTimeToDate(b.hora_fim, date);
          if (start < bEnd && slotEnd > bStart) {
            throw new Error(t('confirmacao.errBlocked'));
          }
        }
      }

      // 3. Lógica de pacote (se aplicável)
      let pacoteContratadoId: string | undefined = data.contratoId ?? undefined;
      if (!pacoteContratadoId && data.pacote) {
        const pacote = data.pacote;
        try {
          pacoteContratadoId = await packagesRepo.contratoAtivoOuNovo({
            clinicaId,
            clienteId: clientId,
            templateId: pacote.id,
            profissionalId: data.professionalId,
            valorPago: pacotePrecoVigente(pacote),
            sessoesTotais: pacote.quantidadeSessoes,
          });
        } catch (e) {
          // Sem contrato, a sessão ficaria como avulsa e sem cobrança (item 2.2).
          // Mostra o motivo que o banco deu; sem um texto para pessoas, o aviso geral.
          throw new Error(humanizeError(e, t('confirmacao.errPackage')), { cause: e });
        }
      }

      // 4. Insere o agendamento (status pendente)
      const created = await appointmentsRepo.create({
        clinicaId,
        clienteId: clientId,
        profissionalId: data.professionalId,
        servicoId: data.serviceId,
        dataHora: start.toISOString(),
        pacoteContratadoId,
        sessaoNumero,
        valorTotal: priceValue || 0,
        status: 'pendente',
      });

      // 5. Admins e profissional são avisados pelo banco (trigger
      //    trg_notificar_evento_cliente). Aqui só o aviso do próprio cliente.
      try {
        const datStr = dataBR(start);
        // Notifica o próprio cliente (feed de notificações do usuário).
        await notificationsRepo.create({
          userId: clientId,
          clinicaId,
          titulo: 'Agendamento realizado',
          mensagem: `Seu agendamento de ${serviceName} foi marcado para o dia ${datStr} às ${horaMin(start)}.`,
          tipo: 'agendamento',
          metadata: {
            agendamentoId: created.id,
            i18n: {
              titleKey: 'notificacoes.booking.title',
              msgKey: 'notificacoes.booking.msg',
              params: { servico: serviceName },
              dt: start.toISOString(),
            },
          },
        });
      } catch (e) {
        captureError(e, { onde: 'agendamento.avisoCliente' });
      }

      // Veio da lista de espera: só agora, com o horário marcado, sai da fila (T-24).
      if (data.esperaId) {
        try {
          await waitlistRepo.updateStatus(data.esperaId, 'encaixado');
          toast.success(t('confirmacao.saiuDaEspera'));
        } catch (e) {
          captureError(e, { onde: 'agendamento.listaEspera' });
          toast.error(t('confirmacao.ficouNaEspera'));
        }
      }

      // 6. O cupom conferido aqui entra no agendamento (vale para pagar online
      // ou na clínica). Se não entrar mais (ex.: esgotou agora), o agendamento
      // fica com o valor cheio e a cliente é avisada.
      if (cupom && aceitaCupom) {
        try {
          const r = await cuponsClinicaRepo.aplicar(created.id, cupom.codigo);
          toast.success(t('cupomClinica.aplicado', { codigo: r.codigo }));
        } catch (e) {
          toast.error(humanizeError(e, t('cupomClinica.erroAplicar')));
        }
      }
      esquecerCupomDoLink(slug);

      // 7. Escolheu pagar online no passo 2: vai direto ao Pix/cartão.
      if (online && forma === 'online') {
        navigate(`${prefix}/checkout`, {
          replace: true,
          state: { bookingData: data, appointmentId: created.id, clinicaId, payCfg: cfg, cupomNaConfirmacao: true },
        });
      } else {
        navigate(`${prefix}/sucesso-agendamento`, { replace: true, state: { paid: false } });
      }
    } catch (e) {
      const msg = humanizeError(e, t('confirmacao.errUnexpected')).replace(/^Exception: /, '');
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <FlowSteps passos={passos} atual="confirmacao" />
        <PageHeader back fit title={t('confirmacao.header')} />

        {data.clientName && (
          <p className="mb-4 inline-flex items-center gap-1 rounded-full bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">
            <User className="h-3 w-3" />
            {t('confirmacao.clientPrefix')}
            {data.clientName}
          </p>
        )}

        {/* Resumo: uma lista só, do que foi escolhido ao total */}
        <section className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
          <div className="flex items-center gap-4 p-5">
            {serviceImage ? (
              <img loading="lazy" decoding="async" src={serviceImage} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
            ) : (
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-accent/10">
                <Brilho />
              </span>
            )}
            <div className="min-w-0">
              <p className="meta-label">{t('confirmacao.service')}</p>
              <p className="font-display text-lg font-bold leading-tight text-primary">
                {pacoteNome ?? serviceName}
              </p>
              {pacoteNome && procedimentoNome && (
                <p className="text-sm text-ink-muted">
                  {procedimentoNome}
                  {sessaoNumero != null && ` · ${t('confirmacao.session')} ${sessaoNumero}`}
                </p>
              )}
            </div>
          </div>

          <dl className="divide-y divide-divider border-t border-divider">
            <Linha icon={<Calendario />} label={t('confirmacao.dateLabel')}>
              {capitalizar(dataLonga(date, lang))}
            </Linha>
            <Linha icon={<Relogio />} label={t('confirmacao.timeLabel')}>
              <span className="num">
                {horaMin(start)} – {horaMin(end)}
              </span>
            </Linha>
            <Linha icon={<Avatar src={professionalImage} name={professionalName} size={24} className="text-xs" />} label={t('comum.profissional')}>
              {professionalName}
            </Linha>
            {forma && podePagarOnline && (
              <Linha
                icon={forma === 'online' ? <CreditCard className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
                label={t('confirmacao.paymentLabel')}
              >
                {forma === 'online' ? t('confirmacao.payOnline') : t('confirmacao.payClinic')}
              </Linha>
            )}
          </dl>

          <div className="flex items-center justify-between border-t border-divider bg-bg-card px-5 py-4">
            <span className="text-sm font-semibold text-ink">
              {mostraValorDoPacote
                ? t('confirmacao.totalPackageClinic')
                : forma && podePagarOnline
                  ? t(forma === 'online' ? 'confirmacao.totalOnline' : 'confirmacao.totalClinic')
                  : t('confirmacao.totalService')}
            </span>
            <span className="flex flex-col items-end">
              {cupom && <span className="num text-sm text-ink-muted line-through">{moeda(cupom.valorOriginal)}</span>}
              <span key={cupom?.total ?? 'cheio'} className="anim-swap num text-xl font-bold text-primary">
                {mostraValorDoPacote ? moeda(valorPacote) : cupom ? moeda(cupom.total) : servicePrice}
              </span>
            </span>
          </div>
        </section>

        {pacoteNaClinica && (
          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-bg-card p-5 shadow-card">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
              checked={aceitePacoteNaClinica}
              onChange={(e) => setAceitePacoteNaClinica(e.target.checked)}
            />
            <span className="text-sm leading-relaxed text-ink">{t('confirmacao.pacoteNaClinicaAceite')}</span>
          </label>
        )}

        {aceitaCupom && clinicaId && data.serviceId && (
          <CupomNaConfirmacao
            className="mt-4"
            clinicaId={clinicaId}
            alvo={{ servicoId: data.serviceId }}
            codigoDoLink={codigoDoLink}
            onMudou={setCupom}
          />
        )}

        {politicaVale && faltas.situacao.exigeSinal && forma === 'online' && (
          <AvisoSinalExigido className="mt-4" pct={faltas.situacao.pctSinal} />
        )}

        {/* A política de faltas antes de confirmar: só se cobra o que foi informado. */}
        {politicaVale && taxa != null && (
          <section className="mt-4 rounded-2xl bg-bg-card p-5 shadow-card">
            <p className="meta-label">{t('faltas.cliente.politicaTitulo')}</p>
            <PoliticaFaltasLinhas className="mt-2" politica={faltas.politica} prazoHoras={prazoHoras} />
            <p className="mt-2 text-sm font-semibold text-ink">
              {t('faltas.cliente.taxaDesteAgendamento', { valor: moeda(taxa) })}
            </p>
          </section>
        )}

        {error && <p className="mt-4 text-sm font-semibold text-status-error">{error}</p>}
      </div>

      <StickyActionBar stack>
        <p className="text-center text-xs leading-relaxed text-ink-muted">{t('confirmacao.finePrint', { h: prazoHoras })}</p>
        <Button
          size="lg"
          className="w-full"
          loading={loading}
          disabled={esperandoContrato || (pacoteNaClinica && !aceitePacoteNaClinica)}
          onClick={submit}
        >
          {forma === 'online' && podePagarOnline ? t('confirmacao.confirmAndPay') : t('confirmacao.confirmBtn')}
        </Button>
      </StickyActionBar>

      <ReservaBloqueadaModal open={avisoBloqueio} onClose={() => setAvisoBloqueio(false)} whatsapp={whatsappClinica} />
    </div>
  );
}

function Linha({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 px-5 py-4">
      <dt className="flex items-center gap-3 text-sm text-ink-muted">
        <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
          {icon}
        </span>
        {label}
      </dt>
      <dd className="ml-auto min-w-0 text-right text-sm font-semibold text-primary">{children}</dd>
    </div>
  );
}
