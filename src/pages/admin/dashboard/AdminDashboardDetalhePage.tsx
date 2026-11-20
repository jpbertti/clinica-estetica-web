import { useMemo } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Star } from 'lucide-react';
import { dashboardRepo } from '@/repositories/dashboard';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { currency, dateBR, dateTimeBR } from '@/utils/format';
import { useT } from '@/i18n';

const TITLE_KEY: Record<string, string> = {
  atendimentos: 'dash.apptsInPeriod',
  concluidos: 'dash.completedProc',
  confirmados: 'dash.confirmed',
  cancelados: 'dash.canceled',
  no_show: 'dash.noShow',
  clientes: 'dash.clientsBase',
  avaliacoes: 'dash.reviews',
  lembretes_enviados: 'dash.remindersSent',
  lembretes_nao_enviados: 'dash.remindersNotSent',
  fat_total: 'dash.revenueTotal',
  fat_procedimentos: 'admin.detalhe.fatProc',
  fat_produtos: 'admin.detalhe.fatProd',
};

const STATUS_TONE: Record<string, 'warning' | 'info' | 'success' | 'error' | 'neutral'> = {
  pendente: 'warning',
  confirmado: 'info',
  concluido: 'success',
  cancelado: 'error',
  no_show: 'warning',
  ausente: 'warning',
};

interface Item {
  key: string;
  title: string;
  subtitle?: string;
  date?: string;
  right?: React.ReactNode;
}

const EMPTY_ITEMS: Item[] = [];

export default function AdminDashboardDetalhePage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { metric = '' } = useParams<{ metric: string }>();
  // Mantém o filtro do dashboard ao voltar (vem via state da navegação).
  const dashState = useLocation().state;
  const [searchParams] = useSearchParams();
  const iniIso = searchParams.get('ini');
  const fimIso = searchParams.get('fim');
  const label = searchParams.get('label') ?? '';

  const range = useMemo(() => {
    const now = new Date();
    const start = iniIso ? new Date(iniIso) : new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = fimIso ? new Date(fimIso) : now;
    return { start, end };
  }, [iniIso, fimIso]);

  const { data: items = EMPTY_ITEMS, isLoading: loading } = useQuery({
    queryKey: ['admin', 'dashboard-detalhe', clinicaAtivaId, metric, iniIso, fimIso],
    enabled: !!clinicaAtivaId,
    queryFn: () => loadItems(clinicaAtivaId as string, metric, range.start, range.end, t),
  });

  const isBase = metric === 'clientes';

  return (
    <div>
      <PageHeader
        title={t(TITLE_KEY[metric] ?? 'admin.detalhe.fallback')}
        subtitle={isBase ? t('admin.detalhe.allBase') : label || t('admin.detalhe.selectedPeriod')}
        actions={
          <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate('/admin', { state: dashState })}>
            {t('common.voltar')}
          </Button>
        }
      />

      {loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <EmptyState title={t('admin.detalhe.noRecords')} description={t('admin.detalhe.noData')} />
      ) : (
        <Card className="!p-0">
          <ul className="divide-y divide-divider">
            {items.map((it) => (
              <li key={it.key} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-primary">{it.title}</p>
                  {it.subtitle && <p className="truncate text-xs text-ink-muted">{it.subtitle}</p>}
                  {it.date && <p className="text-[11px] text-ink-muted">{it.date}</p>}
                </div>
                {it.right && <div className="shrink-0 text-right">{it.right}</div>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

const STATUS_KEY: Record<string, string> = {
  pendente: 'status.pendente',
  confirmado: 'status.confirmado',
  concluido: 'status.concluido',
  cancelado: 'status.cancelado',
  no_show: 'status.no_show',
  ausente: 'status.ausente',
};

async function loadItems(clinicaId: string, metric: string, start: Date, end: Date, t: (k: string) => string): Promise<Item[]> {
  const statusLabel = (s: string) => (STATUS_KEY[s] ? t(STATUS_KEY[s]) : String(s)).toUpperCase();
  const apptItem = (a: any): Item => ({
    key: a.id,
    title: a.cliente?.nome_completo ?? t('common.cliente'),
    subtitle: `${a.servico?.nome ?? t('common.servico')}${a.profissional?.nome_completo ? ` · ${a.profissional.nome_completo}` : ''}`,
    date: dateTimeBR(a.data_hora),
    right: (
      <div className="flex flex-col items-end gap-1">
        <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{statusLabel(a.status)}</Badge>
        {a.valor_total != null && <span className="text-xs text-ink-muted">{currency(Number(a.valor_total))}</span>}
      </div>
    ),
  });

  const fatApptItem = (a: any): Item => ({
    key: a.id,
    title: a.cliente?.nome_completo ?? t('common.cliente'),
    subtitle: a.servico?.nome ?? t('common.atendimento'),
    date: a.data_pagamento ? dateTimeBR(a.data_pagamento) : dateTimeBR(a.data_hora),
    right: <span className="font-bold text-accent">{currency(Number(a.valor_total ?? 0))}</span>,
  });

  switch (metric) {
    case 'atendimentos':
      return (await dashboardRepo.listAgendamentos(clinicaId, start, end)).map(apptItem);
    case 'concluidos':
      return (await dashboardRepo.listAgendamentos(clinicaId, start, end, { statuses: ['concluido'] })).map(apptItem);
    case 'confirmados':
      return (await dashboardRepo.listAgendamentos(clinicaId, start, end, { statuses: ['confirmado'] })).map(apptItem);
    case 'cancelados':
      return (await dashboardRepo.listAgendamentos(clinicaId, start, end, { statuses: ['cancelado'] })).map(apptItem);
    case 'no_show':
      return (await dashboardRepo.listAgendamentos(clinicaId, start, end, { statuses: ['no_show', 'ausente'] })).map(apptItem);
    case 'clientes':
      return (await dashboardRepo.listClientesBase(clinicaId)).map((c: any) => ({
        key: c.id,
        title: c.nome_completo ?? t('common.cliente'),
        subtitle: [c.telefone, c.email].filter(Boolean).join(' · ') || undefined,
      }));
    case 'avaliacoes':
      return (await dashboardRepo.listAvaliacoes(clinicaId, start, end)).map((a: any) => ({
        key: a.id,
        title: a.cliente?.nome_completo ?? t('common.cliente'),
        subtitle: `${a.agendamentos?.servicos?.nome ?? t('common.atendimento')}${a.comentario ? ` — "${a.comentario}"` : ''}`,
        date: dateBR(a.criado_em),
        right: (
          <span className="inline-flex items-center gap-1 font-bold text-accent">
            {a.nota} <Star className="h-3.5 w-3.5 fill-accent text-accent-bright" />
          </span>
        ),
      }));
    case 'lembretes_enviados':
    case 'lembretes_nao_enviados': {
      const enviados = metric === 'lembretes_enviados';
      return (await dashboardRepo.listLembretes(clinicaId, start, end, enviados)).map((l: any) => ({
        key: l.id,
        title: l.agendamento?.cliente?.nome_completo ?? l.telefone ?? t('common.cliente'),
        subtitle: `${l.agendamento?.servicos?.nome ?? t('common.lembrete')}${l.erro ? ` · ${l.erro}` : ''}`,
        date: dateTimeBR(l.criado_em),
        right: (
          <Badge tone={enviados ? 'success' : 'error'}>{String(l.status).toUpperCase()}</Badge>
        ),
      }));
    }
    case 'fat_procedimentos':
      return (await dashboardRepo.listAgendamentos(clinicaId, start, end, { byPayment: true })).map(fatApptItem);
    case 'fat_produtos':
      return (await dashboardRepo.listVendasProdutos(clinicaId, start, end)).map((v: any) => ({
        key: v.id,
        title: v.titulo ?? t('common.vendaProduto'),
        subtitle: v.cliente?.nome_completo ?? v.descricao ?? undefined,
        date: v.data_pagamento ? dateTimeBR(v.data_pagamento) : undefined,
        right: <span className="font-bold text-accent">{currency(Number(v.valor ?? 0))}</span>,
      }));
    case 'fat_total': {
      const [proc, prod] = await Promise.all([
        dashboardRepo.listAgendamentos(clinicaId, start, end, { byPayment: true }),
        dashboardRepo.listVendasProdutos(clinicaId, start, end),
      ]);
      const procItems = proc.map(fatApptItem);
      const prodItems = prod.map((v: any) => ({
        key: `prod-${v.id}`,
        title: v.titulo ?? t('common.vendaProduto'),
        subtitle: v.cliente?.nome_completo ?? v.descricao ?? undefined,
        date: v.data_pagamento ? dateTimeBR(v.data_pagamento) : undefined,
        right: <span className="font-bold text-accent">{currency(Number(v.valor ?? 0))}</span>,
      }));
      return [...procItems, ...prodItems];
    }
    default:
      return [];
  }
}
