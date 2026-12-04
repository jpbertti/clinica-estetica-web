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
import { pacotePrecoVigente } from '@/features/atendimentos/packagePayment';
import type { PagamentoConfigPublico } from '@/types/models';
import { capitalize } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Avatar } from '@/components/common/Avatar';
import { FlowSteps } from '@/components/common/FlowSteps';
import { usePassosReserva } from '@/hooks/usePassosReserva';
import { humanizeError } from '@/lib/errors';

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

  const passos = usePassosReserva({
    clinicaId,
    valor: data?.priceValue ?? 0,
    pacote: !!data?.pacote,
    paraOutroCliente: !!data?.clientId,
  });

  if (!data) {
    return (
      <div className="p-6">
        <p>{t('cfm.noData')}</p>
        <button type="button" onClick={() => navigate(prefix || '/')} className="mt-3 text-primary underline">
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
  const serviceImage = data.serviceImage;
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
      // Sem a resposta (rede, permissão) não dá para saber se há conflito: para.
      const { data: clientBookings, error: errCliente } = await supabase
        .from('agendamentos')
        .select(
          'id, data_hora, status, servicos:servico_id(nome, duracao_minutos), perfis:profissional_id(nome_completo)'
        )
        .eq('cliente_id', clientId)
        .neq('status', 'cancelado')
        .gte('data_hora', startOfDay)
        .lte('data_hora', endOfDay);
      if (errCliente) throw errCliente;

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
      const { data: profBookings, error: errProf } = await supabase
        .from('agendamentos')
        .select('id, data_hora, status, servicos:servico_id(nome, duracao_minutos)')
        .eq('profissional_id', data.professionalId)
        .neq('status', 'cancelado')
        .gte('data_hora', startOfDay)
        .lte('data_hora', endOfDay);
      if (errProf) throw errProf;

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
        const { data: existing, error: errExisting } = await supabase
          .from('pacotes_contratados')
          .select('id')
          .eq('clinica_id', clinicaId)
          .eq('cliente_id', clientId)
          .eq('template_id', pacote.id)
          .eq('status', 'ativo')
          .limit(1)
          .maybeSingle();
        if (errExisting) throw new Error(t('cfm.errPackage'));

        if (existing) {
          pacoteContratadoId = (existing as any).id;
        } else {
          const { data: created, error: errContrato } = await supabase
            .from('pacotes_contratados')
            .insert({
              clinica_id: clinicaId,
              cliente_id: clientId,
              template_id: pacote.id,
              profissional_id: data.professionalId,
              // Para o cliente, o banco recalcula (fn_guard_pacote_contratado).
              valor_pago: pacotePrecoVigente(pacote),
              sessoes_totais: pacote.quantidadeSessoes,
              sessoes_realizadas: 0,
              status: 'ativo',
            })
            .select('id')
            .single();
          // Sem contrato, a sessão ficaria como avulsa e sem cobrança (item 2.2).
          if (errContrato || !(created as any)?.id) throw new Error(t('cfm.errPackage'));
          pacoteContratadoId = (created as any).id;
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
        const datStr = `${String(start.getDate()).padStart(2, '0')}/${String(start.getMonth() + 1).padStart(2, '0')}/${start.getFullYear()}`;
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
      const msg = humanizeError(e, t('cfm.errUnexpected')).replace(/^Exception: /, '');
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-3xl flex-1 pt-6">
        <FlowSteps passos={passos} atual="confirmacao" />
        <PageHeader back fit title={t('cfm.header')} />

        {data.clientName && (
          <p className="mb-4 inline-flex items-center gap-1 rounded-full bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">
            <User className="h-3 w-3" />
            {t('cfm.clientPrefix')}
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
                <Sparkles className="h-6 w-6 text-accent-bright" />
              </span>
            )}
            <div className="min-w-0">
              <p className="meta-label">{t('cfm.service')}</p>
              <p className="font-display text-lg font-bold leading-tight text-primary">
                {pacoteNome ?? serviceName}
              </p>
              {pacoteNome && procedimentoNome && (
                <p className="text-sm text-ink-muted">
                  {procedimentoNome}
                  {sessaoNumero != null && ` · ${t('cfm.session')} ${sessaoNumero}`}
                </p>
              )}
            </div>
          </div>

          <dl className="divide-y divide-divider border-t border-divider">
            <Linha icon={<CalendarDays className="h-4 w-4" />} label={t('cfm.dateLabel')}>
              {capitalize(formatDateBR(date))}
            </Linha>
            <Linha icon={<Clock className="h-4 w-4" />} label={t('cfm.timeLabel')}>
              <span className="num">
                {fmtTime(start)} – {fmtTime(end)}
              </span>
            </Linha>
            <Linha icon={<Avatar src={professionalImage} name={professionalName} size={24} className="text-xs" />} label={t('common.profissional')}>
              {professionalName}
            </Linha>
          </dl>

          <div className="flex items-center justify-between border-t border-divider bg-bg-card px-5 py-4">
            <span className="text-sm font-semibold text-ink">{t('cfm.totalService')}</span>
            <span className="num text-xl font-bold text-primary">{servicePrice}</span>
          </div>
        </section>

        {error && <p className="mt-4 text-sm font-semibold text-status-error">{error}</p>}
      </div>

      <StickyActionBar stack>
        <p className="text-center text-xs leading-relaxed text-ink-muted">{t('cfm.finePrint')}</p>
        <Button size="lg" className="w-full" loading={loading} onClick={submit}>
          {t('cfm.confirmBtn')}
        </Button>
      </StickyActionBar>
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
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
        {icon}
      </span>
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="ml-auto min-w-0 text-right text-sm font-semibold text-primary">{children}</dd>
    </div>
  );
}
