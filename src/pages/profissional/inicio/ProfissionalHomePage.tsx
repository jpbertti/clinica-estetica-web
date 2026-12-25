import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Cake,
  BarChart3,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  FileSignature,
  FlaskConical,
  Hourglass,
  ShoppingBag,
  Users,
  Wallet,
  Receipt,
  ReceiptText,
  RotateCcw,
  Link2,
  TicketPercent,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { appointmentsRepo } from '@/repositories/appointments';
import { reportsRepo } from '@/repositories/reports';
import { evaluationsRepo } from '@/repositories/evaluations';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { PendingAppointmentsCard } from '@/components/admin/PendingAppointmentsCard';
import { ResumoSemConfirmacao } from '@/features/confirmacao/ResumoSemConfirmacao';
import { moeda, diaMes, horaMin } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';
import { resumoDasNotas, textoIndice, textoMedia } from '@/features/satisfacao/satisfacao';
import type { AppointmentModel, AppointmentStatus } from '@/types/models';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { ATUALIZA_SOZINHA } from '@/lib/queryClient';

const VazioAgenda = iconeSistema('vazio-agenda');

const STATUS_KEY: Record<AppointmentStatus, string> = {
  pendente: 'status.pendente',
  confirmado: 'status.confirmado',
  cancelado: 'status.cancelado',
  concluido: 'status.concluido',
  no_show: 'status.no_show',
  ausente: 'status.ausente',
};

const STATUS_CLASS: Record<AppointmentStatus, string> = {
  pendente: 'bg-accent/10 text-accent',
  confirmado: 'bg-soft-green text-primary',
  cancelado: 'bg-status-error-light text-status-error',
  concluido: 'bg-primary/10 text-primary',
  no_show: 'bg-status-error-light text-status-error',
  ausente: 'bg-status-error-light text-status-error',
};


function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export default function ProfissionalHomePage() {
  const navigate = useNavigate();
  const t = useT();
  const userId = useAuth((s) => s.userId);
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const hasPermissao = useAuth((s) => s.hasPermissao);

  const [listView, setListView] = useState<'hoje' | 'proximos' | null>(null);

  const { data: upcoming = [], isLoading: loading } = useQuery({
    ...ATUALIZA_SOZINHA,
    queryKey: ['prof', 'upcoming', clinicaAtivaId, userId],
    queryFn: () => appointmentsRepo.getUpcomingForProfessional(userId as string, clinicaAtivaId as string),
    enabled: !!userId && !!clinicaAtivaId,
  });

  // Comissão do mês corrente (receitaTotal do relatório financeiro já é a soma
  // da comissão do profissional no período).
  const monthRange = useMemo(() => {
    const now = new Date();
    return {
      start: new Date(now.getFullYear(), now.getMonth(), 1),
      end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59),
    };
  }, []);
  const { data: financeiro } = useQuery({
    queryKey: ['prof', 'home-comissao', clinicaAtivaId, userId, monthRange.start.getMonth()],
    queryFn: () => reportsRepo.getProfessionalFinancial(clinicaAtivaId as string, userId as string, monthRange),
    enabled: !!userId && !!clinicaAtivaId,
  });
  const comissaoMes = financeiro?.receitaTotal ?? 0;

  // Avaliações do profissional (média e total — todo o período).
  const { data: avaliacoes } = useQuery({
    queryKey: ['prof', 'home-avaliacoes', userId],
    queryFn: () => evaluationsRepo.listByProfessional(userId as string),
    enabled: !!userId,
  });
  // Média e índice de satisfação dela (12.5), dos atendimentos dela.
  const satisfacao = useMemo(() => resumoDasNotas((avaliacoes ?? []).map((a) => a.nota)), [avaliacoes]);

  const { hoje, proximos, hojeList, proximosList } = useMemo(() => {
    const now = new Date();
    const startToday = new Date(now);
    startToday.setHours(0, 0, 0, 0);
    const ativos = upcoming
      .filter((a) => a.status !== 'cancelado')
      .sort((a, b) => +new Date(a.dataHora) - +new Date(b.dataHora));
    const doDia = ativos.filter((a) => isSameDay(new Date(a.dataHora), now));
    // "Próximos" = somente dias POSTERIORES a hoje (não inclui os de hoje).
    const futuros = ativos.filter((a) => {
      const d = new Date(a.dataHora);
      d.setHours(0, 0, 0, 0);
      return d.getTime() > startToday.getTime();
    });
    return {
      hoje: doDia.length,
      proximos: futuros.length,
      hojeList: doDia,
      proximosList: futuros,
    };
  }, [upcoming]);

  // Ações rápidas: as fixas primeiro, depois as que dependem de permissão.
  const acoes = [
    { key: 'novo', label: t('painel.newAppointment'), icon: CalendarPlus, to: '/profissional/novo-agendamento', perm: null },
    { key: 'relatorios', label: t('painel.viewReports'), icon: BarChart3, to: '/profissional/relatorios', perm: null },
    { key: 'caixa', label: t('navegacao.caixa'), icon: Wallet, to: '/profissional/caixa', perm: 'caixa' },
    { key: 'financeiro', label: t('navegacao.financeiro'), icon: Receipt, to: '/profissional/financeiro', perm: 'financeiro' },
    { key: 'links', label: t('navegacao.linksPagamento'), icon: Link2, to: '/profissional/links-pagamento', perm: 'financeiro' },
    { key: 'cupons', label: t('navegacao.cupons'), icon: TicketPercent, to: '/profissional/cupons', perm: 'financeiro' },
    { key: 'clientes', label: t('navegacao.clientes'), icon: Users, to: '/profissional/clientes', perm: 'clientes' },
    { key: 'retornos', label: t('navegacao.retornos'), icon: RotateCcw, to: '/profissional/retornos', perm: 'clientes' },
    { key: 'aniversarios', label: t('navegacao.aniversarios'), icon: Cake, to: '/profissional/aniversarios', perm: 'clientes' },
    { key: 'orcamentos', label: t('navegacao.orcamentos'), icon: ReceiptText, to: '/profissional/orcamentos', perm: null },
    { key: 'lista', label: t('profissional.card.lista.label'), icon: Hourglass, to: '/profissional/lista-espera', perm: 'lista_espera' },
    { key: 'produtos', label: t('profissional.card.produtos.label'), icon: ShoppingBag, to: '/profissional/produtos', perm: 'vender_produtos' },
    { key: 'insumos', label: t('navegacao.insumos'), icon: FlaskConical, to: '/profissional/insumos', perm: 'estoque' },
    { key: 'fichas', label: t('profissional.card.fichas.label'), icon: ClipboardList, to: '/profissional/modelos-ficha', perm: null },
    { key: 'termos', label: t('profissional.card.termos.label'), icon: FileSignature, to: '/profissional/modelos-termo', perm: null },
  ].filter((c) => c.perm == null || hasPermissao(c.perm));

  const proximosTres = [...hojeList, ...proximosList].slice(0, 3);
  const mes = new Date().toLocaleDateString(lang, { month: 'long' });

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader title={t('navegacao.inicio')} />
        <Loading variant="painel" partes={3} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title={t('navegacao.inicio')} />

      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          {/* Comissão do mês num cartão escuro; hoje, próximos e avaliação embaixo */}
          <div className="surface-dark concentric rounded-2xl p-2 shadow-card">
            <button
              type="button"
              onClick={() => navigate('/profissional/relatorios/detalhes/comissoes')}
              className="block w-full rounded-xl px-3 pb-3 pt-3 text-left transition hover:bg-white/5"
            >
              <span className="text-xs font-medium text-accent-bright">{t('profissional.home.commissionOf', { mes })}</span>
              <span key={comissaoMes} className="anim-swap num mt-1 block text-3xl font-bold leading-tight text-white">
                {moeda(comissaoMes)}
              </span>
            </button>
            <div className="grid grid-cols-4 border-t border-white/10 pt-1">
              <Parte label={t('profissional.home.today')} value={String(hoje)} onClick={() => setListView('hoje')} />
              <Parte label={t('profissional.home.upcoming')} value={String(proximos)} onClick={() => setListView('proximos')} />
              <Parte label={t('profissional.home.rating')} value={satisfacao.total > 0 ? `${textoMedia(satisfacao.media, lang)} ★` : t('comum.semAvaliacao')} />
              <Parte label={t('profissional.home.satisfaction')} value={textoIndice(satisfacao.indice)} />
            </div>
          </div>

          {/* Só aparece quando há o que fazer */}
          <PendingAppointmentsCard variant="row" profissionalId={userId ?? undefined} agendaPath="/profissional/agenda" />
        </div>

        {clinicaAtivaId && <ResumoSemConfirmacao clinicaId={clinicaAtivaId} />}

        <section>
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <p className="eyebrow">{t('profissional.home.nextEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('profissional.home.nextTitle')}</h2>
            </div>
            <button type="button" onClick={() => navigate('/profissional/agenda')} className="link-action text-sm">
              {t('profissional.home.seeAgenda')}
            </button>
          </div>
          {proximosTres.length === 0 ? (
            <EmptyState variant="compact" icon={<VazioAgenda />} title={t('profissional.home.noNext')} />
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {proximosTres.map((a) => (
                <li key={a.id}>
                  <LinhaAtendimento
                    a={a}
                    hoje={isSameDay(new Date(a.dataHora), new Date())}
                    onClick={() => navigate('/profissional/agenda')}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <p className="eyebrow">{t('painel.shortcuts')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('painel.quickActions')}</h2>
          <div className="grid grid-cols-3 gap-3">
            {acoes.map((c) => {
              const Icon = c.icon;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => navigate(c.to)}
                  className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-bg-card p-3 text-center shadow-card transition hover:bg-bg"
                >
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="text-xs font-semibold leading-snug text-primary">{c.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <Modal
        open={listView != null}
        onClose={() => setListView(null)}
        title={listView === 'hoje' ? t('profissional.home.todayTitle') : t('profissional.home.upcomingTitle')}
        subtitle={(() => {
          const n = listView === 'hoje' ? hojeList.length : proximosList.length;
          return t(n === 1 ? 'agenda.countOne' : 'agenda.countMany', { n });
        })()}
        icon={<CalendarDays className="h-6 w-6" />}
        size="lg"
      >
        {(() => {
          const list = listView === 'hoje' ? hojeList : proximosList;
          if (list.length === 0) {
            return (
              <EmptyState
                variant="compact"
                icon={<VazioAgenda />}
                title={listView === 'hoje' ? t('profissional.home.emptyToday') : t('profissional.home.emptyUpcoming')}
              />
            );
          }
          return (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {list.map((a) => (
                <li key={a.id}>
                  <LinhaAtendimento
                    a={a}
                    hoje={listView === 'hoje'}
                    onClick={() => {
                      setListView(null);
                      navigate('/profissional/agenda');
                    }}
                  />
                </li>
              ))}
            </ul>
          );
        })()}
      </Modal>
    </div>
  );
}

function Parte({ label, value, onClick }: { label: string; value: string; onClick?: () => void }) {
  const conteudo = (
    <>
      <span className="block text-xs text-white/70">{label}</span>
      <span key={value} className="anim-swap num block text-base font-semibold text-white">{value}</span>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="rounded-xl px-3 py-2 text-left transition hover:bg-white/5">
      {conteudo}
    </button>
  ) : (
    <div className="px-3 py-2">{conteudo}</div>
  );
}

/** Linha de atendimento: horário em .num, serviço em verde, cliente em cinza e status. */
function LinhaAtendimento({ a, hoje, onClick }: { a: AppointmentModel; hoje: boolean; onClick: () => void }) {
  const t = useT();
  const status = (a.status ?? 'pendente') as AppointmentStatus;
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-bg">
      <span className="w-14 shrink-0">
        <span className="num block text-base font-bold text-ink">{horaMin(a.dataHora)}</span>
        <span className="num block text-xs text-ink-muted">{hoje ? t('profissional.home.today') : diaMes(a.dataHora)}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-base font-semibold text-primary">{a.servicoNome ?? t('comum.servico')}</span>
        <span className="block truncate text-sm text-ink-muted">{a.clienteNome ?? t('comum.cliente')}</span>
      </span>
      <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-bold', STATUS_CLASS[status])}>
        {t(STATUS_KEY[status])}
      </span>
    </button>
  );
}
