// Montar ou editar o orçamento (rascunho). Itens do catálogo (serviço com as
// sessões, pacote ou produto) com o preço de hoje, que pode ser trocado;
// desconto geral em R$ ou %, validade (15 dias por padrão), sinal opcional e
// os textos. O total aqui é uma prévia: o banco recalcula ao salvar. Abre do
// menu Orçamentos ou da ficha da cliente (?cliente=<id>).
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CalendarDays, Minus, Plus, Save, Trash2 } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { orcamentosRepo } from '@/repositories/orcamentos';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { productsRepo } from '@/repositories/products';
import { professionalsRepo } from '@/repositories/professionals';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Button } from '@/components/ui/Button';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { LockedCard } from '@/features/flags/FeatureGate';
import { useFeature } from '@/features/flags/useFeature';
import { planErrorMessage } from '@/features/flags/planErrors';
import { hojeLocal } from '@/features/financeiro/despesas';
import { CatalogoModal, type ItemCatalogo, type ModoCatalogo } from '@/features/orcamentos/CatalogoModal';
import { EscolherCliente, type ClienteEscolhida } from '@/features/orcamentos/EscolherCliente';
import { IconeItem, rotuloQuantidade } from '@/features/orcamentos/ItensOrcamento';
import {
  QUANTIDADE_MAX,
  TEXTO_MAX,
  VALIDADE_MAX_DIAS,
  VALIDADE_PADRAO_DIAS,
  calcularTotais,
  somarDias,
  tituloItens,
  validarRascunho,
  valorSinal,
  type DescontoTipo,
  type ErrosRascunho,
  type ItemRascunho,
} from '@/features/orcamentos/orcamentos';
import { cn } from '@/lib/cn';
import { humanizeError } from '@/lib/errors';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { focarPrimeiroErro } from '@/lib/focarErro';
import { CuidarDoRascunho } from '@/components/common/CuidarDoRascunho';
import { FalhaAoCarregar } from '@/lib/falhaAoCarregar';
import { useRascunho } from '@/hooks/useRascunho';

const Adicionar = iconeSistema('adicionar');

let seq = 0;
const novaChave = () => `i${++seq}`;

export default function AdminOrcamentoFormPage() {
  const navigate = useNavigate();
  const { pathname, state } = useLocation() as { pathname: string; state: { clienteNome?: string } | null };
  const base = pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const t = useT();
  const qc = useQueryClient();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const isAdmin = useAuth((s) => s.isAdmin)() && base === '/admin';
  const { enabled: temRecurso, loading: carregandoPlano, falha: falhaDoPlano } = useFeature('pacotes_produtos');
  const hoje = hojeLocal();
  const cId = clinicaAtivaId as string;

  const clienteDaFicha = params.get('cliente');
  const [cliente, setCliente] = useState<ClienteEscolhida | null>(
    clienteDaFicha && state?.clienteNome ? { id: clienteDaFicha, nome: state.clienteNome } : null,
  );
  const [profissionalId, setProfissionalId] = useState<string>('');
  const [itens, setItens] = useState<ItemRascunho[]>([]);
  const [descontoTipo, setDescontoTipo] = useState<DescontoTipo | null>(null);
  const [descontoValor, setDescontoValor] = useState<number | null>(null);
  const [validade, setValidade] = useState(somarDias(hoje, VALIDADE_PADRAO_DIAS));
  const [sinal, setSinal] = useState<number | null>(null);
  const [observacoes, setObservacoes] = useState('');
  const [notaInterna, setNotaInterna] = useState('');
  const [erros, setErros] = useState<ErrosRascunho>({});
  // Catálogo aberto: "Adicionar procedimentos" (serviços e pacotes) ou "Adicionar produtos".
  const [catalogo, setCatalogo] = useState<ModoCatalogo | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [carregado, setCarregado] = useState(!id);

  // Editando: carrega o rascunho.
  const { data: existente, isLoading: carregandoOrc } = useQuery({
    queryKey: ['orcamentos', 'detalhe', id],
    enabled: !!id,
    queryFn: () => orcamentosRepo.obter(id as string),
  });
  useEffect(() => {
    if (!existente || carregado) return;
    setCliente({ id: existente.clienteId, nome: existente.clienteNome });
    setProfissionalId(existente.profissionalId ?? '');
    setItens(
      existente.itens
        .filter((i) => i.refId)
        .map((i) => ({
          chave: novaChave(),
          tipo: i.tipo,
          refId: i.refId as string,
          nome: i.nome,
          quantidade: i.quantidade,
          valorUnitario: i.valorUnitario,
          sessoesPorUnidade:
            i.tipo === 'pacote' ? Math.round(i.servicos.reduce((n, s) => n + s.sessoes, 0) / i.quantidade) : 1,
        })),
    );
    setDescontoTipo(existente.descontoTipo);
    setDescontoValor(existente.descontoTipo ? existente.descontoValor : null);
    setValidade(existente.validade < hoje ? somarDias(hoje, VALIDADE_PADRAO_DIAS) : existente.validade);
    setSinal(existente.sinalPercentual);
    setObservacoes(existente.observacoes ?? '');
    setNotaInterna(existente.notaInterna ?? '');
    setCarregado(true);
  }, [existente, carregado, hoje]);

  const valorAtual = {
    cliente,
    profissionalId,
    // A chave só serve à lista na tela e muda a cada abertura.
    itens: itens.map((i) => ({ ...i, chave: '' })),
    descontoTipo,
    descontoValor,
    validade,
    sinal,
    observacoes,
    notaInterna,
  };
  const [salvo, setSalvo] = useState(id ? null : valorAtual);
  // Editando: o ponto de partida é o que acabou de entrar no formulário.
  if (carregado && !salvo) setSalvo(valorAtual);
  const rascunho = useRascunho({
    tela: salvo && temRecurso ? `orcamento:${id ?? `novo:${clienteDaFicha ?? ''}`}` : null,
    base: salvo ?? valorAtual,
    valor: valorAtual,
    aplicar: (v) => {
      setCliente(v.cliente);
      setProfissionalId(v.profissionalId);
      setItens(v.itens.map((i) => ({ ...i, chave: novaChave() })));
      setDescontoTipo(v.descontoTipo);
      setDescontoValor(v.descontoValor);
      setValidade(v.validade);
      setSinal(v.sinal);
      setObservacoes(v.observacoes);
      setNotaInterna(v.notaInterna);
    },
  });

  const { data: servicos = [] } = useQuery({
    queryKey: ['orcamentos', 'catalogo', 'servicos', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => servicesRepo.listActive(cId),
  });
  const { data: pacotes = [] } = useQuery({
    queryKey: ['orcamentos', 'catalogo', 'pacotes', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => packagesRepo.listTemplates(cId, true),
  });
  const { data: produtos = [] } = useQuery({
    queryKey: ['orcamentos', 'catalogo', 'produtos', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => productsRepo.list(cId, true),
  });
  const { data: equipe = [] } = useQuery({
    queryKey: ['orcamentos', 'equipe', clinicaAtivaId],
    enabled: !!clinicaAtivaId && isAdmin,
    queryFn: () => professionalsRepo.list(cId, false),
  });

  const totais = useMemo(() => calcularTotais(itens, descontoTipo, descontoValor), [itens, descontoTipo, descontoValor]);
  const sinalValor = valorSinal(totais.total, sinal);
  const limparErro = (k: keyof ErrosRascunho) => erros[k] && setErros((e) => ({ ...e, [k]: undefined }));

  const adicionar = (item: ItemCatalogo) => {
    setItens((l) => [...l, { ...item, chave: novaChave(), quantidade: 1 }]);
    setCatalogo(null);
    limparErro('itens');
  };
  const mudarItem = (chave: string, mudanca: Partial<ItemRascunho>) => {
    setItens((l) => l.map((i) => (i.chave === chave ? { ...i, ...mudanca } : i)));
    limparErro('itens');
  };
  const removerItem = (chave: string) => setItens((l) => l.filter((i) => i.chave !== chave));

  const salvar = async () => {
    const r = {
      clienteId: cliente?.id ?? null,
      itens,
      descontoTipo,
      descontoValor,
      validade,
      sinalPercentual: sinal,
      observacoes,
      notaInterna,
    };
    const e = validarRascunho(r, hoje);
    setErros(e);
    if (Object.values(e).some(Boolean)) {
      toast.error(t('orcamento.erroConfira'));
      focarPrimeiroErro();
      return;
    }
    setSalvando(true);
    try {
      const novoId = await orcamentosRepo.salvar({
        id: id ?? null,
        clinicaId: cId,
        clienteId: cliente?.id as string,
        profissionalId: isAdmin ? profissionalId || userId : null,
        itens,
        descontoTipo,
        descontoValor,
        validade,
        sinalPercentual: sinal,
        observacoes,
        notaInterna,
      });
      rascunho.concluir();
      toast.success(t('orcamento.salvo'));
      await qc.invalidateQueries({ queryKey: ['orcamentos'] });
      navigate(`${base}/orcamentos/${novoId}`, { replace: !!id });
    } catch (err) {
      toast.error(planErrorMessage(err) ?? humanizeError(err));
    } finally {
      setSalvando(false);
    }
  };

  const voltar = () => navigate(id ? `${base}/orcamentos/${id}` : clienteDaFicha ? `${base}/clientes/${clienteDaFicha}` : `${base}/orcamentos`);
  const titulo = id ? t('orcamento.editar') : t('orcamento.novo');

  if (carregandoPlano || (id && (carregandoOrc || !carregado && !!existente))) return <Loading variant="detalhe" linhas={4} />;
  // Plano que não carregou não é plano sem o recurso: aviso com "Tentar de novo".
  if (falhaDoPlano) throw new FalhaAoCarregar(falhaDoPlano);
  if (!temRecurso) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={voltar} title={titulo} />
        <LockedCard />
      </div>
    );
  }
  if (id && (!existente || existente.status !== 'rascunho')) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={voltar} title={titulo} />
        <EmptyState title={existente ? t('orcamento.soRascunho') : t('orcamento.naoEncontrado')} />
      </div>
    );
  }

  const tiposDesconto: { id: DescontoTipo | null; label: string }[] = [
    { id: null, label: t('orcamento.semDesconto') },
    { id: 'valor', label: t('orcamento.descontoReais') },
    { id: 'percentual', label: t('orcamento.descontoPorcento') },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={voltar} title={titulo} />
      <CuidarDoRascunho rascunho={rascunho} />

      <div className="flex flex-col gap-8">
        <section>
          <p className="eyebrow">{t('orcamento.paraQuemEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('orcamento.paraQuem')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <EscolherCliente
              clinicaId={cId}
              valor={cliente}
              travada={!!id}
              onChange={(c) => {
                setCliente(c);
                limparErro('cliente');
              }}
              erro={erros.cliente ? t(erros.cliente) : undefined}
            />
            {isAdmin && (
              <div>
                <label className="label" htmlFor="orcamento-responsavel">{t('orcamento.responsavel')}</label>
                <select
                  id="orcamento-responsavel"
                  className="input-field"
                  value={profissionalId || userId || ''}
                  onChange={(e) => setProfissionalId(e.target.value)}
                >
                  {!equipe.some((p) => p.id === userId) && userId && <option value={userId}>{t('orcamento.eu')}</option>}
                  {equipe.map((p) => (
                    <option key={p.id} value={p.id}>{p.nomeCompleto}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </section>

        <section>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <p className="eyebrow">{t('orcamento.itensEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t(tituloItens(itens))}</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button leftIcon={<Adicionar />} onClick={() => setCatalogo('procedimentos')}>
                {t('orcamento.adicionarItem')}
              </Button>
              <Button leftIcon={<Adicionar />} onClick={() => setCatalogo('produtos')}>
                {t('orcamento.adicionarProdutos')}
              </Button>
            </div>
          </div>
          <div className="rounded-2xl bg-bg-card p-4 shadow-card">
            {itens.length === 0 ? (
              <p className="py-4 text-center text-sm text-ink-muted">{t('orcamento.semItens')}</p>
            ) : (
              <ul className="divide-y divide-divider">
                {itens.map((i) => (
                  <li key={i.chave} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-3">
                      <IconeItem tipo={i.tipo} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-ink">{i.nome}</p>
                        <p className="text-sm text-ink-muted">{t(`orcamento.tipo.${i.tipo}`)}</p>
                      </div>
                      <button
                        type="button"
                        className="icon-btn press"
                        aria-label={t('orcamento.removerItem', { nome: i.nome })}
                        onClick={() => removerItem(i.chave)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 items-end gap-3">
                      <div>
                        <p className="label">{i.tipo === 'servico' ? t('orcamento.sessoes') : t('orcamento.quantidade')}</p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="icon-btn press"
                            aria-label={t('orcamento.menos', { nome: i.nome })}
                            disabled={i.quantidade <= 1}
                            onClick={() => mudarItem(i.chave, { quantidade: Math.max(1, i.quantidade - 1) })}
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="num min-w-8 text-center font-semibold text-ink" aria-live="polite">
                            {i.quantidade}
                          </span>
                          <button
                            type="button"
                            className="icon-btn press"
                            aria-label={t('orcamento.mais', { nome: i.nome })}
                            disabled={i.quantidade >= QUANTIDADE_MAX[i.tipo]}
                            onClick={() => mudarItem(i.chave, { quantidade: Math.min(QUANTIDADE_MAX[i.tipo], i.quantidade + 1) })}
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <MoneyInput
                        label={i.tipo === 'servico' ? t('orcamento.valorSessao') : t('orcamento.valorUnidade')}
                        aria-label={t('orcamento.valorDe', { nome: i.nome })}
                        value={i.valorUnitario}
                        onChange={(v) => mudarItem(i.chave, { valorUnitario: v ?? 0 })}
                      />
                    </div>
                    <p className="num flex justify-between text-sm text-ink-muted">
                      <span>
                        {i.tipo === 'pacote' && i.sessoesPorUnidade
                          ? rotuloQuantidade(t, 'servico', i.sessoesPorUnidade * i.quantidade)
                          : rotuloQuantidade(t, i.tipo, i.quantidade)}
                      </span>
                      <span className="font-semibold text-ink">{moeda(i.quantidade * i.valorUnitario)}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {erros.itens && <p data-erro className="mt-2 text-sm text-status-error">{t(erros.itens)}</p>}
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('orcamento.condicoesEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('orcamento.condicoes')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <div>
              <p className="label">{t('orcamento.desconto')}</p>
              <GrupoDeslizante valor={descontoTipo} className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('orcamento.desconto')}>
                {tiposDesconto.map((d) => (
                  <button
                    key={d.id ?? 'nenhum'}
                    type="button"
                    role="radio"
                    aria-checked={descontoTipo === d.id}
                    onClick={() => {
                      setDescontoTipo(d.id);
                      setDescontoValor(null);
                      limparErro('desconto');
                    }}
                    className={cn(
                      'press h-10 rounded-full border px-4 text-sm font-semibold transition-colors',
                      descontoTipo === d.id ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink hover:border-primary/40',
                    )}
                  >
                    <span className="relative">{d.label}</span>
                  </button>
                ))}
              </GrupoDeslizante>
              {descontoTipo === 'valor' && (
                <div className="mt-3">
                  <MoneyInput
                    aria-label={t('orcamento.descontoReais')}
                    value={descontoValor}
                    error={erros.desconto ? t(erros.desconto) : undefined}
                    onChange={(v) => {
                      setDescontoValor(v);
                      limparErro('desconto');
                    }}
                  />
                </div>
              )}
              {descontoTipo === 'percentual' && (
                <div className="mt-3">
                  <Input
                    aria-label={t('orcamento.descontoPorcento')}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    step="0.5"
                    className="num"
                    value={descontoValor ?? ''}
                    rightIcon={<span className="text-sm">%</span>}
                    error={erros.desconto ? t(erros.desconto) : undefined}
                    onChange={(e) => {
                      setDescontoValor(e.target.value === '' ? null : Number(e.target.value));
                      limparErro('desconto');
                    }}
                  />
                </div>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={t('orcamento.validoAte')}
                type="date"
                min={hoje}
                max={somarDias(hoje, VALIDADE_MAX_DIAS)}
                value={validade}
                leftIcon={<CalendarDays className="h-4 w-4" />}
                error={erros.validade ? t(erros.validade, { max: VALIDADE_MAX_DIAS }) : undefined}
                onChange={(e) => {
                  setValidade(e.target.value);
                  limparErro('validade');
                }}
              />
              <Input
                label={t('orcamento.sinal')}
                type="number"
                inputMode="numeric"
                min={1}
                max={100}
                step={1}
                className="num"
                value={sinal ?? ''}
                rightIcon={<span className="text-sm">%</span>}
                hint={sinalValor != null ? t('orcamento.sinalValor', { valor: moeda(sinalValor) }) : t('orcamento.sinalDica')}
                error={erros.sinal ? t(erros.sinal) : undefined}
                onChange={(e) => {
                  setSinal(e.target.value === '' ? null : Math.trunc(Number(e.target.value)));
                  limparErro('sinal');
                }}
              />
            </div>
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('orcamento.textosEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('orcamento.textos')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <div>
              <label className="label" htmlFor="orcamento-obs">
                {t('orcamento.observacoes')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </label>
              <textarea
                id="orcamento-obs"
                rows={4}
                maxLength={TEXTO_MAX}
                className="input-field resize-none"
                placeholder={t('orcamento.observacoesDica')}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="orcamento-nota">
                {t('orcamento.notaInterna')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </label>
              <textarea
                id="orcamento-nota"
                rows={3}
                maxLength={TEXTO_MAX}
                className="input-field resize-none"
                value={notaInterna}
                onChange={(e) => setNotaInterna(e.target.value)}
              />
              <p className="mt-1 text-xs text-ink-muted">{t('orcamento.notaInternaDica')}</p>
            </div>
            {erros.textos && <p data-erro className="text-sm text-status-error">{t(erros.textos)}</p>}
          </div>
        </section>

        <section aria-label={t('orcamento.resumo')} className="rounded-2xl bg-bg-card p-4 shadow-card">
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between gap-3 text-ink-muted">
              <dt>{t('orcamento.subtotal')}</dt>
              <dd className="num">{moeda(totais.subtotal)}</dd>
            </div>
            {totais.desconto > 0 && (
              <div className="flex justify-between gap-3 text-ink-muted">
                <dt>{t('orcamento.desconto')}</dt>
                <dd className="num">- {moeda(totais.desconto)}</dd>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-3 pt-1">
              <dt className="font-semibold text-ink">{t('orcamento.total')}</dt>
              <dd className="num font-display text-2xl font-bold text-primary" data-testid="total">{moeda(totais.total)}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-ink-muted">{t('orcamento.previaDica')}</p>
        </section>

        <StickyActionBar>
          <Button variant="cancel" onClick={voltar} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={salvar} loading={salvando} leftIcon={<Save className="h-4 w-4" />}>
            {t('orcamento.salvarRascunho')}
          </Button>
        </StickyActionBar>
      </div>

      <CatalogoModal
        key={catalogo ?? 'fechado'}
        open={catalogo != null}
        modo={catalogo ?? 'procedimentos'}
        onClose={() => setCatalogo(null)}
        onEscolher={adicionar}
        servicos={servicos}
        pacotes={pacotes}
        produtos={produtos}
      />
    </div>
  );
}
