import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Tag } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import {
  dashboardRepo,
  activityDisplayDescription,
} from '@/repositories/dashboard';
import { PageHeader } from '@/components/common/PageHeader';
import { ActivityTypeIcon } from '@/components/common/ActivityTypeIcon';
import { LinhaResumo } from '@/components/common/LinhaResumo';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Secao } from '@/features/relatorios/RelatorioUI';
import { moeda, dataHoraCurta, humanizarChave, humanizarValor } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { captureError } from '@/lib/monitoring';

const CalendarioHorario = iconeSistema('calendario-horario');
const Usuario = iconeSistema('user');

export default function AdminAtividadeDetalhesPage() {
  const tr = useT();
  const lang = useI18n((s) => s.lang);
  const { id = '' } = useParams<{ id: string }>();

  const { data: item = null, isLoading: loading } = useQuery({
    queryKey: ['admin', 'atividade', id],
    enabled: !!id,
    queryFn: async () => {
      const a = await dashboardRepo.getActivityById(id);
      if (a && !a.isLida) {
        try { await dashboardRepo.markActivityRead(id); } catch (e) { /* não bloqueia: segue, mas fica registrado */ captureError(e, { onde: 'atividade.marcarLida' }); }
      }
      return a;
    },
  });

  const meta = item?.metadata ?? null;
  const changes = extractChanges(meta);
  // "changes" vira a seção própria; ator_nome e ator_papel já estão em "Feito por".
  const detalhes = meta ? metaEntries(meta).filter(([k]) => !['changes', 'alteracoes', 'ator_nome', 'ator_papel'].includes(k)) : [];
  const papel = meta?.ator_papel ? papelLabel(meta.ator_papel, tr) : null;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back title={tr('admin.actdet.title')} />

      {loading ? (
        <Loading />
      ) : !item ? (
        <EmptyState title={tr('admin.actdet.notFound')} />
      ) : (
        <div className="flex flex-col gap-8">
          {/* O que aconteceu */}
          <div className="flex items-start gap-4 rounded-2xl bg-bg-card p-5 shadow-card">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
              <ActivityTypeIcon tipo={item.tipo} metadata={item.metadata} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{item.titulo}</h2>
              <p className="mt-1 text-base leading-relaxed text-ink">{activityDisplayDescription(item)}</p>
            </div>
          </div>

          <Secao eyebrow={tr('admin.actdet.eyebrowAbout')} titulo={tr('admin.actdet.aboutTitle')}>
            <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <LinhaResumo icone={<CalendarioHorario />} label={tr('admin.actdet.when')} valor={dataHoraCurta(item.criadoEm, lang)} num />
              <LinhaResumo
                icone={<Usuario />}
                label={tr('admin.actdet.by')}
                valor={item.actorName ?? tr('centralAtividades.system')}
                apoio={papel ?? undefined}
                destaque
              />
              <LinhaResumo icone={<Tag />} label={tr('admin.actdet.type')} valor={tipoLabel(item.tipo, tr)} destaque />
            </div>
          </Secao>

          {changes.length > 0 && (
            <Secao eyebrow={tr('admin.actdet.eyebrowChanges')} titulo={tr('centralAtividades.changedFields')}>
              <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {changes.map((c, i) => (
                  <li key={i} className="px-5 py-4">
                    <p className="font-display text-lg font-bold leading-snug text-primary">{metaKeyLabel(c.field, tr)}</p>
                    <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-start gap-3">
                      <div className="min-w-0">
                        <p className="eyebrow-sm">{tr('centralAtividades.wasBefore')}</p>
                        <p className="break-words text-sm text-ink-muted line-through decoration-ink-muted/40">{c.old}</p>
                      </div>
                      <ArrowRight className="mt-5 h-4 w-4 text-accent-bright" aria-hidden />
                      <div className="min-w-0">
                        <p className="eyebrow-sm">{tr('centralAtividades.wasAfter')}</p>
                        <p className="break-words text-sm font-semibold text-ink">{c.new}</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Secao>
          )}

          {detalhes.length > 0 && (
            <Secao eyebrow={tr('admin.actdet.eyebrowDetails')} titulo={tr('admin.actdet.details')}>
              <dl className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {detalhes.map(([k, v]) => (
                  <div key={k} className="flex flex-col gap-0.5 px-5 py-3 sm:flex-row sm:items-baseline sm:gap-4">
                    <dt className="eyebrow-sm sm:w-44 sm:shrink-0">{metaKeyLabel(k, tr)}</dt>
                    <dd className={isIdKey(k) ? 'num break-all text-sm text-ink-muted' : 'break-words text-base font-semibold text-ink'}>
                      {formatMetaValue(k, v, tr, lang)}
                    </dd>
                  </div>
                ))}
              </dl>
            </Secao>
          )}
        </div>
      )}
    </div>
  );
}

const ACTTYPE_KEY: Record<string, string> = {
  agendamento: 'tipoAtividade.agendamento',
  confirmacao: 'tipoAtividade.confirmacao',
  reagendamento: 'tipoAtividade.reagendamento',
  cancelamento: 'tipoAtividade.cancelamento',
  cliente: 'tipoAtividade.cliente',
  configuracao: 'tipoAtividade.configuracao',
  profissional: 'tipoAtividade.profissional',
  avaliacao: 'tipoAtividade.avaliacao',
  caixa: 'tipoAtividade.caixa',
  edicao: 'tipoAtividade.edicao',
  status_change: 'tipoAtividade.mudanca_status',
  mudanca_status: 'tipoAtividade.mudanca_status',
  pagamento: 'tipoAtividade.pagamento',
  venda: 'tipoAtividade.venda',
  conclusao: 'tipoAtividade.conclusao',
  concluido: 'tipoAtividade.conclusao',
};

function tipoLabel(type: string, tr: (k: string) => string): string {
  const key = ACTTYPE_KEY[type];
  if (key) return tr(key);
  return type ? humanizarChave(type) : tr('tipoAtividade.sistema');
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
  origem: 'metadados.origem',
  ator_nome: 'metadados.ator_nome',
  ator_papel: 'metadados.ator_papel',
  data_hora: 'metadados.data_hora',
  cliente: 'metadados.cliente',
  procedimento: 'metadados.procedimento',
  profissional: 'metadados.profissional',
  agendamento_id: 'metadados.agendamento_id',
  duracao_minutos: 'metadados.duracao_minutos',
  changes: 'metadados.changes',
  valor: 'metadados.valor',
  venda_id: 'metadados.venda_id',
  produto_id: 'metadados.produto_id',
};

function metaKeyLabel(k: string, tr: (key: string) => string): string {
  const key = META_KEY_I18N[k];
  if (key) return tr(key);
  return humanizarChave(k);
}

/** Identificadores técnicos: aparecem pequenos e em cinza. */
const isIdKey = (k: string) => k === 'id' || k.endsWith('_id');

/** Entradas de metadados a exibir (oculta o id cru do ator: já há o nome). */
function metaEntries(meta: Record<string, unknown>): [string, unknown][] {
  return Object.entries(meta).filter(([k, v]) => k !== 'ator_id' && v != null && v !== '');
}

type ChangeItem = { field: string; old: string; new: string };
function extractChanges(meta: Record<string, unknown> | null): ChangeItem[] {
  if (!meta) return [];
  const raw: unknown = meta['changes'] ?? meta['alteracoes'];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: unknown) => {
      if (!item || typeof item !== 'object') return null;
      const c = item as Record<string, unknown>;
      const oldV = c.old ?? c.antigo ?? c.de;
      const newV = c.new ?? c.novo ?? c.para;
      if (String(oldV) === String(newV)) return null;
      return {
        field: String(c.field ?? c.campo ?? ''),
        old: oldV != null ? humanizarValor(String(oldV)) : '',
        new: newV != null ? humanizarValor(String(newV)) : '',
      };
    })
    .filter(Boolean) as ChangeItem[];
}

/** Formata um valor de metadado conforme a chave. */
function formatMetaValue(k: string, v: unknown, tr: (key: string) => string, lang: string): string {
  if (k === 'duracao_minutos') return `${v} ${tr('admin.actdet.minutes')}`;
  if (k === 'valor' && (typeof v === 'number' || !Number.isNaN(Number(v)))) {
    return moeda(Number(v));
  }
  if (k === 'data_hora') {
    const d = new Date(String(v));
    return Number.isNaN(d.getTime()) ? String(v) : dataHoraCurta(d, lang);
  }
  if (typeof v === 'boolean') return v ? tr('comum.sim') : tr('comum.nao');
  return typeof v === 'object' ? JSON.stringify(v) : humanizarValor(String(v));
}
