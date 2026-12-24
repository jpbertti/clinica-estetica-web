// Financeiro (item 11.1), PR A: contas a pagar do mês. Resumo no topo, as
// atrasadas primeiro e as despesas do mês. Tocar abre a despesa; "Pagar" pede
// a forma e a data. Admin sempre vê; profissional, com a permissão 'financeiro'.
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ChevronLeft, ChevronRight, Paperclip, Repeat } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { caixaRepo } from '@/repositories/caixa';
import { despesasRepo } from '@/repositories/despesas';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { moeda, parseData } from '@/utils/format';
import { cn } from '@/lib/cn';
import { humanizeError } from '@/lib/errors';
import { useI18n, useT } from '@/i18n';
import {
  agruparDespesas,
  hojeLocal,
  resumoDespesas,
  situacaoDespesa,
  somarMes,
  type Despesa,
  type SituacaoDespesa,
} from '@/features/financeiro/despesas';
import { PagarDespesaModal } from '@/features/financeiro/PagarDespesaModal';
import { AReceberLista } from '@/features/financeiro/AReceberLista';
import { FluxoCaixa } from '@/features/financeiro/FluxoCaixa';
import { ResultadoMes } from '@/features/financeiro/ResultadoMes';
import { ComissoesFechamento } from '@/features/financeiro/ComissoesFechamento';
import { Tabs } from '@/components/ui/Tabs';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const VazioMovimentos = iconeSistema('vazio-movimentos');

const COR_SITUACAO: Record<SituacaoDespesa, string> = {
  paga: 'bg-status-success-light text-status-success',
  atrasada: 'bg-status-error-light text-status-error',
  vence_hoje: 'bg-status-warning-light text-status-warning',
  a_vencer: 'bg-bg text-ink-muted',
};

export default function AdminFinanceiroPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const profBack = useProfBack();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const hasPermissao = useAuth((s) => s.hasPermissao);
  const qc = useQueryClient();
  const hoje = hojeLocal();
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [aba, setAba] = useState<'pagar' | 'receber' | 'fluxo' | 'resultado' | 'comissoes'>('pagar');
  const [pagando, setPagando] = useState<Despesa | null>(null);
  const [salvando, setSalvando] = useState(false);

  const { data: lista = [], isLoading } = useQuery({
    queryKey: ['financeiro', 'despesas', clinicaAtivaId, mes],
    enabled: !!clinicaAtivaId,
    queryFn: () => despesasRepo.doMes(clinicaAtivaId as string, mes),
  });
  const podeCaixa = hasPermissao('caixa');
  const { data: caixaAberto } = useQuery({
    queryKey: ['admin', 'caixa', clinicaAtivaId, 'aberto'],
    enabled: !!clinicaAtivaId && podeCaixa,
    queryFn: () => caixaRepo.current(clinicaAtivaId as string),
  });

  const resumo = resumoDespesas(lista, mes, hoje);
  const { atrasadas, doMes } = agruparDespesas(lista, mes, hoje);
  const [ano, m] = mes.split('-').map(Number);
  const maiuscula = (x: string) => x.charAt(0).toLocaleUpperCase(lang) + x.slice(1);
  const nomeMes = maiuscula(new Date(ano, m - 1, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' }));
  const nomeMesCurto = new Date(ano, m - 1, 1).toLocaleDateString(lang, { month: 'long' });
  const dia = (iso: string) => parseData(iso.slice(0, 10)).toLocaleDateString(lang, { day: '2-digit', month: '2-digit' });

  const nova = () => navigate(`${base}/financeiro/despesas/nova`);
  const abrir = (d: Despesa) => navigate(`${base}/financeiro/despesas/editar`, { state: { despesa: d } });

  const pagar = async (p: { data: string; forma: string; doCaixa: boolean }) => {
    if (!pagando) return;
    setSalvando(true);
    try {
      await despesasRepo.pagar(pagando.id, p);
      toast.success(p.doCaixa ? t('financeiro.pagaDoCaixa') : t('financeiro.paga'));
      setPagando(null);
      await qc.invalidateQueries({ queryKey: ['financeiro'] });
      if (p.doCaixa) await qc.invalidateQueries({ queryKey: ['admin', 'caixa'] });
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setSalvando(false);
    }
  };

  const item = (d: Despesa) => {
    const sit = situacaoDespesa(d, hoje);
    const quando = d.status === 'pago' && d.pagoEm
      ? t('financeiro.pagaEm', { data: dia(d.pagoEm) })
      : t('financeiro.venceEm', { data: dia(d.vencimento) });
    const detalhe = [t(`financeiro.cat.${d.categoria}`), d.fornecedor].filter(Boolean).join(' · ');
    return (
      <li key={d.id} className="flex items-center gap-3 rounded-2xl bg-bg-card p-4 shadow-card">
        <button
          type="button"
          onClick={() => d.categoria !== 'comissao' && abrir(d)}
          aria-disabled={d.categoria === 'comissao' || undefined}
          className="press min-w-0 flex-1 text-left"
        >
          <p className="truncate font-semibold text-primary">{d.titulo}</p>
          <p className="truncate text-sm text-ink-muted">{detalhe}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            <span className={cn('rounded-full px-2 py-0.5 font-semibold', COR_SITUACAO[sit])}>
              {t(`financeiro.situacao.${sit}`)}
            </span>
            <span className="text-ink-muted">{quando}</span>
            {d.serieId && <Repeat className="h-3.5 w-3.5 text-ink-muted" aria-label={t('financeiro.repete')} />}
            {d.comprovantePath && <Paperclip className="h-3.5 w-3.5 text-ink-muted" aria-label={t('financeiro.temComprovante')} />}
          </p>
        </button>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className="num font-bold text-ink">{moeda(d.valor)}</span>
          {d.status !== 'pago' && (
            <Button size="sm" variant="outline" onClick={() => setPagando(d)}>
              {t('financeiro.pagar')}
            </Button>
          )}
        </div>
      </li>
    );
  };

  const cartoes = [
    { id: 'total', rotulo: t('financeiro.resumoTotal', { mes: nomeMesCurto }), valor: resumo.total, cor: 'text-primary' },
    { id: 'pago', rotulo: t('financeiro.resumoPago'), valor: resumo.pago, cor: 'text-status-success' },
    { id: 'apagar', rotulo: t('financeiro.resumoAPagar'), valor: resumo.aPagar, cor: 'text-ink' },
    { id: 'atrasado', rotulo: t('financeiro.resumoAtrasado'), valor: resumo.atrasado, cor: resumo.atrasado > 0 ? 'text-status-error' : 'text-ink' },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack}
        title={t('financeiro.titulo')}
        subtitle={t('financeiro.subtitulo')}
        actions={
          aba === 'pagar' && (
          <>
            {/* Celular: só ícone, para caber na linha do título */}
            <Button leftIcon={<Adicionar />} onClick={nova} className="sm:hidden" aria-label={t('financeiro.nova')}>
              <span className="sr-only">{t('financeiro.nova')}</span>
            </Button>
            <Button leftIcon={<Adicionar />} onClick={nova} className="hidden sm:inline-flex">
              {t('financeiro.nova')}
            </Button>
          </>
          )
        }
      />

      <Tabs
        className="mb-6"
        value={aba}
        onChange={setAba}
        items={[
          { id: 'pagar', label: t('financeiro.abaPagar') },
          { id: 'receber', label: t('financeiro.abaReceber') },
          { id: 'fluxo', label: t('financeiro.abaFluxo') },
          { id: 'resultado', label: t('financeiro.abaResultado') },
          { id: 'comissoes', label: t('financeiro.abaComissoes') },
        ]}
      />

      {aba === 'receber' && clinicaAtivaId && <AReceberLista clinicaId={clinicaAtivaId} base={base} />}
      {aba === 'fluxo' && clinicaAtivaId && <FluxoCaixa clinicaId={clinicaAtivaId} />}
      {aba === 'resultado' && clinicaAtivaId && <ResultadoMes clinicaId={clinicaAtivaId} />}
      {aba === 'comissoes' && clinicaAtivaId && <ComissoesFechamento clinicaId={clinicaAtivaId} />}

      {aba === 'pagar' && (
      <>

      <div className="mb-6 flex items-center justify-between gap-2">
        <button type="button" className="icon-btn press" onClick={() => setMes(somarMes(mes, -1))} aria-label={t('financeiro.mesAnterior')}>
          <ChevronLeft className="h-5 w-5" />
        </button>
        <p className="font-display text-xl font-bold text-primary">{nomeMes}</p>
        <button type="button" className="icon-btn press" onClick={() => setMes(somarMes(mes, 1))} aria-label={t('financeiro.proximoMes')}>
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cartoes.map((c) => (
          <div key={c.id} data-testid={`resumo-${c.id}`} className="rounded-2xl bg-bg-card p-4 shadow-card">
            <p className="text-sm text-ink-muted">{c.rotulo}</p>
            <p className={cn('num mt-1 text-xl font-bold md:text-2xl', c.cor)}>{moeda(c.valor)}</p>
          </div>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-20 rounded-2xl" />)}
        </div>
      ) : atrasadas.length === 0 && doMes.length === 0 ? (
        <EmptyState
          icon={<VazioMovimentos />}
          title={t('financeiro.vazioTitulo')}
          description={t('financeiro.vazioTexto')}
          action={<Button leftIcon={<Adicionar />} onClick={nova}>{t('financeiro.nova')}</Button>}
        />
      ) : (
        <div className="flex flex-col gap-8">
          {atrasadas.length > 0 && (
            <section aria-labelledby="fin-atrasadas">
              <h2 id="fin-atrasadas" className="mb-3 font-display text-xl font-bold text-status-error md:text-2xl">
                {t('financeiro.atrasadas')}
              </h2>
              <ul className="flex flex-col gap-3">{atrasadas.map(item)}</ul>
            </section>
          )}
          <section aria-labelledby="fin-mes">
            <h2 id="fin-mes" className="mb-3 font-display text-xl font-bold text-primary md:text-2xl">
              {t('financeiro.doMes', { mes: nomeMesCurto })}
            </h2>
            {doMes.length > 0 ? (
              <ul className="flex flex-col gap-3">{doMes.map(item)}</ul>
            ) : (
              <p className="text-sm text-ink-muted">{t('financeiro.nadaNoMes')}</p>
            )}
          </section>
        </div>
      )}

      </>
      )}

      {pagando && (
        <PagarDespesaModal
          despesa={pagando}
          podeSairDoCaixa={podeCaixa && !!caixaAberto}
          salvando={salvando}
          onConfirmar={pagar}
          onFechar={() => setPagando(null)}
        />
      )}
    </div>
  );
}
