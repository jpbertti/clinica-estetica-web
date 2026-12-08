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
import { Loading } from '@/components/common/Loading';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { estoqueValido } from '@/utils/validacao';
import { useEvento } from '@/hooks/useEvento';

interface LocationState {
  product?: ProductModel;
}

export default function AdminAddEditProdutoPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { state } = useLocation() as { state: LocationState | null };
  const initial = state?.product ?? null;
  const isEdit = !!initial;
  const fileRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [nome, setNome] = useState(initial?.nome ?? '');
  const [descricao, setDescricao] = useState(initial?.descricao ?? '');
  const [precoVenda, setPrecoVenda] = useState<number>(initial?.precoVenda ?? 0);
  const [precoCusto, setPrecoCusto] = useState<number | null>(initial?.precoCusto ?? null);
  const [precoPromocional, setPrecoPromocional] = useState<number | null>(initial?.precoPromocional ?? null);
  const [dataInicioPromocao, setDataInicioPromocao] = useState<string>(
    initial?.dataInicioPromocao?.slice(0, 10) ?? ''
  );
  const [dataFimPromocao, setDataFimPromocao] = useState<string>(initial?.dataFimPromocao?.slice(0, 10) ?? '');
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
      toast.error(t('prodf.notFound'));
      navigate('/admin/produtos');
    }
  });
  useEffect(() => carregar(), [isEdit, initial, carregar]);

  const onImageFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('procf.invalidImage'));
      return;
    }
    setImageFile(file);
    const r = new FileReader();
    r.onload = (e) => setImagePreview(e.target?.result as string);
    r.readAsDataURL(file);
  };

  const temPromo = precoPromocional != null && precoPromocional > 0;

  const handleSave = async () => {
    const newErrors: { nome?: string; precoVenda?: string; promo?: string; estoque?: string; estoqueMin?: string } = {};
    if (!nome.trim()) newErrors.nome = t('common.requiredField');
    if (precoVenda <= 0) newErrors.precoVenda = t('common.requiredField');
    if (temPromo && precoPromocional! >= precoVenda) newErrors.promo = t('procf.promoLessThanPrice');
    else if (temPromo && dataInicioPromocao && dataFimPromocao && dataFimPromocao < dataInicioPromocao)
      newErrors.promo = t('prodf.promoEndBeforeStart');
    // Estoque inteiro e >= 0 (item 2.21); o banco também recusa negativo.
    if (!estoqueValido(estoqueAtual)) newErrors.estoque = t('prodf.errStock');
    if (!estoqueValido(estoqueMinimo)) newErrors.estoqueMin = t('prodf.errStock');
    if (Object.values(newErrors).some(Boolean)) {
      setErrors(newErrors);
      return;
    }
    setSaving(true);
    try {
      let imagem = imagemUrl;
      if (imageFile) {
        imagem = await productsRepo.uploadProductImage(clinicaAtivaId!, imageFile);
      }
      if (!clinicaAtivaId) {
        toast.error(t('srv.noActiveClinic'));
        return;
      }
      await productsRepo.upsert(clinicaAtivaId, {
        id: initial?.id,
        nome: nome.trim(),
        descricao: descricao.trim() || null,
        precoVenda,
        precoCusto,
        comissaoPercentual: 0,
        codigoBarras: codigoBarras.trim() || null,
        estoqueAtual,
        estoqueMinimo,
        imagemUrl: imagem,
        ativo,
        dataVencimento: dataVencimento || null,
        precoPromocional: temPromo ? precoPromocional : null,
        dataInicioPromocao: temPromo ? dataInicioPromocao || null : null,
        dataFimPromocao: temPromo ? dataFimPromocao || null : null,
      });
      toast.success(isEdit ? t('prodf.updated') : t('prodf.created'));
      navigate('/admin/produtos');
    } catch (e) {
      toast.error(planErrorMessage(e) ?? humanizeError(e, t('common.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading variant="formulario" linhas={4} />;

  const temFoto = !!(imagePreview || imagemUrl);
  // Novo produto começa com estoque 0: o aviso só aparece depois que há estoque digitado.
  const estoqueBaixo = (isEdit || estoqueAtual > 0) && estoqueAtual <= estoqueMinimo;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        back={() => navigate('/admin/produtos')}
        title={isEdit ? t('prodf.editTitle') : t('prodf.newTitle')}
      />

      <div className="flex flex-col gap-8">
        {/* Foto: opcional, numa linha. Produto usa quadrado arredondado. */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="relative shrink-0"
            aria-label={t('cliadd.choosePhoto')}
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
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-10 text-base font-semibold text-primary underline-offset-4 hover:underline"
            >
              {temFoto ? t('form.changePhoto') : t('cliadd.choosePhoto')}
            </button>
            {!isEdit && <p className="text-sm text-ink-muted">{t('form.optional')}</p>}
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
          <p className="eyebrow">{t('prodf.idEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('prodf.identification')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <Input
              label={t('prodf.name')}
              value={nome}
              error={errors.nome}
              onChange={(e) => {
                setNome(e.target.value);
                if (errors.nome) setErrors((p) => ({ ...p, nome: undefined }));
              }}
              leftIcon={<ShoppingBag className="h-4 w-4" />}
              placeholder={t('prodf.namePlaceholder')}
            />
            <Input
              label={t('prodf.barcodeLabel')}
              value={codigoBarras}
              inputMode="numeric"
              onChange={(e) => setCodigoBarras(e.target.value)}
              placeholder="789..."
              leftIcon={<Barcode className="h-4 w-4" />}
              hint={t('form.optional')}
              className="num"
            />
            <div>
              <label className="label" htmlFor="prodf-desc">
                {t('procf.description')} <span className="font-normal text-ink-muted">· {t('form.optional')}</span>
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
          <p className="eyebrow">{t('prodf.priceEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('prodf.prices')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
          <div className="grid grid-cols-2 gap-3">
            <MoneyInput
              label={t('prodf.salePriceLabel')}
              value={precoVenda}
              error={errors.precoVenda}
              onChange={(v) => {
                setPrecoVenda(v ?? 0);
                if (errors.precoVenda) setErrors((p) => ({ ...p, precoVenda: undefined }));
              }}
            />
            <MoneyInput
              label={t('prodf.costPrice')}
              value={precoCusto}
              onChange={setPrecoCusto}
              hint={t('form.optional')}
            />
          </div>
          <MoneyInput
            label={t('procf.promoPrice')}
            value={precoPromocional}
            onChange={(v) => {
              setPrecoPromocional(v);
              if (errors.promo) setErrors((p) => ({ ...p, promo: undefined }));
            }}
            hint={temPromo ? t('prodf.promoDatesHint') : t('procf.promoHint')}
            error={
              errors.promo ??
              (temPromo && precoPromocional! >= precoVenda ? t('procf.promoLessThanPrice') : undefined)
            }
          />
          {temPromo && (
            <div className="anim-swap grid grid-cols-2 gap-3">
              <Input
                label={t('procf.promoStart')}
                type="date"
                value={dataInicioPromocao}
                onChange={(e) => setDataInicioPromocao(e.target.value)}
              />
              <Input
                label={t('procf.promoEnd')}
                type="date"
                value={dataFimPromocao}
                onChange={(e) => setDataFimPromocao(e.target.value)}
              />
            </div>
          )}
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('prodf.stockEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('prodf.stockValidity')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <div className="grid grid-cols-2 gap-3">
              <Input
                label={t('prodf.currentStock')}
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
                label={t('prodf.minStock')}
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
                hint={t('prodf.minStockHint')}
                error={errors.estoqueMin}
              />
            </div>
            {estoqueBaixo && (
              <p className="anim-swap flex items-start gap-2 rounded-xl bg-status-warning-light p-3 text-sm text-status-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {t('prodf.lowStockWarn')}
              </p>
            )}
            <Input
              label={t('prodf.validity')}
              type="date"
              value={dataVencimento}
              onChange={(e) => setDataVencimento(e.target.value)}
              leftIcon={<CalendarDays className="h-4 w-4" />}
              hint={t('form.optional')}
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
            <p className="text-base font-semibold text-primary">{t('prodf.activeProduct')}</p>
            <p className="text-sm text-ink-muted">{ativo ? t('prodf.activeOn') : t('prodf.inactiveHint')}</p>
          </div>
          <ToggleTrack checked={ativo} />
        </button>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="cancel" onClick={() => navigate('/admin/produtos')} disabled={saving}>
            {t('common.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />} className="w-full sm:w-auto">
            {isEdit ? t('common.saveChanges') : t('prodf.createBtn')}
          </Button>
        </div>
      </div>
    </div>
  );
}
