import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, Clock, Sparkles, User } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import { supabase } from '@/lib/supabase';
import { appointmentsRepo } from '@/repositories/appointments';
import { professionalsRepo } from '@/repositories/professionals';
import { pagamentosRepo } from '@/repositories/pagamentos';
import { notificationsRepo } from '@/repositories/notifications';
import type { PagamentoConfigPublico } from '@/types/models';
import { cn } from '@/lib/cn';
import { COLOR_PRIMARY, COLOR_ACCENT, COLOR_BG } from '@/theme/tokens';
import { BackButton } from '@/components/common/BackButton';
import { useT, useI18n } from '@/i18n';

function fmtTime(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function ConfirmacaoAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const formatDateBR = (d: Date) =>
    new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  const data = (useLocation().state as any)?.bookingData;
  const { userId } = useAuth();
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payCfg, setPayCfg] = useState<PagamentoConfigPublico | null>(null);

  // Carrega a config pública de pagamento da clínica (define se oferece online).
  useEffect(() => {
    if (!clinicaId) return;
    pagamentosRepo.getConfigPublica(clinicaId).then(setPayCfg).catch(() => {});
  }, [clinicaId]);

  if (!data) {
    return (
      <div className="p-6">
        <p>{t('cfm.noData')}</p>
        <button onClick={() => navigate(prefix || '/')} className="mt-3 text-primary underline">
          {t('common.voltar')}
        </button>
      </div>
    );
  }

  const date = new Date(data.date);
  const [h, m] = String(data.time).split(':').map((x: string) => parseInt(x, 10));
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m);
  const duration = data.duracaoMinutos ?? 60;
  const end = new Date(start.getTime() + duration * 60000);

  const serviceName = data.serviceName ?? t('common.procedimento');
  const servicePrice = data.price ?? t('common.aConsultar');
  const priceValue = data.priceValue ?? 0;
  const serviceImage =
    data.serviceImage ??
    'https://images.unsplash.com/photo-1512290923902-8a9f81dc2069?auto=format&fit=crop&q=80&w=400';
  const professionalName = data.professional ?? t('common.profissional');
  const professionalImage = data.professionalImage;
  const pacoteNome = data.pacoteNome as string | undefined;
  const procedimentoNome = data.procedimentoNome as string | undefined;
  const sessaoNumero = data.sessaoNumero as number | undefined;

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const clientId = data.clientId ?? userId;
      if (!clientId) throw new Error(t('cfm.errNoUser'));

      if (!data.serviceId || !data.professionalId || !data.date || !data.time) {
        throw new Error(t('cfm.errIncomplete'));
      }

      if (!clinicaId) {
        throw new Error(t('cfm.errNoClinic'));
      }

      if (start < new Date()) {
        throw new Error(t('cfm.errPast'));
      }

      const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).toISOString();
      const endOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59).toISOString();
      const slotEnd = end;

      // 1. Verifica overlap com agendamentos do cliente
      const { data: clientBookings } = await supabase
        .from('agendamentos')
        .select(
          'id, data_hora, status, servicos:servico_id(nome, duracao_minutos), perfis:profissional_id(nome_completo)'
        )
        .eq('cliente_id', clientId)
        .neq('status', 'cancelado')
        .gte('data_hora', startOfDay)
        .lte('data_hora', endOfDay);

      for (const b of clientBookings ?? []) {
        const bStart = new Date((b as any).data_hora);
        const sData = (b as any).servicos;
        const bDur = (Array.isArray(sData) ? sData[0]?.duracao_minutos : sData?.duracao_minutos) ?? 60;
        const sName = (Array.isArray(sData) ? sData[0]?.nome : sData?.nome) ?? t('common.procedimento');
        const pData = (b as any).perfis;
        const pName = (Array.isArray(pData) ? pData[0]?.nome_completo : pData?.nome_completo) ?? t('common.profissional');
        const bEnd = new Date(bStart.getTime() + bDur * 60000);
        if (start < bEnd && slotEnd > bStart) {
          throw new Error(
            `${t('cfm.errConflictA')}${fmtTime(bStart)}${t('cfm.errConflictB')}${fmtTime(bEnd)}${t('cfm.errConflictC')}${sName}${t('cfm.errConflictWith')}${pName}${t('cfm.errConflictD')}`
          );
        }
      }

      // 2. Verifica overlap com agendamentos do profissional
      const { data: profBookings } = await supabase
        .from('agendamentos')
        .select('id, data_hora, status, servicos:servico_id(nome, duracao_minutos)')
        .eq('profissional_id', data.professionalId)
        .neq('status', 'cancelado')
        .gte('data_hora', startOfDay)
        .lte('data_hora', endOfDay);

      for (const b of profBookings ?? []) {
        const bStart = new Date((b as any).data_hora);
        const sData = (b as any).servicos;
        const bDur = (Array.isArray(sData) ? sData[0]?.duracao_minutos : sData?.duracao_minutos) ?? 60;
        const bEnd = new Date(bStart.getTime() + bDur * 60000);
        if (start < bEnd && slotEnd > bStart) {
          throw new Error(t('cfm.errProfConflict'));
        }
      }

      // 2b. Bloqueia almoço e bloqueios de agenda do profissional no dia.
      const profDay = await professionalsRepo.getProfessionalBlocksAndLunch(
        clinicaId,
        data.professionalId,
        date
      );
      const lunch = profDay.lunch as any;
      if (lunch?.hora_inicio && lunch?.hora_fim) {
        const lStart = professionalsRepo.parseTimeToDate(lunch.hora_inicio, date);
        const lEnd = professionalsRepo.parseTimeToDate(lunch.hora_fim, date);
        if (start < lEnd && slotEnd > lStart) {
          throw new Error(t('cfm.errLunch'));
        }
      }
      for (const b of (profDay.blocks as any[]) ?? []) {
        if (b.dia_todo) {
          throw new Error(t('cfm.errBlocked'));
        }
        if (b.hora_inicio && b.hora_fim) {
          const bStart = professionalsRepo.parseTimeToDate(b.hora_inicio, date);
          const bEnd = professionalsRepo.parseTimeToDate(b.hora_fim, date);
          if (start < bEnd && slotEnd > bStart) {
            throw new Error(t('cfm.errBlocked'));
          }
        }
      }

      // 3. Lógica de pacote (se aplicável)
      let pacoteContratadoId: string | undefined = data.contratoId;
      if (!pacoteContratadoId && data.pacote) {
        const pacote = data.pacote;
        const { data: existing } = await supabase
          .from('pacotes_contratados')
          .select('id')
          .eq('cliente_id', clientId)
          .eq('template_id', pacote.id)
          .eq('status', 'ativo')
          .limit(1)
          .maybeSingle();

        if (existing) {
          pacoteContratadoId = (existing as any).id;
        } else {
          const { data: created } = await supabase
            .from('pacotes_contratados')
            .insert({
              clinica_id: clinicaId,
              cliente_id: clientId,
              template_id: pacote.id,
              profissional_id: data.professionalId,
              valor_pago: pacote.valorTotal,
              sessoes_totais: pacote.quantidadeSessoes,
              sessoes_realizadas: 0,
              status: 'ativo',
            })
            .select('id')
            .single();
          pacoteContratadoId = (created as any)?.id;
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

      // 5. Notifica admins e profissional
      try {
        const interval = `${fmtTime(start)} - ${fmtTime(end)}`;
        const datStr = `${String(start.getDate()).padStart(2, '0')}/${String(start.getMonth() + 1).padStart(2, '0')}/${start.getFullYear()}`;
        await notificationsRepo.notifyClinicAdmins(clinicaId, {
          titulo: 'Novo Agendamento',
          mensagem: `Um novo agendamento foi feito para ${serviceName} às ${interval} no dia ${datStr}.`,
          tipo: 'agendamento',
        });
        await notificationsRepo.create({
          userId: data.professionalId,
          titulo: 'Novo Agendamento',
          mensagem: `Você tem um novo agendamento: ${serviceName} às ${interval} no dia ${datStr}.`,
          tipo: 'agendamento',
        });
        // Notifica o próprio cliente (feed de notificações do usuário).
        await notificationsRepo.create({
          userId: clientId,
          clinicaId,
          titulo: 'Agendamento realizado',
          mensagem: `Seu agendamento de ${serviceName} foi marcado para o dia ${datStr} às ${fmtTime(start)}.`,
          tipo: 'agendamento',
          metadata: {
            agendamentoId: created.id,
            i18n: {
              titleKey: 'notif.booking.title',
              msgKey: 'notif.booking.msg',
              params: { servico: serviceName },
              dt: start.toISOString(),
            },
          },
        });
      } catch {
        // optional
      }

      // 6. Oferece o pagamento online quando faz sentido: cliente agendando para
      // si (sem clientId de admin), serviço avulso (não pacote) e com preço > 0.
      // Pacote é pago no contrato; "A consultar"/0 não tem o que cobrar.
      const podePagarOnline =
        !data.clientId && !data.pacote && priceValue > 0 && !!payCfg?.ativo;
      if (podePagarOnline) {
        navigate(`${prefix}/opcoes-pagamento`, {
          replace: true,
          state: { bookingData: data, appointmentId: created.id, clinicaId, payCfg },
        });
      } else {
        navigate(`${prefix}/sucesso-agendamento`, { replace: true });
      }
    } catch (e: any) {
      const msg = (e?.message ?? '').replace('Exception: ', '') || t('cfm.errUnexpected');
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 flex min-h-[calc(100vh-7rem)] flex-col md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* Header */}
        <header className="flex items-center gap-2 px-4 py-4 md:px-6 lg:px-8">
          <BackButton className="-ml-1.5" />
          <h1
            className="flex-1 truncate text-center font-display text-xl font-bold md:text-2xl lg:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('cfm.header')}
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
              <div className="lg:h-full">
                {serviceImage ? (
                  <img
                    src={serviceImage}
                    alt=""
                    className="h-[250px] w-full object-cover md:h-[300px] lg:h-full lg:min-h-[550px]"
                  />
                ) : (
                  <div
                    className="flex h-[250px] w-full items-center justify-center md:h-[300px] lg:h-full lg:min-h-[550px]"
                    style={{ backgroundColor: `${COLOR_PRIMARY}1A` }}
                  >
                    <Sparkles className="h-16 w-16" style={{ color: COLOR_PRIMARY }} />
                  </div>
                )}
              </div>

              {/* Content */}
              <div className="p-6 md:p-8">
                {data.clientName && (
                  <div className="mb-3 flex justify-center">
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold uppercase"
                      style={{
                        backgroundColor: `${COLOR_ACCENT}1A`,
                        color: COLOR_ACCENT,
                      }}
                    >
                      <User className="h-3 w-3" />
                      {t('cfm.clientPrefix')}{data.clientName}
                    </span>
                  </div>
                )}

                <h2
                  className={cn(
                    'text-center font-display font-bold leading-tight uppercase',
                    pacoteNome ? 'text-xl md:text-2xl' : 'text-2xl md:text-3xl'
                  )}
                  style={{ color: COLOR_PRIMARY }}
                >
                  {(pacoteNome ?? serviceName) ?? ''}
                </h2>

                {pacoteNome && procedimentoNome && (
                  <p
                    className="mt-2 text-center text-lg font-semibold"
                    style={{ color: `${COLOR_PRIMARY}CC` }}
                  >
                    {procedimentoNome}
                  </p>
                )}
                {sessaoNumero != null && (
                  <p
                    className="mt-1 text-center text-sm font-bold uppercase tracking-[1px]"
                    style={{ color: COLOR_ACCENT }}
                  >
                    {t('cfm.session')} {sessaoNumero}
                  </p>
                )}

                {/* Detail cards */}
                <div className="mt-6 space-y-3">
                  <DetailCard
                    icon={<CalendarDays className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                    label={t('cfm.dateLabel')}
                    value={formatDateBR(date)}
                  />
                  <DetailCard
                    icon={<Clock className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />}
                    label={t('cfm.timeLabel')}
                    value={`${fmtTime(start)} - ${fmtTime(end)}`}
                  />
                  <DetailCardAvatar
                    image={
                      professionalImage ??
                      'https://images.unsplash.com/photo-1559599101-f09722fb4948?auto=format&fit=crop&w=200&q=80'
                    }
                    label={t('common.profissional')}
                    value={professionalName}
                  />
                </div>

                {/* Divider + Total */}
                <div className="mt-8 border-t border-[#F0F0F0]" />
                <div className="mt-6 flex items-center justify-between">
                  <span
                    className="text-[16px] font-bold uppercase"
                    style={{ color: COLOR_ACCENT }}
                  >
                    {t('cfm.totalService')}
                  </span>
                  <span
                    className="font-display text-[22px] font-bold"
                    style={{ color: COLOR_PRIMARY }}
                  >
                    {servicePrice}
                  </span>
                </div>

                {error && (
                  <p className="mt-4 text-sm font-semibold text-status-error">{error}</p>
                )}

                {/* Desktop CTA inline */}
                <button
                  disabled={loading}
                  onClick={submit}
                  className="mt-6 hidden w-full items-center justify-center rounded-[15px] py-4 text-base font-bold text-white transition enabled:active:scale-[.99] disabled:opacity-70 lg:flex"
                  style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
                >
                  {loading ? (
                    <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  ) : (
                    t('cfm.confirmBtn')
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Fine print */}
          <p
            className="mt-8 text-center text-[12px] leading-relaxed"
            style={{ color: 'rgba(0,0,0,0.45)' }}
          >
            {t('cfm.finePrint')}
          </p>
        </div>

        {/* Mobile/tablet sticky bottom bar */}
        <div
          className="sticky bottom-0 z-20 px-4 py-4 md:px-6 lg:hidden"
          style={{
            backgroundColor: COLOR_BG,
            boxShadow: '0 -10px 20px rgba(0,0,0,0.04)',
          }}
        >
          <button
            disabled={loading}
            onClick={submit}
            className="flex w-full items-center justify-center rounded-[15px] py-4 text-base font-bold text-white transition enabled:active:scale-[.99] disabled:opacity-70"
            style={{ backgroundColor: COLOR_PRIMARY, letterSpacing: '0.5px' }}
          >
            {loading ? (
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              t('cfm.confirmBtn')
            )}
          </button>
        </div>

        <div className="h-8 lg:h-12" />
      </div>
    </div>
  );
}

function DetailCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div
      className="flex items-center gap-4 rounded-[15px] p-4"
      style={{ backgroundColor: '#F9F9F9' }}
    >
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
        <p className="text-[14px] font-bold" style={{ color: COLOR_PRIMARY }}>
          {value}
        </p>
      </div>
    </div>
  );
}

function DetailCardAvatar({
  image,
  label,
  value,
}: {
  image: string;
  label: string;
  value: string;
}) {
  return (
    <div
      className="flex items-center gap-4 rounded-[15px] p-4"
      style={{ backgroundColor: '#F9F9F9' }}
    >
      <img src={image} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
      <div className="flex-1 min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[1px]" style={{ color: COLOR_ACCENT }}>
          {label}
        </p>
        <p className="text-[14px] font-bold" style={{ color: COLOR_PRIMARY }}>
          {value}
        </p>
      </div>
    </div>
  );
}
