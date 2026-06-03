import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import { dashboardRepo } from '@/repositories/dashboard';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { currency, dateBR, dateTimeBR } from '@/utils/format';

const TITLES: Record<string, string> = {
  atendimentos: 'Atendimentos no período',
  concluidos: 'Procedimentos concluídos',
  confirmados: 'Confirmados',
  cancelados: 'Cancelados',
  no_show: 'No-show',
  clientes: 'Clientes (base)',
  avaliacoes: 'Avaliações',
  lembretes_enviados: 'Lembretes enviados',
  lembretes_nao_enviados: 'Lembretes não enviados',
  fat_total: 'Faturamento (total)',
  fat_procedimentos: 'Faturamento — Procedimentos',
  fat_produtos: 'Faturamento — Produtos',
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

export default function AdminDashboardDetalhePage() {
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { metric = '' } = useParams<{ metric: string }>();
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

  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!clinicaAtivaId) { setLoading(false); return; }
    setLoading(true);
    (async () => {
      try {
        const it = await loadItems(clinicaAtivaId, metric, range.start, range.end);
        setItems(it);
      } catch (e: any) {
        toast.error(e?.message ?? 'Erro ao carregar.');
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metric, clinicaAtivaId, iniIso, fimIso]);

  const isBase = metric === 'clientes';

  return (
    <div>
      <PageHeader
        title={TITLES[metric] ?? 'Detalhes'}
        subtitle={isBase ? 'Toda a base da clínica' : label || 'Período selecionado'}
        actions={
          <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate('/admin')}>
            Voltar
          </Button>
        }
      />

      {loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <EmptyState title="Nenhum registro encontrado." description="Não há dados para este filtro no período." />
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

async function loadItems(clinicaId: string, metric: string, start: Date, end: Date): Promise<Item[]> {
  const apptItem = (a: any): Item => ({
    key: a.id,
    title: a.cliente?.nome_completo ?? 'Cliente',
    subtitle: `${a.servico?.nome ?? 'Serviço'}${a.profissional?.nome_completo ? ` · ${a.profissional.nome_completo}` : ''}`,
    date: dateTimeBR(a.data_hora),
    right: (
      <div className="flex flex-col items-end gap-1">
        <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{String(a.status).toUpperCase()}</Badge>
        {a.valor_total != null && <span className="text-xs text-ink-muted">{currency(Number(a.valor_total))}</span>}
      </div>
    ),
  });

  const fatApptItem = (a: any): Item => ({
    key: a.id,
    title: a.cliente?.nome_completo ?? 'Cliente',
    subtitle: a.servico?.nome ?? 'Atendimento',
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
        title: c.nome_completo ?? 'Cliente',
        subtitle: [c.telefone, c.email].filter(Boolean).join(' · ') || undefined,
      }));
    case 'avaliacoes':
      return (await dashboardRepo.listAvaliacoes(clinicaId, start, end)).map((a: any) => ({
        key: a.id,
        title: a.cliente?.nome_completo ?? 'Cliente',
        subtitle: `${a.agendamentos?.servicos?.nome ?? 'Atendimento'}${a.comentario ? ` — "${a.comentario}"` : ''}`,
        date: dateBR(a.criado_em),
        right: (
          <span className="inline-flex items-center gap-1 font-bold text-accent">
            {a.nota} <Star className="h-3.5 w-3.5 fill-accent text-accent" />
          </span>
        ),
      }));
    case 'lembretes_enviados':
    case 'lembretes_nao_enviados': {
      const enviados = metric === 'lembretes_enviados';
      return (await dashboardRepo.listLembretes(clinicaId, start, end, enviados)).map((l: any) => ({
        key: l.id,
        title: l.agendamento?.cliente?.nome_completo ?? l.telefone ?? 'Cliente',
        subtitle: `${l.agendamento?.servicos?.nome ?? 'Lembrete'}${l.erro ? ` · ${l.erro}` : ''}`,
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
        title: v.titulo ?? 'Venda de produto',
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
        title: v.titulo ?? 'Venda de produto',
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
