/**
 * Formulário compartilhado por AdminAdd/EditProcedimentoPage.
 * Stand-alone — apenas controla state, salvamento é do parent.
 */
import { useEffect, useRef, useState } from 'react';
import { Camera, Sparkles } from 'lucide-react';
import { ToggleTrack } from '@/components/ui/Toggle';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import type { ServiceModel } from '@/types/models';
import { servicesRepo } from '@/repositories/services';
import { useAuth } from '@/stores/auth';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { PRAZOS_SUGERIDOS, prazoValido } from '@/features/retornos/retornos';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { EscolherFotoBiblioteca } from '@/features/biblioteca/EscolherFotoBiblioteca';
import { RemoverFoto } from '@/components/common/RemoverFoto';
import { CategoriaFormModal } from './CategoriaFormModal';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { Button } from '@/components/ui/Button';
import { diaDaPromocao } from '@/utils/promocao';

const Adicionar = iconeSistema('adicionar');

type TFn = (k: string) => string;

export interface ProcedimentoFormValues {
  nome: string;
  descricao: string;
  categoriaId: string;
  preco: number;
  precoPromocional: number | null;
  duracaoMinutos: number;
  ativo: boolean;
  imagemUrl: string | null;
  dataInicioPromocao: string | null; // yyyy-mm-dd
  dataFimPromocao: string | null;
  /** Retorno recomendado em dias (12.1); null = sem retorno. */
  retornoDias: number | null;
}

const DURATIONS = [15, 20, 30, 40, 45, 60, 75, 80, 90, 100, 120, 150, 180, 200, 240];

export type ProcedimentoErrors = { nome?: string; categoriaId?: string; preco?: string };

/** Valida os campos obrigatórios e devolve mensagens por campo. */
export function validateProcedimentoFields(v: ProcedimentoFormValues, t: TFn): ProcedimentoErrors {
  const errors: ProcedimentoErrors = {};
  if (v.nome.trim().length < 2) errors.nome = t('comum.requiredField');
  if (!v.categoriaId) errors.categoriaId = t('comum.requiredField');
  if (v.preco <= 0) errors.preco = t('comum.requiredField');
  return errors;
}

export function ProcedimentoForm({
  values,
  onChange,
  imageFile,
  onImageFile,
  imagePreview,
  errors,
  clearError,
}: {
  values: ProcedimentoFormValues;
  onChange: (next: ProcedimentoFormValues) => void;
  imageFile: File | null;
  onImageFile: (file: File | null) => void;
  imagePreview: string | null;
  errors?: ProcedimentoErrors;
  clearError?: (field: keyof ProcedimentoErrors) => void;
}) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [categorias, setCategorias] = useState<{ id: string; nome: string }[]>([]);
  const [novaCategoria, setNovaCategoria] = useState(false);

  useEffect(() => {
    if (!clinicaAtivaId) return;
    servicesRepo
      .listCategories(clinicaAtivaId)
      .then((rows) => setCategorias(rows.map((c) => ({ id: c.id, nome: c.nome }))))
      .catch(() => {});
  }, [clinicaAtivaId]);

  /** Categoria criada pela janela: entra na lista e já fica escolhida. */
  const categoriaCriada = (c: { id: string; nome: string }) => {
    setNovaCategoria(false);
    setCategorias((lista) => (lista.some((x) => x.id === c.id) ? lista : [...lista, c]));
    onChange({ ...values, categoriaId: c.id });
    clearError?.('categoriaId');
  };

  const update = (patch: Partial<ProcedimentoFormValues>) => onChange({ ...values, ...patch });

  const durationsWithCurrent = (() => {
    if (DURATIONS.includes(values.duracaoMinutos)) return DURATIONS;
    return [...DURATIONS, values.duracaoMinutos].sort((a, b) => a - b);
  })();

  const prazoOutro = values.retornoDias != null && !(PRAZOS_SUGERIDOS as readonly number[]).includes(values.retornoDias);
  const [outro, setOutro] = useState(prazoOutro);
  const temFoto = !!(imagePreview || values.imagemUrl);
  const temPromo = values.precoPromocional != null && values.precoPromocional > 0;

  return (
    <div className="flex flex-col gap-8">
      {/* Foto: opcional, numa linha */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="relative shrink-0"
          aria-label={t('procedimentoForm.choosePhoto')}
        >
          <span className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-soft-green">
            {temFoto ? (
              <img loading="lazy" decoding="async" src={imagePreview ?? values.imagemUrl ?? ''} alt="" className="h-full w-full object-cover" />
            ) : (
              <Sparkles className="h-8 w-8 text-primary" />
            )}
          </span>
          <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-bg bg-accent text-white">
            <Camera className="h-4 w-4" />
          </span>
        </button>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-4">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-10 text-base font-semibold text-primary underline-offset-4 hover:underline"
            >
              {temFoto ? t('formulario.changePhoto') : t('procedimentoForm.choosePhoto')}
            </button>
            {temFoto && (
              <RemoverFoto
                onClick={() => {
                  onImageFile(null);
                  update({ imagemUrl: null });
                  if (fileRef.current) fileRef.current.value = '';
                }}
              />
            )}
          </div>
          <EscolherFotoBiblioteca
            atual={imagePreview ? null : values.imagemUrl}
            onEscolher={(c) => {
              onImageFile(null);
              update({ imagemUrl: c });
            }}
          />
          <p className="text-sm text-ink-muted">{t('formulario.optional')}</p>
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
        <p className="eyebrow">{t('procedimentoForm.dataEyebrow')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('procedimentoForm.dataTitle')}</h2>
        <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
          <Input
            label={t('procedimentoForm.name')}
            value={values.nome}
            error={errors?.nome}
            onChange={(e) => {
              update({ nome: e.target.value });
              if (errors?.nome) clearError?.('nome');
            }}
            leftIcon={<Sparkles className="h-4 w-4" />}
            placeholder={t('procedimentoForm.namePlaceholder')}
          />
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="label mb-0" htmlFor="procf-categoria">{t('procedimentoForm.category')}</label>
              <Button size="sm" leftIcon={<Adicionar />} onClick={() => setNovaCategoria(true)}>
                {t('servicos.newCategory')}
              </Button>
            </div>
            <select
              id="procf-categoria"
              aria-invalid={errors?.categoriaId ? true : undefined}
              aria-describedby={errors?.categoriaId ? 'procf-categoria-erro' : undefined}
              value={values.categoriaId}
              onChange={(e) => {
                update({ categoriaId: e.target.value });
                if (errors?.categoriaId) clearError?.('categoriaId');
              }}
              className={cn(
                'input-field',
                errors?.categoriaId &&
                  'border-status-error focus:border-status-error focus:ring-status-error/20'
              )}
            >
              <option value="">{t('procedimentoForm.selectDots')}</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
            {errors?.categoriaId && (
              <p id="procf-categoria-erro" className="mt-1 text-xs text-status-error">{errors.categoriaId}</p>
            )}
            <CategoriaFormModal
              open={novaCategoria}
              initial={null}
              onClose={() => setNovaCategoria(false)}
              onSaved={categoriaCriada}
            />
          </div>
          <div>
            <label className="label" htmlFor="procf-descricao">
              {t('procedimentoForm.description')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
            </label>
            <textarea
              id="procf-descricao"
              value={values.descricao}
              onChange={(e) => update({ descricao: e.target.value })}
              rows={3}
              className="input-field resize-none"
              placeholder={t('procedimentoForm.descPlaceholder')}
            />
          </div>
        </div>
      </section>

      <section>
        <p className="eyebrow">{t('procedimentoForm.priceEyebrow')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('procedimentoForm.priceDuration')}</h2>
        <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
          <div className="grid grid-cols-2 gap-3">
            <MoneyInput
              label={t('procedimentoForm.price')}
              value={values.preco}
              error={errors?.preco}
              onChange={(v) => {
                update({ preco: v ?? 0 });
                if (errors?.preco) clearError?.('preco');
              }}
            />
            <div>
              <label className="label" htmlFor="procf-duracao">{t('procedimentoForm.duration')}</label>
              <select
                id="procf-duracao"
                value={values.duracaoMinutos}
                onChange={(e) => update({ duracaoMinutos: Number(e.target.value) })}
                className="input-field num"
              >
                {durationsWithCurrent.map((d) => (
                  <option key={d} value={d}>
                    {d} min
                  </option>
                ))}
              </select>
            </div>
          </div>
          <MoneyInput
            label={t('procedimentoForm.promoPrice')}
            value={values.precoPromocional}
            onChange={(v) => update({ precoPromocional: v })}
            hint={temPromo ? undefined : t('procedimentoForm.promoHint')}
            error={
              values.precoPromocional != null && values.precoPromocional >= values.preco
                ? t('procedimentoForm.promoLessThanPrice')
                : undefined
            }
          />
          {temPromo && (
            <div className="anim-swap grid grid-cols-2 gap-3">
              <Input
                label={t('procedimentoForm.promoStart')}
                type="date"
                value={values.dataInicioPromocao ?? ''}
                onChange={(e) => update({ dataInicioPromocao: e.target.value || null })}
              />
              <Input
                label={t('procedimentoForm.promoEnd')}
                type="date"
                value={values.dataFimPromocao ?? ''}
                onChange={(e) => update({ dataFimPromocao: e.target.value || null })}
              />
            </div>
          )}
        </div>
      </section>

      <section>
        <p className="eyebrow">{t('procedimentoForm.returnEyebrow')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('procedimentoForm.returnTitle')}</h2>
        <div className="flex flex-col gap-3 rounded-2xl bg-bg-card p-4 shadow-card">
          <GrupoDeslizante valor={outro ? 'outro' : values.retornoDias} className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('procedimentoForm.returnTitle')}>
            {[null, ...PRAZOS_SUGERIDOS].map((d) => {
              const ativo = !outro && values.retornoDias === d;
              return (
                <button
                  key={d ?? 'sem'}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  onClick={() => {
                    setOutro(false);
                    update({ retornoDias: d });
                  }}
                  className={cn(
                    'press h-10 rounded-full border px-4 text-sm font-semibold transition-colors',
                    ativo ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink hover:border-primary/40',
                  )}
                >
                  <span className="relative">{d == null ? t('procedimentoForm.returnNone') : t('procedimentoForm.returnDays', { dias: d })}</span>
                </button>
              );
            })}
            <button
              type="button"
              role="radio"
              aria-checked={outro}
              onClick={() => {
                setOutro(true);
                if (values.retornoDias == null) update({ retornoDias: 45 });
              }}
              className={cn(
                'press h-10 rounded-full border px-4 text-sm font-semibold transition-colors',
                outro ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink hover:border-primary/40',
              )}
            >
              <span className="relative">{t('procedimentoForm.returnOther')}</span>
            </button>
          </GrupoDeslizante>
          {outro && (
            <Input
              label={t('procedimentoForm.returnDaysLabel')}
              type="number"
              inputMode="numeric"
              min={7}
              max={730}
              value={values.retornoDias ?? ''}
              onChange={(e) => update({ retornoDias: e.target.value === '' ? null : Number(e.target.value) })}
              error={prazoValido(values.retornoDias) ? undefined : t('procedimentoForm.returnInvalid')}
            />
          )}
          <p className="text-sm text-ink-muted">{t('procedimentoForm.returnHint')}</p>
        </div>
      </section>

      {/* Ativo: interruptor numa linha, sem caixa de marcar */}
      <button
        type="button"
        role="switch"
        aria-checked={values.ativo}
        onClick={() => update({ ativo: !values.ativo })}
        className="flex w-full items-center gap-3 rounded-2xl bg-bg-card p-4 text-left shadow-card"
      >
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-primary">{t('procedimentoForm.activeProcedure')}</p>
          <p className="text-sm text-ink-muted">{values.ativo ? t('procedimentoForm.activeOn') : t('procedimentoForm.activeOff')}</p>
        </div>
        <ToggleTrack checked={values.ativo} />
      </button>
    </div>
  );
}

export function buildProcedimentoInitial(model?: ServiceModel | null): ProcedimentoFormValues {
  return {
    nome: model?.nome ?? '',
    descricao: model?.descricao ?? '',
    categoriaId: model?.categoriaId ?? '',
    preco: model?.preco ?? 0,
    precoPromocional: model?.precoPromocional ?? null,
    duracaoMinutos: model?.duracaoMinutos ?? 60,
    ativo: model?.ativo ?? true,
    imagemUrl: model?.imagemUrl ?? null,
    dataInicioPromocao: diaDaPromocao(model?.dataInicioPromocao) || null,
    dataFimPromocao: diaDaPromocao(model?.dataFimPromocao) || null,
    retornoDias: model?.retornoDias ?? null,
  };
}

export function validateProcedimento(v: ProcedimentoFormValues, t: TFn): string | null {
  if (v.nome.trim().length < 2) return t('procedimentoForm.invalidName');
  if (!v.categoriaId) return t('procedimentoForm.selectCategory');
  if (v.preco <= 0) return t('procedimentoForm.priceGtZero');
  if (v.duracaoMinutos < 5 || v.duracaoMinutos > 720) return t('procedimentoForm.invalidDuration');
  if (v.precoPromocional != null && v.precoPromocional >= v.preco)
    return t('procedimentoForm.promoLessThanPrice');
  if (!prazoValido(v.retornoDias)) return t('procedimentoForm.returnInvalid');
  return null;
}
