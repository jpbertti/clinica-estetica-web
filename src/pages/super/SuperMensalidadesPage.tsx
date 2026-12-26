import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Destaque, Secao } from '@/features/relatorios/RelatorioUI';
import {
  linhasDoMes,
  listarMensalidades,
  mesAtual,
  nomeDoMes,
  situacaoFatura,
  somarMes,
  totaisDoMes,
  type MensalidadeClinica,
  type Situacao,
} from '@/features/mensalidades/mensalidades';
import { ClinicaMensalidadeModal, LinhaMensalidade } from '@/features/mensalidades/MensalidadesUI';
import { csvMoney, downloadCsv } from '@/utils/exportCsv';
import { moeda, dataBR, mascaraTelefone } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioRelatorio = iconeSistema('vazio-relatorio');

type Filtro = 'todas' | 'pagas' | 'abertas' | 'vencidas' | 'sem';

const FILTRO_SITUACOES: Record<Filtro, Situacao[] | null> = {
  todas: null,
  pagas: ['pago'],
  abertas: ['aberto'],
  vencidas: ['vencido'],
  sem: ['teste', 'sem', 'cancelado'],
};

export default function SuperMensalidadesPage() {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [mes, setMes] = useState(mesAtual);
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [aberta, setAberta] = useState<MensalidadeClinica | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    ...DE_APOIO,
    queryKey: ['super', 'mensalidades'],
    queryFn: listarMensalidades,
    staleTime: 60 * 1000,
  });

  const linhas = useMemo(() => linhasDoMes(data ?? [], mes), [data, mes]);
  const totais = useMemo(() => totaisDoMes(linhas), [linhas]);
  const visiveis = useMemo(() => {
    const s = FILTRO_SITUACOES[filtro];
    return s ? linhas.filter((l) => s.includes(l.situacao)) : linhas;
  }, [linhas, filtro]);

  const contagem: Record<Filtro, number> = {
    todas: linhas.length,
    pagas: totais.pagas,
    abertas: totais.abertas,
    vencidas: totais.vencidas,
    sem: totais.semCobranca,
  };
  const nomeMes = nomeDoMes(mes, lang);
  const ehMesAtual = mes === mesAtual();

  const exportar = () => {
    if (linhas.length === 0) { toast.error(t('relatorioDetalhe.noExportData')); return; }
    downloadCsv(
      `mensalidades_${mes}`,
      [t('mensalidades.csv.clinica'), t('mensalidades.csv.situacao'), t('mensalidades.csv.valor'), t('mensalidades.csv.vencimento'), t('mensalidades.csv.pagoEm'), t('mensalidades.csv.forma'),
        t('mensalidades.d.phone'), t('mensalidades.d.whatsapp'), t('mensalidades.d.email'), t('mensalidades.d.owner'), t('mensalidades.csv.respTel'), t('mensalidades.csv.respEmail')],
      // Uma linha por cobrança; a clínica sem cobrança no mês também sai.
      linhas.flatMap((l) => (l.faturas.length > 0 ? l.faturas : [null]).map((f) => {
        const { clinica: c } = l;
        const situacao = f ? situacaoFatura(f) : l.situacao;
        const r = c.responsaveis[0];
        return [
          c.nome,
          t(`mensalidades.s.${situacao}`),
          f ? csvMoney(f.valor) : '',
          f?.vencimento ? dataBR(f.vencimento) : '',
          f?.pagoEm ? dataBR(new Date(f.pagoEm)) : '',
          f?.formaPagamento ? t(`mensalidades.forma.${f.formaPagamento}`) : '',
          c.telefone ? mascaraTelefone(c.telefone) : '',
          c.whatsapp ? mascaraTelefone(c.whatsapp) : '',
          c.email ?? '',
          r?.nome ?? '',
          r?.telefone ? mascaraTelefone(r.telefone) : '',
          r?.email ?? '',
        ];
      })),
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title={t('mensalidades.title')} subtitle={t('mensalidades.subtitle')} />

      {/* Mês, setas e exportar numa linha só (molde dos relatórios) */}
      <div className="mb-6 flex items-center gap-2">
        <button type="button" onClick={() => setMes((m) => somarMes(m, -1))} className="icon-btn" aria-label={t('mensalidades.prevMonth')} title={t('mensalidades.prevMonth')}>
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="min-w-0 flex-1 text-center font-display text-lg font-bold text-primary">{nomeMes}</span>
        <button
          type="button"
          onClick={() => setMes((m) => somarMes(m, 1))}
          disabled={ehMesAtual}
          className="icon-btn disabled:opacity-40"
          aria-label={t('mensalidades.nextMonth')}
          title={t('mensalidades.nextMonth')}
        >
          <ChevronRight className="h-5 w-5" />
        </button>
        <button type="button" onClick={exportar} className="icon-btn" aria-label={t('relatorioDetalhe.exportCsv')} title={t('relatorioDetalhe.exportCsv')}>
          <Download className="h-5 w-5" />
        </button>
      </div>

      {isLoading ? (
        <Loading variant="relatorio" />
      ) : isError ? (
        <EmptyState
          title={t('mensalidades.loadError')}
          action={<button type="button" className="btn-outline" onClick={() => refetch()}>{t('comum.tryAgain')}</button>}
        />
      ) : (
        <div className="flex flex-col gap-8">
          <Destaque
            label={t('mensalidades.received', { mes: nomeMes })}
            value={moeda(totais.recebido)}
            partes={[
              { label: t('mensalidades.open'), value: moeda(totais.aberto) },
              { label: t('mensalidades.overdue'), value: moeda(totais.vencido) },
              { label: t('mensalidades.expected'), value: moeda(totais.recebido + totais.aberto + totais.vencido) },
            ]}
          />

          <Secao eyebrow={t('mensalidades.eyebrowMonth')} titulo={t('mensalidades.listTitle')}>
            <GrupoDeslizante valor={filtro} role="radiogroup" aria-label={t('mensalidades.filterLabel')} className="mb-4 flex flex-wrap gap-2">
              {(Object.keys(FILTRO_SITUACOES) as Filtro[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={filtro === f}
                  onClick={() => setFiltro(f)}
                  className={cn(
                    'press h-9 rounded-full border px-4 text-sm font-semibold',
                    filtro === f ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink-muted hover:text-primary',
                  )}
                >
                  <span className="relative">{t(`mensalidades.f.${f}`)} <span className="num">{contagem[f]}</span></span>
                </button>
              ))}
            </GrupoDeslizante>
            {visiveis.length === 0 ? (
              <EmptyState icon={<VazioRelatorio />} variant="compact" title={t('mensalidades.empty')} />
            ) : (
              <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {visiveis.map((l) => (
                  <LinhaMensalidade key={l.clinica.id} linha={l} onAbrir={() => setAberta(l.clinica)} />
                ))}
              </ul>
            )}
          </Secao>
        </div>
      )}

      <ClinicaMensalidadeModal clinica={aberta} onClose={() => setAberta(null)} />
    </div>
  );
}
