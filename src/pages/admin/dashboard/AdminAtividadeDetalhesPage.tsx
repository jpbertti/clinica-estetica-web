import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Calendar,
  CalendarDays,
  Settings,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  dashboardRepo,
  activityDisplayDescription,
  type DashboardAtividade,
} from '@/repositories/dashboard';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';

export default function AdminAtividadeDetalhesPage() {
  const navigate = useNavigate();
  const { id = '' } = useParams<{ id: string }>();
  const [item, setItem] = useState<DashboardAtividade | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const a = await dashboardRepo.getActivityById(id);
        setItem(a);
        if (a && !a.isLida) {
          try {
            await dashboardRepo.markActivityRead(id);
          } catch {/* ignora */}
        }
      } catch (e: any) {
        toast.error(e?.message ?? 'Erro ao carregar atividade.');
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  return (
    <div>
      <PageHeader
        title="Detalhes da Atividade"
        actions={
          <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
            Voltar
          </Button>
        }
      />

      {loading ? (
        <Loading />
      ) : !item ? (
        <EmptyState title="Atividade não encontrada" />
      ) : (
        <div className="space-y-4">
          <Card>
            <div className="flex items-start gap-4">
              <span className="rounded-full bg-primary/10 p-4 text-primary">
                <ActivityIcon tipo={item.tipo} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="font-display text-2xl font-bold text-primary">{item.titulo}</p>
                <p className="mt-2 text-sm leading-relaxed text-ink">
                  {activityDisplayDescription(item)}
                </p>
                <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-ink-muted">
                  <span className="font-bold uppercase tracking-widest">
                    {formatFullDate(new Date(item.criadoEm))}
                  </span>
                  {item.actorName && (
                    <span>
                      <strong className="text-primary">Por:</strong> {item.actorName}
                    </span>
                  )}
                  <span>
                    <strong className="text-primary">Tipo:</strong> {tipoLabel(item.tipo)}
                  </span>
                </div>
              </div>
            </div>
          </Card>

          {item.metadata && Object.keys(item.metadata).length > 0 && (
            <Card>
              <p className="mb-3 font-display text-lg text-primary">Metadados</p>
              <ul className="divide-y divide-divider">
                {Object.entries(item.metadata).map(([k, v]) => (
                  <li key={k} className="flex flex-wrap items-start gap-3 py-2">
                    <span className="w-44 shrink-0 text-xs font-bold uppercase tracking-widest text-ink-muted">
                      {k}
                    </span>
                    <span className="flex-1 break-all text-sm text-ink">
                      {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function tipoLabel(t: string): string {
  switch (t) {
    case 'agendamento': return 'Agendamento';
    case 'confirmacao': return 'Confirmação';
    case 'reagendamento': return 'Reagendamento';
    case 'cancelamento': return 'Cancelamento';
    case 'cliente': return 'Cliente';
    case 'configuracao': return 'Configuração';
    case 'profissional': return 'Profissional';
    case 'avaliacao': return 'Avaliação';
    case 'caixa': return 'Caixa';
    case 'edicao': return 'Edição';
    case 'status_change':
    case 'mudanca_status': return 'Mudança de Status';
    case 'pagamento': return 'Pagamento';
    case 'venda': return 'Venda';
    case 'conclusao':
    case 'concluido': return 'Conclusão';
    default:
      return t
        ? t
            .split(/[_\s]+/)
            .map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : ''))
            .join(' ')
        : 'Sistema';
  }
}

function ActivityIcon({ tipo }: { tipo: string }) {
  switch (tipo) {
    case 'agendamento':
    case 'reagendamento':
    case 'confirmacao':
      return <CalendarDays className="h-6 w-6" />;
    case 'cliente':
      return <User className="h-6 w-6" />;
    case 'configuracao':
      return <Settings className="h-6 w-6" />;
    case 'caixa':
      return <Wallet className="h-6 w-6" />;
    case 'profissional':
      return <Users className="h-6 w-6" />;
    case 'avaliacao':
      return <Activity className="h-6 w-6" />;
    default:
      return <Calendar className="h-6 w-6" />;
  }
}

function formatFullDate(d: Date) {
  return d.toLocaleString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
