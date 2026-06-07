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
import { useT, useI18n } from '@/i18n';

export default function AdminAtividadeDetalhesPage() {
  const navigate = useNavigate();
  const tr = useT();
  const lang = useI18n((s) => s.lang);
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
        title={tr('admin.actdet.title')}
        actions={
          <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
            {tr('common.voltar')}
          </Button>
        }
      />

      {loading ? (
        <Loading />
      ) : !item ? (
        <EmptyState title={tr('admin.actdet.notFound')} />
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
                    {formatFullDate(new Date(item.criadoEm), lang)}
                  </span>
                  {item.actorName && (
                    <span>
                      <strong className="text-primary">{tr('admin.actdet.by')}</strong> {item.actorName}
                    </span>
                  )}
                  <span>
                    <strong className="text-primary">{tr('admin.actdet.type')}</strong> {tipoLabel(item.tipo, tr)}
                  </span>
                </div>
              </div>
            </div>
          </Card>

          {item.metadata && metaEntries(item.metadata).length > 0 && (
            <Card>
              <p className="mb-3 font-display text-lg text-primary">{tr('admin.actdet.details')}</p>
              <ul className="divide-y divide-divider">
                {metaEntries(item.metadata).map(([k, v]) => (
                  <li key={k} className="flex flex-wrap items-start gap-3 py-2">
                    <span className="w-44 shrink-0 text-xs font-bold uppercase tracking-widest text-ink-muted">
                      {metaKeyLabel(k, tr)}
                    </span>
                    <span className="flex-1 break-words text-sm text-ink">
                      {formatMetaValue(k, v, tr)}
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

const ACTTYPE_KEY: Record<string, string> = {
  agendamento: 'acttype.agendamento',
  confirmacao: 'acttype.confirmacao',
  reagendamento: 'acttype.reagendamento',
  cancelamento: 'acttype.cancelamento',
  cliente: 'acttype.cliente',
  configuracao: 'acttype.configuracao',
  profissional: 'acttype.profissional',
  avaliacao: 'acttype.avaliacao',
  caixa: 'acttype.caixa',
  edicao: 'acttype.edicao',
  status_change: 'acttype.mudanca_status',
  mudanca_status: 'acttype.mudanca_status',
  pagamento: 'acttype.pagamento',
  venda: 'acttype.venda',
  conclusao: 'acttype.conclusao',
  concluido: 'acttype.conclusao',
};

function tipoLabel(type: string, tr: (k: string) => string): string {
  const key = ACTTYPE_KEY[type];
  if (key) return tr(key);
  return type
    ? type
        .split(/[_\s]+/)
        .map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : ''))
        .join(' ')
    : tr('acttype.sistema');
}

/** Papel traduzido. */
function papelLabel(v: unknown, tr: (k: string) => string): string {
  switch (String(v)) {
    case 'admin': return tr('papel.admin');
    case 'super_admin': return tr('papel.super_admin');
    case 'profissional': return tr('papel.profissional');
    case 'cliente': return tr('papel.cliente');
    case 'parceiro': return tr('papel.parceiro');
    default: return String(v);
  }
}

/** Chaves de metadados com rótulo amigável. */
const META_KEY_I18N: Record<string, string> = {
  origem: 'meta.origem',
  ator_nome: 'meta.ator_nome',
  ator_papel: 'meta.ator_papel',
  data_hora: 'meta.data_hora',
  cliente: 'meta.cliente',
  procedimento: 'meta.procedimento',
  profissional: 'meta.profissional',
  agendamento_id: 'meta.agendamento_id',
  duracao_minutos: 'meta.duracao_minutos',
  changes: 'meta.changes',
  valor: 'meta.valor',
  venda_id: 'meta.venda_id',
  produto_id: 'meta.produto_id',
};

function metaKeyLabel(k: string, tr: (key: string) => string): string {
  const key = META_KEY_I18N[k];
  if (key) return tr(key);
  return k.split(/[_\s]+/).map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : '')).join(' ');
}

/** Entradas de metadados a exibir (oculta o id cru do ator — já há o nome). */
function metaEntries(meta: Record<string, unknown>): [string, unknown][] {
  return Object.entries(meta).filter(([k, v]) => k !== 'ator_id' && v != null && v !== '');
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

/** Formata um valor de metadado conforme a chave. */
function formatMetaValue(k: string, v: unknown, tr: (key: string) => string): string {
  if (k === 'ator_papel') return papelLabel(v, tr);
  if (k === 'duracao_minutos') return `${v} ${tr('admin.actdet.minutes')}`;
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
        const campo = metaKeyLabel(String(c?.field ?? 'campo'), tr);
        return `${campo}: ${c?.old ?? '—'} → ${c?.new ?? '—'}`;
      })
      .join(' · ');
  }
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

function formatFullDate(d: Date, lang: string) {
  return d.toLocaleString(lang, {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
