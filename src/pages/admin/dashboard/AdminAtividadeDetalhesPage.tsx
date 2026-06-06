import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import {
  dashboardRepo,
  activityDisplayDescription,
} from '@/repositories/dashboard';
import { PageHeader } from '@/components/common/PageHeader';
import { ActivityTypeIcon } from '@/components/common/ActivityTypeIcon';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { currency } from '@/utils/format';

export default function AdminAtividadeDetalhesPage() {
  const navigate = useNavigate();
  const { id = '' } = useParams<{ id: string }>();

  const { data: item = null, isLoading: loading } = useQuery({
    queryKey: ['admin', 'atividade', id],
    enabled: !!id,
    queryFn: async () => {
      const a = await dashboardRepo.getActivityById(id);
      if (a && !a.isLida) {
        try { await dashboardRepo.markActivityRead(id); } catch { /* ignora */ }
      }
      return a;
    },
  });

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
                <ActivityTypeIcon tipo={item.tipo} className="h-6 w-6" />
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

          {item.metadata && metaEntries(item.metadata).length > 0 && (
            <Card>
              <p className="mb-3 font-display text-lg text-primary">Detalhes</p>
              <ul className="divide-y divide-divider">
                {metaEntries(item.metadata).map(([k, v]) => (
                  <li key={k} className="flex flex-wrap items-start gap-3 py-2">
                    <span className="w-44 shrink-0 text-xs font-bold uppercase tracking-widest text-ink-muted">
                      {metaKeyLabel(k)}
                    </span>
                    <span className="flex-1 break-words text-sm text-ink">
                      {formatMetaValue(k, v)}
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

/** Papel (pt-BR). */
function papelLabel(v: unknown): string {
  switch (String(v)) {
    case 'admin': return 'Administrador';
    case 'super_admin': return 'Super Admin';
    case 'profissional': return 'Profissional';
    case 'cliente': return 'Cliente';
    case 'parceiro': return 'Parceiro';
    default: return String(v);
  }
}

/** Rótulos amigáveis das chaves de metadados. */
const META_KEY_LABELS: Record<string, string> = {
  origem: 'Origem',
  ator_nome: 'Usuário',
  ator_papel: 'Papel',
  data_hora: 'Data e hora',
  cliente: 'Cliente',
  procedimento: 'Procedimento',
  profissional: 'Profissional',
  agendamento_id: 'ID do agendamento',
  duracao_minutos: 'Duração do atendimento',
  changes: 'Alterações',
  valor: 'Valor',
  venda_id: 'ID da venda',
  produto_id: 'ID do produto',
};

function metaKeyLabel(k: string): string {
  return (
    META_KEY_LABELS[k] ??
    k.split(/[_\s]+/).map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : '')).join(' ')
  );
}

/** Entradas de metadados a exibir (oculta o id cru do ator — já há o nome). */
function metaEntries(meta: Record<string, unknown>): [string, unknown][] {
  return Object.entries(meta).filter(([k, v]) => k !== 'ator_id' && v != null && v !== '');
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

/** Formata um valor de metadado conforme a chave. */
function formatMetaValue(k: string, v: unknown): string {
  if (k === 'ator_papel') return papelLabel(v);
  if (k === 'duracao_minutos') return `${v} minutos`;
  if (k === 'valor' && (typeof v === 'number' || !Number.isNaN(Number(v)))) {
    return currency(Number(v));
  }
  if (k === 'data_hora') {
    const d = new Date(String(v));
    if (!Number.isNaN(d.getTime())) {
      return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }
    return String(v);
  }
  if (k === 'changes' && Array.isArray(v)) {
    return v
      .map((c: any) => {
        const campo = metaKeyLabel(String(c?.field ?? 'campo'));
        return `${campo}: ${c?.old ?? '—'} → ${c?.new ?? '—'}`;
      })
      .join(' · ');
  }
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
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
