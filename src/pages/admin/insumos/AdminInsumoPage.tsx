// O insumo (item 11.4): saldo, mínimo e custo da próxima unidade; os lotes
// com validade e saldo (o que vence primeiro sai primeiro na baixa); registrar
// entrada, ajustar um lote e excluir uma entrada que ainda não foi usada; e o
// histórico de movimentos (entradas, baixas dos atendimentos, devoluções e
// ajustes). Excluir o insumo só antes do primeiro movimento.
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { PackagePlus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { insumosRepo, type LoteInsumo, type MovimentoInsumo } from '@/repositories/insumos';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { hojeLocal } from '@/features/financeiro/despesas';
import { AjusteInsumoModal, EntradaInsumoModal } from '@/features/insumos/ModaisInsumo';
import { TOM_SELO, custoUnitario, quantidade, selosInsumo, situacaoLote } from '@/features/insumos/insumos';
import { humanizeError } from '@/lib/errors';
import { dataBR, dataHoraBR, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';

const Insumos = iconeSistema('insumos');
const Lapis = iconeSistema('lapis');

export default function AdminInsumoPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const { id = '' } = useParams<{ id: string }>();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const qc = useQueryClient();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const hoje = hojeLocal();
  const [entrada, setEntrada] = useState(false);
  const [ajuste, setAjuste] = useState<LoteInsumo | null>(null);
  const [excluirLote, setExcluirLote] = useState<LoteInsumo | null>(null);
  const [excluirInsumo, setExcluirInsumo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [verVazios, setVerVazios] = useState(false);

  const { data: insumo, isLoading } = useQuery({
    queryKey: ['insumos', 'detalhe', id],
    enabled: !!id,
    queryFn: () => insumosRepo.obter(id),
  });
  const { data: resumos = [] } = useQuery({
    queryKey: ['insumos', 'lista', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => insumosRepo.listar(clinicaAtivaId as string),
  });
  const { data: lotes = [] } = useQuery({
    queryKey: ['insumos', 'lotes', id],
    enabled: !!id,
    queryFn: () => insumosRepo.lotes(id),
  });
  const { data: movimentos = [] } = useQuery({
    queryKey: ['insumos', 'movimentos', id],
    enabled: !!id,
    queryFn: () => insumosRepo.movimentos(id),
  });

  if (isLoading) return <Loading variant="detalhe" linhas={4} />;
  if (!insumo) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={() => navigate(`${base}/insumos`)} title={t('insumos.titulo')} />
        <EmptyState icon={<Insumos />} title={t('insumos.naoEncontrado')} />
      </div>
    );
  }

  const un = insumo.unidade;
  const resumo = resumos.find((r) => r.id === id);
  const saldo = resumo?.saldo ?? lotes.reduce((s, l) => s + l.saldo, 0);
  const selos = resumo ? selosInsumo(resumo) : [];
  const falta = Math.max(0, -(lotes.find((l) => l.semLote)?.saldo ?? 0));
  const comSaldo = lotes.filter((l) => l.saldo !== 0);
  const vazios = lotes.filter((l) => l.saldo === 0 && !l.semLote);
  const loteUsado = (l: LoteInsumo) => movimentos.some((m) => m.loteId === l.id && m.tipo !== 'entrada');

  const recarregar = () => qc.invalidateQueries({ queryKey: ['insumos'] });
  const nomeLote = (l: { semLote: boolean; lote: string | null }) =>
    l.semLote ? t('insumos.lote.sem') : l.lote ? t('insumos.lote.numero', { lote: l.lote }) : t('insumos.lote.semNumero');

  const confirmarExcluirLote = async () => {
    if (!excluirLote) return;
    setOcupado(true);
    try {
      await insumosRepo.excluirEntrada(excluirLote.id);
      toast.success(t('insumos.entrada.excluida'));
      await recarregar();
    } catch (e) {
      toast.error(humanizeError(e, t('insumos.entrada.erroExcluir')));
    } finally {
      setOcupado(false);
      setExcluirLote(null);
    }
  };

  const confirmarExcluirInsumo = async () => {
    setOcupado(true);
    try {
      await insumosRepo.excluir(insumo.id);
      toast.success(t('insumos.excluido'));
      await recarregar();
      navigate(`${base}/insumos`, { replace: true });
    } catch (e) {
      toast.error(humanizeError(e, t('insumos.erroExcluir')));
      setOcupado(false);
      setExcluirInsumo(false);
    }
  };

  const cartaoLote = (l: LoteInsumo) => {
    const sit = l.semLote ? 'ok' : situacaoLote(l.validade, hoje);
    return (
      <li key={l.id} className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
            {nomeLote(l)}
            {l.semLote && l.saldo < 0 && <Badge tone="error">{t('insumos.selo.falta')}</Badge>}
            {sit !== 'ok' && <Badge tone={TOM_SELO[sit]}>{t(`insumos.selo.${sit}`)}</Badge>}
          </p>
          <p className="num text-sm text-ink-muted">
            {l.semLote
              ? t('insumos.lote.faltaTexto')
              : [
                  l.validade ? t('insumos.lote.validade', { data: dataBR(l.validade, lang) }) : t('insumos.lote.semValidade'),
                  t('insumos.lote.custo', { custo: custoUnitario(l.custoUnitario, lang), un }),
                  l.fornecedor,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
          {!l.semLote && (
            <p className="num text-xs text-ink-muted">
              {t('insumos.lote.entrou', { qtd: quantidade(l.quantidadeInicial, un, lang), data: dataBR(l.criadoEm.slice(0, 10), lang) })}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <p className={l.saldo < 0 ? 'num font-semibold text-status-error' : 'num font-semibold text-ink'}>
            {quantidade(l.saldo, un, lang)}
          </p>
          <div className="flex gap-1">
            <Button size="sm" variant="text" leftIcon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setAjuste(l)}>
              {t('insumos.ajustar')}
            </Button>
            {!l.semLote && !loteUsado(l) && (
              <Button
                size="sm"
                variant="text"
                className="text-status-error"
                aria-label={t('insumos.entrada.excluir')}
                onClick={() => setExcluirLote(l)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate(`${base}/insumos`)}
        title={insumo.nome}
        actions={
          <Button
            variant="outline"
            leftIcon={<Lapis />}
            onClick={() => navigate(`${base}/insumos/${insumo.id}/editar`)}
            aria-label={t('insumos.editar')}
          >
            <span className="hidden sm:inline">{t('insumos.editar')}</span>
          </Button>
        }
      />

      <div className="flex flex-col gap-6">
        <section className="rounded-2xl bg-bg-card p-4 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            {!insumo.ativo && <Badge tone="neutral">{t('insumos.inativo')}</Badge>}
            {selos.map((s) => (
              <Badge key={s} tone={TOM_SELO[s]}>
                {t(`insumos.selo.${s}`)}
              </Badge>
            ))}
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="eyebrow-sm">{t('insumos.saldo')}</dt>
              <dd className={saldo < 0 ? 'num font-display text-xl font-bold text-status-error' : 'num font-display text-xl font-bold text-primary'}>
                {quantidade(saldo, un, lang)}
              </dd>
            </div>
            <div>
              <dt className="eyebrow-sm">{t('insumos.minimo')}</dt>
              <dd className="num font-display text-xl font-bold text-primary">{quantidade(insumo.estoqueMinimo, un, lang)}</dd>
            </div>
            <div>
              <dt className="eyebrow-sm">{t('insumos.custoUn')}</dt>
              <dd className="num font-display text-xl font-bold text-primary">{custoUnitario(resumo?.custoAtual ?? 0, lang)}</dd>
            </div>
          </dl>
          {insumo.embalagem && (
            <p className="mt-2 text-sm text-ink-muted">
              {t('insumos.embalagemDe', { embalagem: insumo.embalagem, conteudo: quantidade(insumo.conteudoEmbalagem, un, lang) })}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-divider pt-4">
            <Button leftIcon={<PackagePlus className="h-4 w-4" />} onClick={() => setEntrada(true)}>
              {t('insumos.entrada.titulo')}
            </Button>
            {movimentos.length === 0 && (
              <Button variant="text" className="text-status-error" leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => setExcluirInsumo(true)}>
                {t('insumos.excluir')}
              </Button>
            )}
          </div>
        </section>

        <section>
          <h2 className="mb-3 font-display text-xl font-bold text-primary">{t('insumos.lotes')}</h2>
          <div className="rounded-2xl bg-bg-card p-4 shadow-card">
            {comSaldo.length === 0 ? (
              <p className="py-4 text-center text-sm text-ink-muted">{t('insumos.semLotes')}</p>
            ) : (
              <ul className="divide-y divide-divider">{comSaldo.map(cartaoLote)}</ul>
            )}
            {vazios.length > 0 && (
              <div className="mt-3 border-t border-divider pt-3">
                <Button size="sm" variant="text" onClick={() => setVerVazios((v) => !v)} aria-expanded={verVazios}>
                  {t(verVazios ? 'insumos.esconderVazios' : 'insumos.verVazios', { n: vazios.length })}
                </Button>
                {verVazios && <ul className="mt-2 divide-y divide-divider">{vazios.map(cartaoLote)}</ul>}
              </div>
            )}
          </div>
        </section>

        <section>
          <h2 className="mb-3 font-display text-xl font-bold text-primary">{t('insumos.historico')}</h2>
          <div className="rounded-2xl bg-bg-card p-4 shadow-card">
            {movimentos.length === 0 ? (
              <p className="py-4 text-center text-sm text-ink-muted">{t('insumos.semMovimentos')}</p>
            ) : (
              <ul className="divide-y divide-divider">
                {movimentos.map((m) => (
                  <LinhaMovimento key={m.id} m={m} un={un} nomeLote={nomeLote(m)} />
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {entrada && (
        <EntradaInsumoModal
          insumo={insumo}
          falta={falta}
          onFechar={() => setEntrada(false)}
          onSalvo={() => {
            setEntrada(false);
            void recarregar();
          }}
        />
      )}
      {ajuste && (
        <AjusteInsumoModal
          insumo={insumo}
          lote={ajuste}
          onFechar={() => setAjuste(null)}
          onSalvo={() => {
            setAjuste(null);
            void recarregar();
          }}
        />
      )}
      <ConfirmDialog
        open={!!excluirLote}
        variant="danger"
        title={t('insumos.entrada.excluirTitulo')}
        message={t('insumos.entrada.excluirTexto', { lote: excluirLote ? nomeLote(excluirLote) : '' })}
        confirmLabel={t('insumos.entrada.excluir')}
        loading={ocupado}
        onConfirm={confirmarExcluirLote}
        onCancel={() => setExcluirLote(null)}
      />
      <ConfirmDialog
        open={excluirInsumo}
        variant="danger"
        title={t('insumos.excluirTitulo')}
        message={t('insumos.excluirTexto', { nome: insumo.nome })}
        confirmLabel={t('insumos.excluir')}
        loading={ocupado}
        onConfirm={confirmarExcluirInsumo}
        onCancel={() => setExcluirInsumo(false)}
      />
    </div>
  );
}

function LinhaMovimento({ m, un, nomeLote }: { m: MovimentoInsumo; un: string; nomeLote: string }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const detalhe = [
    nomeLote,
    m.servicoNome && m.dataAtendimento ? t('insumos.mov.atendimento', { servico: m.servicoNome, data: dataBR(m.dataAtendimento.slice(0, 10), lang) }) : null,
    m.motivo ? t(`insumos.motivo.${m.motivo}`) : null,
    m.observacao,
  ].filter(Boolean);
  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{t(`insumos.mov.${m.tipo}`)}</p>
        <p className="truncate text-sm text-ink-muted">{detalhe.join(' · ')}</p>
        <p className="num text-xs text-ink-muted">
          {dataHoraBR(m.criadoEm)}
          {m.criadoPorNome && ` · ${m.criadoPorNome}`}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className={m.quantidade < 0 ? 'num font-semibold text-ink' : 'num font-semibold text-primary'}>
          {m.quantidade > 0 ? '+' : ''}
          {quantidade(m.quantidade, un, lang)}
        </p>
        {m.custoUnitario > 0 && <p className="num text-xs text-ink-muted">{moeda(Math.abs(m.quantidade) * m.custoUnitario)}</p>}
      </div>
    </li>
  );
}
