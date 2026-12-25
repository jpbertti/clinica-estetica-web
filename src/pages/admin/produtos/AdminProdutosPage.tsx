import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AlertTriangle, CalendarDays, Minus, Plus, Search, ShoppingBag, Trash2, UserRound } from 'lucide-react';
import { productsRepo } from '@/repositories/products';
import { caixaRepo } from '@/repositories/caixa';
import { professionalsRepo } from '@/repositories/professionals';
import { useAuth } from '@/stores/auth';
import { isProductPromo, precoVigenteProduto, type ProductModel, type ProfessionalModel, type ProfileModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Card } from '@/components/ui/Card';
import { Tabs } from '@/components/ui/Tabs';
import { FiltroChips, ItemCard, ItemDado, ItemGrid, ItemMiniatura } from '@/components/common/ItemCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { ClientPickerModal } from '@/components/dialogs/ClientPickerModal';
import { moeda, dataBR } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import type { MovimentoProduto } from '@/repositories/products';
import { useEvento } from '@/hooks/useEvento';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const VazioMovimentos = iconeSistema('vazio-movimentos');
const VazioProdutos = iconeSistema('vazio-produtos');
const CaixaFechado = iconeSistema('caixa-fechado');
const VendaProdutos = iconeSistema('venda-produtos');
const Produtos = iconeSistema('produtos');
const Historico = iconeSistema('historico');

type Tab = 'estoque' | 'historico';

const EMPTY_PRODUCTS: ProductModel[] = [];
const EMPTY_MOVEMENTS: MovimentoProduto[] = [];
const LIMITE_HIST = 50;

export default function AdminProdutosPage() {
  const navigate = useNavigate();
  // Profissional (com permissão) só VENDE; gestão de estoque fica oculta.
  const isProf = useLocation().pathname.startsWith('/profissional');
  const t = useT();
  const profBack = useProfBack();
  const { userId, clinicaAtivaId } = useAuth();
  void userId;
  const [tab, setTab] = useState<Tab>('estoque');
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'todos' | 'ativo' | 'inativo' | 'vencimento'>('todos');
  const [sellTarget, setSellTarget] = useState<ProductModel | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductModel | null>(null);
  const [closedCaixaOpen, setClosedCaixaOpen] = useState(false);
  const [pickProductOpen, setPickProductOpen] = useState(false);
  const [pickSearch, setPickSearch] = useState('');

  const { data: products = EMPTY_PRODUCTS, isLoading: loading, refetch } = useQuery({
    queryKey: ['admin', 'produtos', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => productsRepo.list(clinicaAtivaId as string, false),
  });
  // Histórico em páginas de 50: a lista de vendas só cresce (item 23).
  const [limiteHist, setLimiteHist] = useState(LIMITE_HIST);
  const hist = useQuery({
    queryKey: ['admin', 'produtos', 'vendas', clinicaAtivaId, limiteHist],
    enabled: !!clinicaAtivaId && tab === 'historico',
    queryFn: () => productsRepo.listMovements(clinicaAtivaId as string, { tipo: 'todos', limite: limiteHist }),
    placeholderData: keepPreviousData,
  });
  const movements = hist.data ?? EMPTY_MOVEMENTS;
  const load = async () => { await Promise.all([refetch(), hist.refetch()]); };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    return products.filter((p) => {
      if (q && !p.nome.toLowerCase().includes(q)) return false;
      if (activeFilter === 'ativo' && !p.ativo) return false;
      if (activeFilter === 'inativo' && p.ativo) return false;
      if (activeFilter === 'vencimento') {
        if (!p.dataVencimento) return false;
        const diff = new Date(p.dataVencimento).getTime() - now;
        if (diff > 30 * 24 * 60 * 60 * 1000) return false;
      }
      return true;
    });
  }, [products, search, activeFilter]);

  const stats = useMemo(() => {
    let totalItens = 0;
    let totalValor = 0;
    for (const p of products) {
      totalItens += p.estoqueAtual;
      totalValor += p.estoqueAtual * p.precoVenda;
    }
    return { totalItens, totalValor };
  }, [products]);

  const onSellRequest = async (prod: ProductModel) => {
    if (!clinicaAtivaId) return;
    try {
      const caixa = await caixaRepo.current(clinicaAtivaId);
      if (!caixa) {
        setClosedCaixaOpen(true);
        return;
      }
      setSellTarget(prod);
    } catch (e) {
      toast.error(humanizeError(e, t('produtos.checkCashError')));
    }
  };

  const onDelete = async () => {
    if (!deleteTarget) return;
    try {
      await productsRepo.remove(deleteTarget.id);
      toast.success(t('produtos.removed'));
      setDeleteTarget(null);
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('produtos.removeError')));
    }
  };

  const novo = () => navigate('/admin/produtos/novo');
  const filtros: { key: typeof activeFilter; label: string }[] = [
    { key: 'todos', label: t('comum.todos') },
    { key: 'ativo', label: t('appCliente.active') },
    { key: 'inativo', label: t('appCliente.inactive') },
    { key: 'vencimento', label: t('produtos.expiringSoon') },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack}
        title={t('navegacao.produtos')}
        actions={
          <div className="flex items-center gap-2">
            {/* Celular: só ícone, para caber na linha do título */}
            <Button
              variant="outline"
              leftIcon={<VendaProdutos className="h-4 w-4" />}
              onClick={() => setPickProductOpen(true)}
              aria-label={t('produtos.registerSale')}
            >
              <span className="hidden sm:inline">{t('produtos.registerSale')}</span>
            </Button>
            {!isProf && (
              <>
                <Button leftIcon={<Adicionar />} onClick={novo} className="sm:hidden" aria-label={t('produtos.new')}>
                  <span className="sr-only">{t('produtos.new')}</span>
                </Button>
                <Button leftIcon={<Adicionar />} onClick={novo} className="hidden sm:inline-flex">
                  {t('produtos.new')}
                </Button>
              </>
            )}
          </div>
        }
      />

      <Tabs
        className="mb-8"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'estoque', label: t('produtos.tabStock'), icon: <Produtos className="h-4 w-4" /> },
          { id: 'historico', label: t('produtos.tabHistory'), icon: <Historico className="h-4 w-4" /> },
        ]}
      />

      {tab === 'estoque' && (
        <>
          {/* Resumo do estoque: dois quadrados, o título em cima e o valor embaixo */}
          <div className="mb-8 grid grid-cols-2 gap-3 md:max-w-md">
            <div className="flex min-h-28 flex-col justify-between rounded-2xl bg-bg-card p-4 shadow-card">
              <p className="meta-label">{t('produtos.itemsInStock')}</p>
              <p className="num mt-2 text-2xl font-bold text-ink">{stats.totalItens}</p>
            </div>
            <div className="flex min-h-28 flex-col justify-between rounded-2xl bg-bg-card p-4 shadow-card">
              <p className="meta-label">{t('produtos.totalValueLabel')}</p>
              <p className="num mt-2 text-2xl font-bold text-ink">{moeda(stats.totalValor)}</p>
            </div>
          </div>

          <div className="mb-8 flex flex-col gap-4">
            <CampoBusca
              placeholder={t('produtos.searchProduct')}
              value={search}
              onChange={setSearch}
              aria-label={t('produtos.searchProduct')}
            />
            <FiltroChips opcoes={filtros} valor={activeFilter} onChange={setActiveFilter} />
          </div>

          {loading ? (
            <Loading />
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              icon={<VazioProdutos />}
              title={t('produtos.none')}
              action={
                isProf ? undefined : (
                  <Button leftIcon={<Adicionar />} onClick={novo}>
                    {t('appCliente.register')}
                  </Button>
                )
              }
            />
          ) : (
            <section>
              <p className="eyebrow">{filtros.find((f) => f.key === activeFilter)!.label}</p>
              <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">
                {filteredProducts.length === 1 ? t('produtos.countOne') : t('produtos.countMany', { n: filteredProducts.length })}
              </h2>
              <ItemGrid>
                {filteredProducts.map((p) => {
                  const lowStock = p.estoqueAtual <= p.estoqueMinimo && p.estoqueAtual > 0;
                  const empty = p.estoqueAtual === 0;
                  const venc = p.dataVencimento ? new Date(p.dataVencimento).getTime() - Date.now() : null;
                  const proxVenc = venc !== null && venc < 30 * 24 * 60 * 60 * 1000;
                  return (
                    <ItemCard
                      key={p.id}
                      onAbrir={isProf ? undefined : () => navigate('/admin/produtos/editar', { state: { product: p } })}
                      apagado={!p.ativo}
                      midia={<ItemMiniatura src={p.imagemUrl} icone={<Produtos />} />}
                      titulo={p.nome}
                      selos={!p.ativo && <Badge tone="neutral">{t('appCliente.badgeInactive')}</Badge>}
                      menu={
                        !isProf && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="icon-btn hover:!bg-status-error-light hover:text-status-error"
                            aria-label={t('comum.remover')}
                            title={t('comum.remover')}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )
                      }
                      rodape={
                        <>
                          <div className="flex min-w-0 gap-6">
                            <ItemDado
                              rotulo={isProductPromo(p) ? t('produtos.promoPrice') : t('produtos.price')}
                              valor={<PrecoProduto p={p} />}
                            />
                            <ItemDado
                              rotulo={t('produtos.stock')}
                              valor={t('produtos.units', { n: p.estoqueAtual })}
                              tom={empty ? 'erro' : lowStock ? 'alerta' : undefined}
                            />
                          </div>
                          <div className="relative z-10">
                            <Button
                              size="sm"
                              variant="outline"
                              leftIcon={<VendaProdutos className="h-4 w-4" />}
                              disabled={empty || !p.ativo}
                              onClick={() => onSellRequest(p)}
                            >
                              {t('produtos.sell')}
                            </Button>
                          </div>
                        </>
                      }
                    >
                      {proxVenc ? (
                        <p className="inline-flex items-center gap-1 font-semibold text-status-warning">
                          <AlertTriangle className="h-4 w-4" />
                          {t('produtos.expires')} <span className="num">{dataBR(p.dataVencimento)}</span>
                        </p>
                      ) : p.dataVencimento ? (
                        <p>
                          {t('produtos.expiresOn')} <span className="num">{dataBR(p.dataVencimento)}</span>
                        </p>
                      ) : (
                        <p>{t('produtos.noExpiry')}</p>
                      )}
                    </ItemCard>
                  );
                })}
              </ItemGrid>
            </section>
          )}
        </>
      )}

      {tab === 'historico' && (
        <HistoryView
          movements={movements}
          loading={hist.isLoading}
          temMais={movements.length >= limiteHist}
          carregandoMais={hist.isFetching && !hist.isLoading}
          onMais={() => setLimiteHist((n) => n + LIMITE_HIST)}
        />
      )}

      {/* Seletor de produto para a venda global */}
      <Modal
        open={pickProductOpen}
        onClose={() => { setPickProductOpen(false); setPickSearch(''); }}
        title={t('produtos.registerSale')}
        subtitle={t('produtos.chooseProduct')}
        icon={<VendaProdutos />}
        size="md"
      >
        <div className="space-y-3">
          <CampoBusca
            placeholder={t('produtos.searchProduct')}
            value={pickSearch}
            onChange={setPickSearch}
            autoFocus
          />
          <div className="max-h-[55dvh] space-y-2 overflow-y-auto">
            {products
              .filter((p) => p.ativo && p.estoqueAtual > 0)
              .filter((p) => p.nome.toLowerCase().includes(pickSearch.trim().toLowerCase()))
              .map((p) => (
                <button type="button"
                  key={p.id}
                  onClick={() => { setPickProductOpen(false); setPickSearch(''); onSellRequest(p); }}
                  className="flex w-full items-center gap-3 rounded-xl border border-divider p-3 text-left transition-colors hover:border-primary hover:bg-primary-50"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-soft-green">
                    {p.imagemUrl ? (
                      <img loading="lazy" decoding="async" src={p.imagemUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Produtos className="h-5 w-5 text-primary" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-primary">{p.nome}</p>
                    <p className="text-xs text-ink-muted">{p.estoqueAtual} {t('produtos.inStock')} · {moeda(precoVigenteProduto(p))}</p>
                  </span>
                </button>
              ))}
            {products.filter((p) => p.ativo && p.estoqueAtual > 0).length === 0 && (
              <EmptyState variant="compact" icon={<VazioProdutos />} title={t('produtos.noStockAvailable')} />
            )}
          </div>
        </div>
      </Modal>

      <SellProductModal
        product={sellTarget}
        onClose={() => setSellTarget(null)}
        onSold={async () => {
          setSellTarget(null);
          await load();
        }}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        title={t('produtos.removeTitle')}
        message={`${t('servicos.removeMsgA')} "${deleteTarget?.nome}"? ${t('profissional.config.cannotUndo')}`}
        variant="danger"
        confirmLabel={t('comum.remover')}
        onConfirm={onDelete}
        onCancel={() => setDeleteTarget(null)}
      />
      <Modal
        open={closedCaixaOpen}
        onClose={() => setClosedCaixaOpen(false)}
        title={t('agenda.caixaClosedTitle')}
        icon={<CaixaFechado />}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => setClosedCaixaOpen(false)}>{t('comum.fechar')}</Button>
            <Button onClick={() => navigate(isProf ? '/profissional/caixa' : '/admin/caixa')}>{t('agenda.openCash')}</Button>
          </div>
        }
      >
        <p className="text-sm">{t('produtos.caixaClosedBody')}</p>
      </Modal>
    </div>
  );
}

function HistoryView({
  movements,
  loading,
  temMais,
  carregandoMais,
  onMais,
}: {
  movements: MovimentoProduto[];
  loading: boolean;
  temMais: boolean;
  carregandoMais: boolean;
  onMais: () => void;
}) {
  const t = useT();
  const grouped = useMemo(() => {
    const map = new Map<string, MovimentoProduto[]>();
    for (const m of movements) {
      const d = new Date(m.criado_em);
      const key = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(m);
    }
    return Array.from(map.entries());
  }, [movements]);

  if (loading) return <Loading />;
  if (movements.length === 0)
    return <EmptyState icon={<VazioMovimentos />} title={t('produtos.noMovements')} />;

  return (
    <div className="space-y-6">
      {grouped.map(([day, list]) => (
        <div key={day}>
          <p className="mb-2 font-display text-sm font-bold text-primary">
            <CalendarDays className="mr-1 inline h-4 w-4" /> {day}
          </p>
          <Card className="!p-0">
            <ul className="divide-y divide-divider">
              {list.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-soft-green">
                    {m.produtos?.imagem_url ? (
                      <img loading="lazy" decoding="async" src={m.produtos.imagem_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <ShoppingBag className="h-5 w-5 m-2 text-primary" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="truncate font-display text-base font-bold text-primary">
                      {m.produtos?.nome ?? t('comum.produto')}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {new Date(m.criado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      {m.cliente?.nome_completo ? ` · ${m.cliente.nome_completo}` : ''}
                    </p>
                  </div>
                  <Badge tone={Number(m.quantidade) >= 0 ? 'success' : 'warning'}>
                    {Number(m.quantidade) >= 0 ? '−' : '+'}
                    {Math.abs(Number(m.quantidade))}
                  </Badge>
                  <p className="font-bold text-accent">{moeda(Number(m.valor_total ?? 0))}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ))}
      {temMais && (
        <div className="flex justify-center">
          <Button variant="outline" loading={carregandoMais} onClick={onMais}>
            {t('comum.showMore')}
          </Button>
        </div>
      )}
    </div>
  );
}

function SellProductModal({
  product,
  onClose,
  onSold,
}: {
  product: ProductModel | null;
  onClose: () => void;
  onSold: () => void;
}) {
  const t = useT();
  const { userId, clinicaAtivaId } = useAuth();
  const [qty, setQty] = useState(1);
  const [forma, setForma] = useState('dinheiro');
  const [parcelas, setParcelas] = useState(1);
  const [clienteId, setClienteId] = useState('');
  const [clienteNome, setClienteNome] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [profissionalId, setProfissionalId] = useState('');
  const [profissionais, setProfissionais] = useState<ProfessionalModel[]>([]);
  const [saving, setSaving] = useState(false);

  const prepararVenda = useEvento(() => {
    if (!product || !clinicaAtivaId) return;
    setQty(1);
    setForma('dinheiro');
    setParcelas(1);
    setClienteId('');
    setClienteNome('');
    setProfissionalId(userId ?? '');
    // Inclui admins na lista de vendedores (excludeAdmins=false).
    professionalsRepo.list(clinicaAtivaId, false).then(setProfissionais).catch(() => {});
  });
  useEffect(() => prepararVenda(), [product?.id, userId, clinicaAtivaId, prepararVenda]);

  if (!product) return null;

  // O banco cobra o preço que estiver valendo (promoção ou normal).
  const precoUnit = precoVigenteProduto(product);
  const total = Number((qty * precoUnit).toFixed(2));
  const handleSave = async () => {
    if (qty <= 0 || qty > product.estoqueAtual) {
      toast.error(t('produtos.invalidQty'));
      return;
    }
    if (!clinicaAtivaId) return;
    setSaving(true);
    try {
      const caixa = await caixaRepo.current(clinicaAtivaId);
      if (!caixa) {
        toast.error(t('caixa.cashClosed'));
        return;
      }
      await productsRepo.registerSale({
        clinicaId: clinicaAtivaId,
        produtoId: product.id,
        quantidade: qty,
        valorUnitario: precoUnit,
        caixaId: caixa.id,
        clienteId: clienteId || null,
        profissionalId: profissionalId || null,
        formaPagamento: forma,
        parcelas: forma === 'cartao_credito' ? parcelas : 1,
      });
      toast.success(t('produtos.saleRegistered'));
      onSold();
    } catch (e) {
      toast.error(humanizeError(e, t('produtos.saleError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <Modal
      open={!!product}
      onClose={onClose}
      title={t('produtos.sellTitle')}
      subtitle={product.nome}
      icon={<VendaProdutos />}
      size="md"
      disableBackdropClose
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-ink-muted">{t('comum.total')}</p>
            <p className="num text-2xl font-bold text-primary">{moeda(total)}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="cancel" onClick={onClose} disabled={saving}>
              {t('comum.cancelar')}
            </Button>
            <Button onClick={handleSave} loading={saving}>
              {t('produtos.confirmSale')}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <button type="button"
            onClick={() => setQty((v) => Math.max(1, v - 1))}
            aria-label={t('produtos.menosUm')}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-divider bg-bg-card text-primary hover:bg-bg"
          >
            <Minus className="h-4 w-4" />
          </button>
          <input
            type="number"
            aria-label={t('comum.quantidade')}
            min={1}
            max={product.estoqueAtual}
            value={qty}
            onChange={(e) => setQty(Math.max(1, Math.min(product.estoqueAtual, Number(e.target.value) || 1)))}
            className="input-field !w-20 text-center"
          />
          <button type="button"
            onClick={() => setQty((v) => Math.min(product.estoqueAtual, v + 1))}
            aria-label={t('produtos.maisUm')}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-divider bg-bg-card text-primary hover:bg-bg"
          >
            <Plus className="h-4 w-4" />
          </button>
          <span className="ml-auto text-xs text-ink-muted">
            {product.estoqueAtual} {t('produtos.inStock')} · <PrecoProduto p={product} /> {t('produtos.eachUnit')}
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="venda-forma">{t('clienteDetalhe.paymentMethod')}</label>
            <select id="venda-forma" value={forma} onChange={(e) => setForma(e.target.value)} className="input-field">
              <option value="dinheiro">{t('formaPagamento.dinheiro')}</option>
              <option value="pix">{t('formaPagamento.pix')}</option>
              <option value="cartao_debito">{t('formaPagamento.cartao_debito')}</option>
              <option value="cartao_credito">{t('formaPagamento.cartao_credito')}</option>
              <option value="convenio">{t('formaPagamento.convenio')}</option>
            </select>
          </div>
          {forma === 'cartao_credito' && (
            <div>
              <label className="label" htmlFor="venda-parcelas">{t('produtos.installments')}</label>
              <select id="venda-parcelas" value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))} className="input-field">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}x {n > 1 ? `de ${moeda(total / n)}` : `de ${moeda(total)}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="label">{t('produtos.clientOptional')}</label>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="input-field flex items-center gap-2 text-left"
            >
              <UserRound className="h-4 w-4 shrink-0 text-ink-muted" />
              <span className={cn('flex-1 truncate', clienteNome ? 'text-ink' : 'text-ink-muted')}>
                {clienteNome || t('produtos.selectClient')}
              </span>
              <Search className="h-4 w-4 shrink-0 text-ink-muted" />
            </button>
          </div>
          <div className="md:col-span-2">
            <label className="label" htmlFor="venda-profissional">{t('produtos.sellerProfessional')}</label>
            <select
              id="venda-profissional"
              value={profissionalId}
              onChange={(e) => setProfissionalId(e.target.value)}
              className="input-field"
            >
              <option value="">{t('produtos.noSeller')}</option>
              {profissionais.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nomeCompleto}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </Modal>

    <ClientPickerModal
      open={pickerOpen}
      clinicaId={clinicaAtivaId}
      selectedId={clienteId || null}
      onClose={() => setPickerOpen(false)}
      onSelect={(c: ProfileModel | null) => {
        setClienteId(c?.id ?? '');
        setClienteNome(c?.nomeCompleto ?? '');
      }}
    />
    </>
  );
}

/** Preço que vale agora; em promoção, o normal aparece riscado ao lado. */
function PrecoProduto({ p }: { p: ProductModel }) {
  if (!isProductPromo(p)) return <>{moeda(p.precoVenda)}</>;
  return (
    <>
      <span className="text-primary">{moeda(precoVigenteProduto(p))}</span>{' '}
      <span className="font-normal text-ink-muted line-through">{moeda(p.precoVenda)}</span>
    </>
  );
}
