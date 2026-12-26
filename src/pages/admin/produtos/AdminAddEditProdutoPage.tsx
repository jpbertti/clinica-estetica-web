import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CalendarDays,
  Save,
  ShoppingBag,
} from 'lucide-react';
import { productsRepo } from '@/repositories/products';
import { planErrorMessage } from '@/features/flags/planErrors';
import { useAuth } from '@/stores/auth';
import type { ProductModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { ToggleTrack } from '@/components/ui/Toggle';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Button } from '@/components/ui/Button';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Loading } from '@/components/common/Loading';
import { RemoverFoto } from '@/components/common/RemoverFoto';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { estoqueValido } from '@/utils/validacao';
import { useEvento } from '@/hooks/useEvento';
import { atualizarTelas } from '@/lib/queryClient';
import { focarPrimeiroErro } from '@/lib/focarErro';
import { diaDaPromocao } from '@/utils/promocao';
import { useRegistroAtual } from '@/hooks/useRegistroAtual';
import { soOQueMudou } from '@/utils/soOQueMudou';

interface LocationState {
  product?: ProductModel;
}

export default function AdminAddEditProdutoPage() {
  const { state, pathname } = useLocation() as { state: LocationState | null; pathname: string };
  const { registro, carregando } = useRegistroAtual('produto', state?.product?.id, productsRepo.getById);
  if (carregando) return <Loading variant="formulario" linhas={4} />;
  return <FormProduto key={registro?.id ?? 'novo'} registro={registro} editando={pathname.endsWith('/editar')} />;
}

function FormProduto({ registro, editando: isEdit }: { registro: ProductModel | null; editando: boolean }) {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  // O que foi lido ao abrir: é contra ele que se vê o que mudou.
  const [initial] = useState(registro);
  const fileRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [nome, setNome] = useState(initial?.nome ?? '');
  const [descricao, setDescricao] = useState(initial?.descricao ?? '');
  const [precoVenda, setPrecoVenda] = useState<number>(initial?.precoVenda ?? 0);
  const [precoCusto, setPrecoCusto] = useState<number | null>(initial?.precoCusto ?? null);
  const [precoPromocional, setPrecoPromocional] = useState<number | null>(initial?.precoPromocional ?? null);
  const [dataInicioPromocao, setDataInicioPromocao] = useState<string>(
    diaDaPromocao(initial?.dataInicioPromocao)
  );
  const [dataFimPromocao, setDataFimPromocao] = useState<string>(diaDaPromocao(initial?.dataFimPromocao));
  const [codigoBarras, setCodigoBarras] = useState<string>(initial?.codigoBarras ?? '');
  const [estoqueAtual, setEstoqueAtual] = useState<number>(initial?.estoqueAtual ?? 0);
  const [estoqueMinimo, setEstoqueMinimo] = useState<number>(initial?.estoqueMinimo ?? 1);
  const [dataVencimento, setDataVencimento] = useState<string>(
    initial?.dataVencimento?.slice(0, 10) ?? ''
  );
  const [ativo, setAtivo] = useState<boolean>(initial?.ativo ?? true);
  const [imagemUrl, setImagemUrl] = useState<string | null>(initial?.imagemUrl ?? null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<{
    nome?: string;
    precoVenda?: string;
    promo?: string;
    estoque?: string;
    estoqueMin?: string;
  }>({});

  const carregar = useEvento(() => {
    if (!isEdit) return;
    if (!initial) {
      toast.error(t('produtoForm.notFound'));
      navigate('/admin/produtos');
    }
  });
  useEffect(() => carregar(), [isEdit, initial, carregar]);

  const onImageFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('procedimentoForm.invalidImage'));
      return;
    }
    setImageFile(file);
    const r = new FileReader();
    r.onload = (e) => setImagePreview(e.target?.result as string);
    r.readAsDataURL(file);
  };

  const temPromo = precoPromocional != null && precoPromocional > 0;

  const montar = () => ({
    nome: nome.trim(),
    descricao: descricao.trim() || null,
    precoVenda,
    precoCusto,
    codigoBarras: codigoBarras.trim() || null,
    estoqueAtual,
    estoqueMinimo,
    imagemUrl,
    ativo,
    dataVencimento: dataVencimento || null,
    precoPromocional: temPromo ? precoPromocional : null,
    dataInicioPromocao: temPromo ? dataInicioPromocao || null : null,
    dataFimPromocao: temPromo ? dataFimPromocao || null : null,
  });
  const [lido] = useState(montar);

  const handleSave = async () => {
    const newErrors: { nome?: string; precoVenda?: string; promo?: string; estoque?: string; estoqueMin?: string } = {};
    if (!nome.trim()) newErrors.nome = t('comum.requiredField');
    if (precoVenda <= 0) newErrors.precoVenda = t('comum.requiredField');
    if (temPromo && precoPromocional! >= precoVenda) newErrors.promo = t('procedimentoForm.promoLessThanPrice');
    else if (temPromo && dataInicioPromocao && dataFimPromocao && dataFimPromocao < dataInicioPromocao)
      newErrors.promo = t('produtoForm.promoEndBeforeStart');
    // Estoque inteiro e >= 0 (item 2.21); o banco também recusa negativo.
    if (!estoqueValido(estoqueAtual)) newErrors.estoque = t('produtoForm.errStock');
    if (!estoqueValido(estoqueMinimo)) newErrors.estoqueMin = t('produtoForm.errStock');
    if (Object.values(newErrors).some(Boolean)) {
      setErrors(newErrors);
      focarPrimeiroErro();
      return;
    }
    setSaving(true);
    try {
      let imagem = imagemUrl;
      if (imageFile) {
        imagem = await productsRepo.uploadProductImage(clinicaAtivaId!, imageFile);
      }
      if (!clinicaAtivaId) {
        toast.error(t('servicos.noActiveClinic'));
        return;
      }
      const dados = { ...montar(), imagemUrl: imagem };
      if (initial) {
        const mudou = soOQueMudou(lido, dados);
        if (Object.keys(mudou).length > 0 && !(await productsRepo.atualizar(initial.id, mudou, lido.estoqueAtual))) {
          const atual = await productsRepo.getById(initial.id);
          toast.error(t(atual ? 'produtoForm.estoqueMudou' : 'produtoForm.notFound', { n: atual?.estoqueAtual ?? 0 }));
          return;
        }
      } else {
        await productsRepo.upsert(clinicaAtivaId, { ...dados, comissaoPercentual: 0 });
      }
      void atualizarTelas();
      toast.success(isEdit ? t('produtoForm.updated') : t('produtoForm.created'));
      navigate('/admin/produtos');
    } catch (e) {
      toast.error(planErrorMessage(e) ?? humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading variant="formulario" linhas={4} />;

  const temFoto = !!(imagePreview || imagemUrl);
  // Novo produto começa com estoque 0: o aviso só aparece depois que há estoque digitado.
  const estoqueBaixo = (isEdit || estoqueAtual > 0) && estoqueAtual <= estoqueMinimo;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate('/admin/produtos')}
        title={isEdit ? t('produtoForm.editTitle') : t('produtoForm.newTitle')}
      />

      <div className="flex flex-col gap-8">
        {/* Foto: opcional, numa linha. Produto usa quadrado arredondado. */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="relative shrink-0"
            aria-label={t('clienteNovo.choosePhoto')}
          >
            <span className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl bg-soft-green">
              {temFoto ? (
                <img loading="lazy" decoding="async" src={imagePreview ?? imagemUrl ?? ''} alt="" className="h-full w-full object-cover" />
              ) : (
                <ShoppingBag className="h-8 w-8 text-primary" />
              )}
            </span>
            <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-bg bg-accent text-white">
              <Camera className="h-4 w-4" />
            </span>
          </button>
          <div className="min-w-0">
            {isEdit && nome && <p className="truncate text-base font-semibold text-primary">{nome}</p>}
            <div className="flex flex-wrap items-center gap-x-4">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="min-h-10 text-base font-semibold text-primary underline-offset-4 hover:underline"
              >
                {temFoto ? t('formulario.changePhoto') : t('clienteNovo.choosePhoto')}
              </button>
              {temFoto && (
                <RemoverFoto
                  onClick={() => {
                    setImagemUrl(null);
                    setImageFile(null);
                    setImagePreview(null);
                    if (fileRef.current) fileRef.current.value = '';
                  }}
                />
              )}
            </div>
            {!isEdit && <p className="text-sm text-ink-muted">{t('formulario.optional')}</p>}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => onImageFile(e.target.files?.[0] ?? null)}
          />
        </div>

        <section>
          <p className="eyebrow">{t('produtoForm.idEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('produtoForm.identification')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <Input
              label={t('produtoForm.name')}
              value={nome}
              error={errors.nome}
              onChange={(e) => {
                setNome(e.target.value);
                if (errors.nome) setErrors((p) => ({ ...p, nome: undefined }));
              }}
              leftIcon={<ShoppingBag className="h-4 w-4" />}
              placeholder={t('produtoForm.namePlaceholder')}
            />
            <Input
              label={t('produtoForm.barcodeLabel')}
              value={codigoBarras}
              inputMode="numeric"
              onChange={(e) => setCodigoBarras(e.target.value)}
              placeholder="789..."
              leftIcon={<Barcode className="h-4 w-4" />}
              hint={t('formulario.optional')}
              className="num"
            />
            <div>
              <label className="label" htmlFor="prodf-desc">
                {t('procedimentoForm.description')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </label>
              <textarea
                id="prodf-desc"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                rows={3}
                className="input-field resize-none"
              />
            </div>
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('produtoForm.priceEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('produtoForm.prices')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
          <div className="grid grid-cols-2 gap-3">
            <MoneyInput
              label={t('produtoForm.salePriceLabel')}
              value={precoVenda}
              error={errors.precoVenda}
              onChange={(v) => {
                setPrecoVenda(v ?? 0);
                if (errors.precoVenda) setErrors((p) => ({ ...p, precoVenda: undefined }));
              }}
            />
            <MoneyInput
              label={t('produtoForm.costPrice')}
              value={precoCusto}
              onChange={setPrecoCusto}
              hint={t('formulario.optional')}
            />
          </div>
          <MoneyInput
            label={t('procedimentoForm.promoPrice')}
            value={precoPromocional}
            onChange={(v) => {
              setPrecoPromocional(v);
              if (errors.promo) setErrors((p) => ({ ...p, promo: undefined }));
            }}
            hint={temPromo ? t('produtoForm.promoDatesHint') : t('procedimentoForm.promoHint')}
            error={
              errors.promo ??
              (temPromo && precoPromocional! >= precoVenda ? t('procedimentoForm.promoLessThanPrice') : undefined)
            }
          />
          {temPromo && (
            <div className="anim-swap grid grid-cols-2 gap-3">
              <Input
                label={t('procedimentoForm.promoStart')}
                type="date"
                value={dataInicioPromocao}
                onChange={(e) => setDataInicioPromocao(e.target.value)}
              />
              <Input
                label={t('procedimentoForm.promoEnd')}
                type="date"
                value={dataFimPromocao}
                onChange={(e) => setDataFimPromocao(e.target.value)}
              />
            </div>
          )}
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('produtoForm.stockEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('produtoForm.stockValidity')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <div className="grid grid-cols-2 gap-3">
              <Input
                label={t('produtoForm.currentStock')}
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                className="num"
                value={Number.isNaN(estoqueAtual) ? '' : estoqueAtual}
                onChange={(e) => {
                  setEstoqueAtual(parseInt(e.target.value || '0', 10));
                  setErrors((x) => ({ ...x, estoque: undefined }));
                }}
                error={errors.estoque}
              />
              <Input
                label={t('produtoForm.minStock')}
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                className="num"
                value={Number.isNaN(estoqueMinimo) ? '' : estoqueMinimo}
                onChange={(e) => {
                  setEstoqueMinimo(parseInt(e.target.value || '0', 10));
                  setErrors((x) => ({ ...x, estoqueMin: undefined }));
                }}
                hint={t('produtoForm.minStockHint')}
                error={errors.estoqueMin}
              />
            </div>
            {estoqueBaixo && (
              <p className="anim-swap flex items-start gap-2 rounded-xl bg-status-warning-light p-3 text-sm text-status-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {t('produtoForm.lowStockWarn')}
              </p>
            )}
            <Input
              label={t('produtoForm.validity')}
              type="date"
              value={dataVencimento}
              onChange={(e) => setDataVencimento(e.target.value)}
              leftIcon={<CalendarDays className="h-4 w-4" />}
              hint={t('formulario.optional')}
            />
          </div>
        </section>

        {/* Ativo: interruptor numa linha */}
        <button
          type="button"
          role="switch"
          aria-checked={ativo}
          onClick={() => setAtivo(!ativo)}
          className="flex w-full items-center gap-3 rounded-2xl bg-bg-card p-4 text-left shadow-card"
        >
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-primary">{t('produtoForm.activeProduct')}</p>
            <p className="text-sm text-ink-muted">{ativo ? t('produtoForm.activeOn') : t('produtoForm.inactiveHint')}</p>
          </div>
          <ToggleTrack checked={ativo} />
        </button>

        <StickyActionBar>
          <Button variant="cancel" onClick={() => navigate('/admin/produtos')} disabled={saving}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
            {isEdit ? t('comum.saveChanges') : t('produtoForm.createBtn')}
          </Button>
        </StickyActionBar>
      </div>
    </div>
  );
}
