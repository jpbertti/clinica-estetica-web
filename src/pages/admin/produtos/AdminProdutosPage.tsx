import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  History,
  Lock,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  UserRound,
} from 'lucide-react';
import { productsRepo } from '@/repositories/products';
import { caixaRepo } from '@/repositories/caixa';
import { professionalsRepo } from '@/repositories/professionals';
import { useAuth } from '@/stores/auth';
import type { ProductModel, ProfessionalModel, ProfileModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { ClientPickerModal } from '@/components/dialogs/ClientPickerModal';
import { currency, dateBR } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

type Tab = 'estoque' | 'historico';

const EMPTY_PRODUCTS: ProductModel[] = [];
const EMPTY_MOVEMENTS: any[] = [];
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
    } catch (e: any) {
      toast.error(e?.message ?? t('prod.checkCashError'));
    }
  };

  const onDelete = async () => {
    if (!deleteTarget) return;
    try {
      await productsRepo.remove(deleteTarget.id);
      toast.success(t('prod.removed'));
      setDeleteTarget(null);
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('prod.removeError'));
    }
  };

  return (
    <div>
      <PageHeader
        back={profBack}
        title={t('nav.produtos')}
        subtitle={t('prod.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" leftIcon={<ShoppingBag className="h-4 w-4" />} onClick={() => setPickProductOpen(true)}>
              {t('prod.registerSale')}
            </Button>
            {!isProf && (
              <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/admin/produtos/novo')}>
                {t('prod.new')}
              </Button>
            )}
          </div>
        }
      />

      <div className="concentric mb-4 flex gap-2 border border-divider bg-white shadow-card">
        {(
          [
            { id: 'estoque', label: t('prod.tabStock'), icon: <Package className="h-4 w-4" /> },
            { id: 'historico', label: t('prod.tabHistory'), icon: <History className="h-4 w-4" /> },
          ] as { id: Tab; label: string; icon: React.ReactNode }[]
        ).map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={cn(
              'inline-flex flex-1 items-center justify-center gap-2 px-3 py-2 text-sm font-semibold transition',
              tab === tb.id ? 'bg-primary text-white shadow-card' : 'text-ink-muted hover:bg-bg'
            )}
          >
            {tb.icon}
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'estoque' && (
        <>
          <div className="mb-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            <Card>
              <p className="text-xs font-semibold text-ink-muted">{t('prod.itemsInStock')}</p>
              <p className="num mt-1 text-3xl font-semibold text-primary">{stats.totalItens}</p>
            </Card>
            <Card>
              <p className="text-xs font-semibold text-ink-muted">{t('prod.totalValueLabel')}</p>
              <p className="mt-1 num text-3xl font-bold text-primary">{currency(stats.totalValor)}</p>
            </Card>
          </div>

          <Card className="mb-3">
            <div className="flex flex-col gap-2 md:flex-row md:items-center">
              <Input
                leftIcon={<Search className="h-4 w-4" />}
                placeholder={t('prod.searchProduct')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="md:flex-1"
              />
              <select
                value={activeFilter}
                onChange={(e) => setActiveFilter(e.target.value as any)}
                className="input-field md:w-48"
              >
                <option value="todos">{t('prod.allStatus')}</option>
                <option value="ativo">{t('cli.active')}</option>
                <option value="inativo">{t('cli.inactive')}</option>
                <option value="vencimento">{t('prod.expiringSoon')}</option>
              </select>
            </div>
          </Card>

          {loading ? (
            <Loading />
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              icon={<Package className="h-10 w-10" />}
              title={t('prod.none')}
              action={
                isProf ? undefined : (
                  <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/admin/produtos/novo')}>
                    {t('cli.register')}
                  </Button>
                )
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((p) => {
                const lowStock = p.estoqueAtual <= p.estoqueMinimo && p.estoqueAtual > 0;
                const empty = p.estoqueAtual === 0;
                const venc = p.dataVencimento
                  ? new Date(p.dataVencimento).getTime() - Date.now()
                  : null;
                const proxVenc = venc !== null && venc < 30 * 24 * 60 * 60 * 1000;
                return (
                  <Card key={p.id} className={cn(!p.ativo && 'opacity-60')}>
                    <div className="flex items-start gap-3">
                      <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-soft-green">
                        {p.imagemUrl ? (
                          <img loading="lazy" decoding="async" src={p.imagemUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-primary">
                            <ShoppingBag className="h-5 w-5" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="truncate font-display text-base font-bold text-primary">{p.nome}</p>
                        <p className="text-sm font-bold text-accent">{currency(p.precoVenda)}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge tone={empty ? 'error' : lowStock ? 'warning' : 'success'}>
                            {p.estoqueAtual} {t('prod.inStock')}
                          </Badge>
                          {!p.ativo && <Badge tone="neutral">{t('cli.badgeInactive')}</Badge>}
                          {proxVenc && (
                            <Badge tone="warning">
                              <AlertTriangle className="mr-1 inline h-3 w-3" />
                              {t('prod.expires')} {dateBR(p.dataVencimento)}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<ShoppingBag className="h-4 w-4" />}
                        disabled={empty || !p.ativo}
                        onClick={() => onSellRequest(p)}
                      >
                        {t('prod.sell')}
                      </Button>
                      <div className="flex gap-1">
                        {!isProf && (
                          <>
                        <button
                          onClick={() =>
                            navigate('/admin/produtos/editar', { state: { product: p } })
                          }
                          className="rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-primary"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(p)}
                          className="rounded-md p-1.5 text-ink-muted hover:bg-bg hover:text-status-error"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                          </>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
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
        title={t('prod.registerSale')}
        subtitle={t('prod.chooseProduct')}
        icon={<ShoppingBag className="h-5 w-5" />}
        size="md"
      >
        <div className="space-y-3">
          <Input
            leftIcon={<Search className="h-4 w-4" />}
            placeholder={t('prod.searchProduct')}
            value={pickSearch}
            onChange={(e) => setPickSearch(e.target.value)}
            autoFocus
          />
          <div className="max-h-[55dvh] space-y-2 overflow-y-auto">
            {products
              .filter((p) => p.ativo && p.estoqueAtual > 0)
              .filter((p) => p.nome.toLowerCase().includes(pickSearch.trim().toLowerCase()))
              .map((p) => (
                <button
                  key={p.id}
                  onClick={() => { setPickProductOpen(false); setPickSearch(''); onSellRequest(p); }}
                  className="flex w-full items-center gap-3 rounded-xl border border-divider p-3 text-left transition-colors hover:border-primary hover:bg-primary-50"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-soft-green">
                    {p.imagemUrl ? (
                      <img loading="lazy" decoding="async" src={p.imagemUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Package className="h-5 w-5 text-primary" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-primary">{p.nome}</p>
                    <p className="text-xs text-ink-muted">{p.estoqueAtual} {t('prod.inStock')} · {currency(p.precoVenda)}</p>
                  </span>
                </button>
              ))}
            {products.filter((p) => p.ativo && p.estoqueAtual > 0).length === 0 && (
              <EmptyState variant="compact" icon={<Package />} title={t('prod.noStockAvailable')} />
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
        title={t('prod.removeTitle')}
        message={`${t('srv.removeMsgA')} "${deleteTarget?.nome}"? ${t('prof.config.cannotUndo')}`}
        variant="danger"
        confirmLabel={t('common.remover')}
        onConfirm={onDelete}
        onCancel={() => setDeleteTarget(null)}
      />
      <Modal
        open={closedCaixaOpen}
        onClose={() => setClosedCaixaOpen(false)}
        title={t('agenda.caixaClosedTitle')}
        icon={<Lock className="h-5 w-5" />}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => setClosedCaixaOpen(false)}>{t('common.fechar')}</Button>
            <Button onClick={() => navigate('/admin/caixa')}>{t('agenda.openCash')}</Button>
          </div>
        }
      >
        <p className="text-sm">{t('prod.caixaClosedBody')}</p>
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
  movements: any[];
  loading: boolean;
  temMais: boolean;
  carregandoMais: boolean;
  onMais: () => void;
}) {
  const t = useT();
  const grouped = useMemo(() => {
    const map = new Map<string, any[]>();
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
    return <EmptyState icon={<History className="h-10 w-10" />} title={t('prod.noMovements')} />;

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
                      {m.produtos?.nome ?? t('common.produto')}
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
                  <p className="font-bold text-accent">{currency(Number(m.valor_total ?? 0))}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ))}
      {temMais && (
        <div className="flex justify-center">
          <Button variant="outline" loading={carregandoMais} onClick={onMais}>
            {t('common.showMore')}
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

  useEffect(() => {
    if (!product || !clinicaAtivaId) return;
    setQty(1);
    setForma('dinheiro');
    setParcelas(1);
    setClienteId('');
    setClienteNome('');
    setProfissionalId(userId ?? '');
    // Inclui admins na lista de vendedores (excludeAdmins=false).
    professionalsRepo.list(clinicaAtivaId, false).then(setProfissionais).catch(() => {});
  }, [product?.id, userId, clinicaAtivaId]);

  if (!product) return null;

  const total = qty * product.precoVenda;
  const handleSave = async () => {
    if (qty <= 0 || qty > product.estoqueAtual) {
      toast.error(t('prod.invalidQty'));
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
        valorUnitario: product.precoVenda,
        caixaId: caixa.id,
        clienteId: clienteId || null,
        profissionalId: profissionalId || null,
        formaPagamento: forma,
        parcelas: forma === 'cartao_credito' ? parcelas : 1,
      });
      toast.success(t('prod.saleRegistered'));
      onSold();
    } catch (e: any) {
      toast.error(e?.message ?? t('prod.saleError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <Modal
      open={!!product}
      onClose={onClose}
      title={t('prod.sellTitle')}
      subtitle={product.nome}
      icon={<ShoppingBag className="h-5 w-5" />}
      size="md"
      disableBackdropClose
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-ink-muted">{t('common.total')}</p>
            <p className="num text-2xl font-bold text-primary">{currency(total)}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="cancel" onClick={onClose} disabled={saving}>
              {t('common.cancelar')}
            </Button>
            <Button onClick={handleSave} loading={saving}>
              {t('prod.confirmSale')}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setQty((v) => Math.max(1, v - 1))}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-divider bg-white text-primary hover:bg-bg"
          >
            <Minus className="h-4 w-4" />
          </button>
          <input
            type="number"
            min={1}
            max={product.estoqueAtual}
            value={qty}
            onChange={(e) => setQty(Math.max(1, Math.min(product.estoqueAtual, Number(e.target.value) || 1)))}
            className="input-field !w-20 text-center"
          />
          <button
            onClick={() => setQty((v) => Math.min(product.estoqueAtual, v + 1))}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-divider bg-white text-primary hover:bg-bg"
          >
            <Plus className="h-4 w-4" />
          </button>
          <span className="ml-auto text-xs text-ink-muted">
            {product.estoqueAtual} {t('prod.inStock')} · {currency(product.precoVenda)} {t('prod.eachUnit')}
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="label">{t('clidet.paymentMethod')}</label>
            <select value={forma} onChange={(e) => setForma(e.target.value)} className="input-field">
              <option value="dinheiro">{t('forma.dinheiro')}</option>
              <option value="pix">{t('forma.pix')}</option>
              <option value="cartao_debito">{t('forma.cartao_debito')}</option>
              <option value="cartao_credito">{t('forma.cartao_credito')}</option>
              <option value="convenio">{t('forma.convenio')}</option>
            </select>
          </div>
          {forma === 'cartao_credito' && (
            <div>
              <label className="label">{t('prod.installments')}</label>
              <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))} className="input-field">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}x {n > 1 ? `de ${currency(total / n)}` : `de ${currency(total)}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="label">{t('prod.clientOptional')}</label>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="input-field flex items-center gap-2 text-left"
            >
              <UserRound className="h-4 w-4 shrink-0 text-ink-muted" />
              <span className={cn('flex-1 truncate', clienteNome ? 'text-ink' : 'text-ink-muted')}>
                {clienteNome || t('prod.selectClient')}
              </span>
              <Search className="h-4 w-4 shrink-0 text-ink-muted" />
            </button>
          </div>
          <div className="md:col-span-2">
            <label className="label">{t('prod.sellerProfessional')}</label>
            <select
              value={profissionalId}
              onChange={(e) => setProfissionalId(e.target.value)}
              className="input-field"
            >
              <option value="">{t('prod.noSeller')}</option>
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
