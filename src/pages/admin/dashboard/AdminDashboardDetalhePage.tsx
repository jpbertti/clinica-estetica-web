import { useMemo } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { dashboardRepo, type TipoEntrada } from '@/repositories/dashboard';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Destaque, Secao } from '@/features/relatorios/RelatorioUI';
import { moeda, dataCurta, dataHoraCurta, capitalizar, mascaraTelefone } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { tomStatusAgendamento } from '@/utils/statusAgendamento';
import { SatisfacaoDetalhe } from '@/features/satisfacao/SatisfacaoDetalhe';
import { resumoDasNotas, textoIndice, textoMedia } from '@/features/satisfacao/satisfacao';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioRelatorio = iconeSistema('vazio-relatorio');

const TITLE_KEY: Record<string, string> = {
  atendimentos: 'painel.apptsInPeriod',
  concluidos: 'painel.completedProc',
  confirmados: 'painel.confirmed',
  cancelados: 'painel.canceled',
  no_show: 'painel.noShow',
  clientes: 'painel.clientsBase',
  avaliacoes: 'painel.satisfaction',
  lembretes_enviados: 'painel.remindersSent',
  lembretes_nao_enviados: 'painel.remindersNotSent',
  fat_total: 'painel.revenueTotal',
  fat_procedimentos: 'admin.detalhe.fatProc',
  fat_produtos: 'admin.detalhe.fatProd',
  fat_pacotes: 'admin.detalhe.fatPacotes',
  fat_outras: 'financeiro.res.receita_outras',
};

/** Faturamento por tipo de entrada: o cartão clicado e o título de cada lista. */
const TIPO_DO_CARTAO: Record<string, TipoEntrada> = {
  fat_procedimentos: 'servicos',
  fat_produtos: 'produtos',
  fat_pacotes: 'pacotes',
  fat_outras: 'outras',
};
const TITULO_TIPO: Record<TipoEntrada, string> = {
  servicos: 'admin.detalhe.listProc',
  produtos: 'admin.detalhe.listProd',
  pacotes: 'financeiro.res.receita_pacotes',
  outras: 'financeiro.res.receita_outras',
  estornos: 'financeiro.res.estornos',
};
const TIPOS = Object.keys(TITULO_TIPO) as TipoEntrada[];

/** Mesmas cores de Meus agendamentos: pendente amarelo, confirmado verde, concluído azul, cancelado vermelho. */
const STATUS_KEY: Record<string, string> = {
  pendente: 'status.pendente',
  confirmado: 'status.confirmado',
  concluido: 'status.concluido',
  cancelado: 'status.cancelado',
  no_show: 'status.no_show',
  ausente: 'status.ausente',
};

const APPT_METRICS = ['atendimentos', 'concluidos', 'confirmados', 'cancelados', 'no_show'];
/** Status que não somam no "Valor somado" de todos os atendimentos. */
const NAO_SOMA = ['cancelado', 'ausente', 'no_show'];

/** Uma linha da lista. `valor` soma no cartão escuro; `grupo` separa o faturamento por tipo de entrada. */
interface Item {
  key: string;
  title: string;
  subtitle?: string;
  date?: string;
  valor?: number;
  status?: string;
  nota?: number;
  lembrete?: { enviado: boolean; texto: string };
  grupo?: TipoEntrada;
}

const EMPTY_ITEMS: Item[] = [];

export default function AdminDashboardDetalhePage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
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
    queryKey: ['admin', 'dashboard-detalhe', clinicaAtivaId, metric, iniIso, fimIso, lang],
    enabled: !!clinicaAtivaId,
    queryFn: () => loadItems(clinicaAtivaId as string, metric, range.start, range.end, lang, t),
  });

  const isBase = metric === 'clientes';
  const periodo = isBase ? t('admin.detalhe.allBase') : label || t('admin.detalhe.selectedPeriod');

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate('/admin', { state: dashState })}
        title={t(TITLE_KEY[metric] ?? 'admin.detalhe.fallback')}
      />

      {loading ? (
        <Loading variant="relatorio" />
      ) : metric === 'avaliacoes' && clinicaAtivaId ? (
        // Satisfação: "Para retornar" aparece mesmo sem avaliação no período.
        <div className="flex flex-col gap-8">
          {items.length === 0 ? (
            <EmptyState icon={<VazioRelatorio />} title={t('admin.detalhe.noRecords')} description={t('admin.detalhe.noData')} />
          ) : (
            <Resumo metric={metric} items={items} periodo={periodo} />
          )}
          <SatisfacaoDetalhe clinicaId={clinicaAtivaId} notas={items.map((i) => i.nota ?? 0)} inicio={range.start} fim={range.end} />
          <Lista eyebrow={t('admin.detalhe.eyebrowList')} titulo={t(listTitleKey(metric))} items={items} />
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={<VazioRelatorio />} title={t('admin.detalhe.noRecords')} description={t('admin.detalhe.noData')} />
      ) : (
        <div className="flex flex-col gap-8">
          <Resumo metric={metric} items={items} periodo={periodo} />

          {metric === 'fat_total' ? (
            <>
              {TIPOS.map((tipo) => (
                <Lista key={tipo} eyebrow={t('admin.detalhe.eyebrowList')} titulo={t(TITULO_TIPO[tipo])} items={items.filter((i) => i.grupo === tipo)} />
              ))}
            </>
          ) : (
            <Lista eyebrow={t('admin.detalhe.eyebrowList')} titulo={t(listTitleKey(metric))} items={items} />
          )}
        </div>
      )}
    </div>
  );
}

function listTitleKey(metric: string) {
  if (APPT_METRICS.includes(metric)) return 'admin.detalhe.listAppts';
  if (TIPO_DO_CARTAO[metric]) return TITULO_TIPO[TIPO_DO_CARTAO[metric]];
  if (metric === 'avaliacoes') return 'admin.detalhe.listReviews';
  if (metric === 'clientes') return 'admin.detalhe.listClients';
  return 'admin.detalhe.listReminders';
}

// ====== Cartão escuro: o número que trouxe a pessoa até aqui =====
function Resumo({ metric, items, periodo }: { metric: string; items: Item[]; periodo: string }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const soma = (lista: Item[]) => lista.reduce((acc, i) => acc + (i.valor ?? 0), 0);
  const n = (v: number) => v.toLocaleString(lang);
  const ticket = (lista: Item[]) => moeda(lista.length ? soma(lista) / lista.length : 0);

  if (metric === 'fat_total') {
    const de = (tipo: TipoEntrada) => soma(items.filter((i) => i.grupo === tipo));
    const entradas = items.filter((i) => i.grupo !== 'estornos');
    const parte = (label: string, tipo: TipoEntrada) => (de(tipo) > 0 ? [{ label: t(label), value: moeda(de(tipo)) }] : []);
    return (
      <Destaque
        label={periodo}
        value={moeda(soma(entradas))}
        partes={[
          { label: t('admin.detalhe.listProc'), value: moeda(de('servicos')) },
          { label: t('admin.detalhe.cardProd'), value: moeda(de('produtos')) },
          ...parte('financeiro.res.receita_pacotes', 'pacotes'),
          ...parte('financeiro.res.receita_outras', 'outras'),
          { label: t('admin.detalhe.entries'), value: n(entradas.length) },
          // Devoluções à parte: o faturamento é o que entrou.
          ...parte('financeiro.res.estornos', 'estornos'),
        ]}
      />
    );
  }
  if (TIPO_DO_CARTAO[metric]) {
    return (
      <Destaque
        label={periodo}
        value={moeda(soma(items))}
        partes={[
          { label: t(metric === 'fat_produtos' ? 'admin.detalhe.sales' : 'admin.detalhe.entries'), value: n(items.length) },
          { label: t('adminRelatorios.sum.avgTicket'), value: ticket(items) },
        ]}
      />
    );
  }
  if (APPT_METRICS.includes(metric)) {
    const clientes = new Set(items.map((i) => i.title)).size;
    const partes =
      metric === 'atendimentos'
        ? [
            { label: t('admin.detalhe.completed'), value: n(items.filter((i) => i.status === 'concluido').length) },
            { label: t('admin.detalhe.canceled'), value: n(items.filter((i) => i.status === 'cancelado').length) },
            // Cancelados e faltas não entram no valor.
            { label: t('admin.detalhe.sumValue'), value: moeda(soma(items.filter((i) => !NAO_SOMA.includes(i.status ?? '')))) },
          ]
        : [
            { label: t('admin.detalhe.listClients'), value: n(clientes) },
            { label: t('admin.detalhe.sumValue'), value: moeda(soma(items)) },
          ];
    return <Destaque label={periodo} value={n(items.length)} partes={partes} />;
  }
  if (metric === 'avaliacoes') {
    const r = resumoDasNotas(items.map((i) => i.nota ?? 0));
    return (
      <div className="flex flex-col gap-2">
        <Destaque
          label={`${t('satisfacao.indice')} · ${periodo}`}
          value={textoIndice(r.indice)}
          partes={[
            { label: t('satisfacao.media'), value: textoMedia(r.media, lang) },
            { label: t('satisfacao.avaliacoes'), value: n(r.total) },
            { label: t('satisfacao.nota5'), value: n(r.notas[4]) },
          ]}
        />
        <p className="text-sm text-ink-muted">{t('satisfacao.explica')}</p>
      </div>
    );
  }
  return <Destaque label={periodo} value={n(items.length)} partes={[]} />;
}

// ====== Lista em cartão único ====================================
function Lista({ eyebrow, titulo, items }: { eyebrow: string; titulo: string; items: Item[] }) {
  const t = useT();
  if (items.length === 0) return null;
  return (
    <Secao eyebrow={eyebrow} titulo={titulo}>
      <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
        {items.map((it) => (
          <li key={it.key} className="flex items-start gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-lg font-bold leading-snug text-primary">{it.title}</p>
              {it.subtitle && <p className={it.nota != null ? 'line-clamp-2 text-sm text-ink-muted' : 'truncate text-sm text-ink-muted'}>{it.subtitle}</p>}
              {it.date && <p className="num text-sm text-ink-muted">{it.date}</p>}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1 text-right">
              {it.nota != null ? (
                <span className="num inline-flex items-center gap-1 text-base font-semibold text-ink">
                  {it.nota} <Star className="h-4 w-4 fill-current text-accent-bright" aria-hidden />
                </span>
              ) : it.valor != null ? (
                <span className="num text-base font-semibold text-ink">{moeda(it.valor)}</span>
              ) : null}
              {it.status && (
                <Badge tone={tomStatusAgendamento(it.status)}>
                  {STATUS_KEY[it.status] ? t(STATUS_KEY[it.status]) : capitalizar(it.status)}
                </Badge>
              )}
              {it.lembrete && <Badge tone={it.lembrete.enviado ? 'success' : 'error'}>{it.lembrete.texto}</Badge>}
            </div>
          </li>
        ))}
      </ul>
    </Secao>
  );
}

// ====== Dados ====================================================
type Nome = { nome_completo: string } | null | undefined;
/** Agendamento como as listas do dashboard trazem (cada uma com as colunas dela). */
type ApptLinha = {
  id: string;
  data_hora: string;
  valor_total?: number | null;
  status?: string;
  cliente?: Nome;
  servico?: { nome: string } | null;
  profissional?: Nome;
};
/** Lançamento (conta) das listas de faturamento. */
type EntradaLinha = {
  id: string;
  tipo: TipoEntrada;
  titulo?: string | null;
  descricao?: string | null;
  data_pagamento?: string | null;
  valor?: number | null;
  cliente?: Nome;
};
async function loadItems(clinicaId: string, metric: string, start: Date, end: Date, lang: string, t: (k: string) => string): Promise<Item[]> {
  const quando = (iso?: string | null) => (iso ? dataHoraCurta(iso, lang) : undefined);
  const apptItem = (a: ApptLinha): Item => ({
    key: a.id,
    title: a.cliente?.nome_completo ?? t('comum.cliente'),
    subtitle: [a.servico?.nome, a.profissional?.nome_completo].filter(Boolean).join(' · ') || undefined,
    date: quando(a.data_hora),
    valor: a.valor_total != null ? Number(a.valor_total) : undefined,
    status: a.status,
  });

  const entradaItem = (e: EntradaLinha): Item => {
    // "Venda: Sérum" vira "Sérum": a seção já diz o que é.
    const oQue = String(e.titulo ?? '').replace(/^(Atendimento|Venda|Pacote):\s*/i, '') || undefined;
    const cliente = e.cliente?.nome_completo;
    const produto = e.tipo === 'produtos';
    return {
      key: e.id,
      title: (produto ? oQue : cliente) ?? oQue ?? t('comum.cliente'),
      subtitle: (produto ? cliente ?? e.descricao : cliente ? oQue : e.descricao) ?? undefined,
      date: quando(e.data_pagamento),
      valor: Number(e.valor ?? 0),
      grupo: e.tipo,
    };
  };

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
      return (await dashboardRepo.listClientesBase(clinicaId)).map((c) => ({
        key: c.id,
        title: c.nome_completo ?? t('comum.cliente'),
        subtitle: [c.telefone && mascaraTelefone(c.telefone), c.email].filter(Boolean).join(' · ') || undefined,
      }));
    case 'avaliacoes':
      return (await dashboardRepo.listAvaliacoes(clinicaId, start, end)).map((a) => ({
        key: a.id,
        title: a.cliente?.nome_completo ?? t('comum.cliente'),
        subtitle: [a.agendamentos?.servicos?.nome, a.comentario ? `"${a.comentario}"` : null].filter(Boolean).join(': ') || undefined,
        date: a.criado_em ? dataCurta(a.criado_em, lang) : undefined,
        nota: Number(a.nota ?? 0),
      }));
    case 'lembretes_enviados':
    case 'lembretes_nao_enviados': {
      const enviados = metric === 'lembretes_enviados';
      return (await dashboardRepo.listLembretes(clinicaId, start, end, enviados)).map((l) => ({
        key: l.id,
        title: l.agendamento?.cliente?.nome_completo ?? (l.telefone && mascaraTelefone(l.telefone)) ?? t('comum.cliente'),
        subtitle: [l.agendamento?.servicos?.nome, l.erro].filter(Boolean).join(' · ') || undefined,
        date: quando(l.criado_em),
        lembrete: { enviado: enviados, texto: capitalizar(String(l.status)) },
      }));
    }
    case 'fat_total':
      return (await dashboardRepo.listEntradas(clinicaId, start, end)).map(entradaItem);
    case 'fat_procedimentos':
    case 'fat_produtos':
    case 'fat_pacotes':
    case 'fat_outras':
      return (await dashboardRepo.listEntradas(clinicaId, start, end))
        .filter((e) => e.tipo === TIPO_DO_CARTAO[metric])
        .map(entradaItem);
    default:
      return [];
  }
}
