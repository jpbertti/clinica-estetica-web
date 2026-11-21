/**
 * Formulário compartilhado por AdminAdd/EditProcedimentoPage.
 * Stand-alone — apenas controla state, salvamento é do parent.
 */
import { useEffect, useRef, useState } from 'react';
import { Camera, Sparkles } from 'lucide-react';
import { ToggleTrack } from '@/components/ui/Toggle';
import { Input } from '@/components/ui/Input';
import type { ServiceModel } from '@/types/models';
import { servicesRepo } from '@/repositories/services';
import { useAuth } from '@/stores/auth';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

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
}

const DURATIONS = [15, 20, 30, 40, 45, 60, 75, 80, 90, 100, 120, 150, 180, 200, 240];

export type ProcedimentoErrors = { nome?: string; categoriaId?: string; preco?: string };

/** Formata digitação como moeda BR (da direita para a esquerda, em centavos). */
export function formatCurrencyInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  const cents = parseInt(digits, 10);
  return (cents / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Converte o valor formatado (ex: "1.234,56") para número (1234.56). */
export function parseCurrency(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) / 100 : 0;
}

/** Formata um número para o formato monetário BR (sem o "R$"). */
export function numberToCurrency(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Valida os campos obrigatórios e devolve mensagens por campo. */
export function validateProcedimentoFields(v: ProcedimentoFormValues, t: TFn): ProcedimentoErrors {
  const errors: ProcedimentoErrors = {};
  if (v.nome.trim().length < 2) errors.nome = t('common.requiredField');
  if (!v.categoriaId) errors.categoriaId = t('common.requiredField');
  if (v.preco <= 0) errors.preco = t('common.requiredField');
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

  useEffect(() => {
    if (!clinicaAtivaId) return;
    servicesRepo
      .listCategories(clinicaAtivaId)
      .then((rows) => setCategorias(rows.map((c) => ({ id: c.id, nome: c.nome }))))
      .catch(() => {});
  }, [clinicaAtivaId]);

  const update = (patch: Partial<ProcedimentoFormValues>) => onChange({ ...values, ...patch });

  const durationsWithCurrent = (() => {
    if (DURATIONS.includes(values.duracaoMinutos)) return DURATIONS;
    return [...DURATIONS, values.duracaoMinutos].sort((a, b) => a - b);
  })();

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
          aria-label={t('procf.choosePhoto')}
        >
          <span className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-soft-green">
            {temFoto ? (
              <img src={imagePreview ?? values.imagemUrl ?? ''} alt="" className="h-full w-full object-cover" />
            ) : (
              <Sparkles className="h-8 w-8 text-primary" />
            )}
          </span>
          <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-bg bg-accent text-white">
            <Camera className="h-4 w-4" />
          </span>
        </button>
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="min-h-10 text-base font-semibold text-primary underline-offset-4 hover:underline"
          >
            {temFoto ? t('form.changePhoto') : t('procf.choosePhoto')}
          </button>
          <p className="text-sm text-ink-muted">{t('form.optional')}</p>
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
        <p className="eyebrow">{t('procf.dataEyebrow')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('procf.dataTitle')}</h2>
        <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
          <Input
            label={t('procf.name')}
            value={values.nome}
            error={errors?.nome}
            onChange={(e) => {
              update({ nome: e.target.value });
              if (errors?.nome) clearError?.('nome');
            }}
            leftIcon={<Sparkles className="h-4 w-4" />}
            placeholder={t('procf.namePlaceholder')}
          />
          <div>
            <label className="label" htmlFor="procf-categoria">{t('procf.category')}</label>
            <select
              id="procf-categoria"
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
              <option value="">{t('procf.selectDots')}</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
            {errors?.categoriaId && (
              <p className="mt-1 text-xs text-status-error">{errors.categoriaId}</p>
            )}
          </div>
          <div>
            <label className="label" htmlFor="procf-descricao">
              {t('procf.description')} <span className="font-normal text-ink-muted">· {t('form.optional')}</span>
            </label>
            <textarea
              id="procf-descricao"
              value={values.descricao}
              onChange={(e) => update({ descricao: e.target.value })}
              rows={3}
              className="input-field resize-none"
              placeholder={t('procf.descPlaceholder')}
            />
          </div>
        </div>
      </section>

      <section>
        <p className="eyebrow">{t('procf.priceEyebrow')}</p>
        <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('procf.priceDuration')}</h2>
        <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t('procf.price')}
              type="text"
              inputMode="numeric"
              value={values.preco ? numberToCurrency(values.preco) : ''}
              error={errors?.preco}
              onChange={(e) => {
                update({ preco: parseCurrency(e.target.value) });
                if (errors?.preco) clearError?.('preco');
              }}
              leftIcon={<span className="text-sm font-semibold">R$</span>}
              placeholder="0,00"
              className="num"
            />
            <div>
              <label className="label" htmlFor="procf-duracao">{t('procf.duration')}</label>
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
          <Input
            label={t('procf.promoPrice')}
            type="text"
            inputMode="numeric"
            value={values.precoPromocional != null ? numberToCurrency(values.precoPromocional) : ''}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '');
              update({ precoPromocional: digits ? parseCurrency(e.target.value) : null });
            }}
            leftIcon={<span className="text-sm font-semibold">R$</span>}
            placeholder="0,00"
            hint={temPromo ? undefined : t('procf.promoHint')}
            className="num"
            error={
              values.precoPromocional != null && values.precoPromocional >= values.preco
                ? t('procf.promoLessThanPrice')
                : undefined
            }
          />
          {temPromo && (
            <div className="anim-swap grid grid-cols-2 gap-3">
              <Input
                label={t('procf.promoStart')}
                type="date"
                value={values.dataInicioPromocao ?? ''}
                onChange={(e) => update({ dataInicioPromocao: e.target.value || null })}
              />
              <Input
                label={t('procf.promoEnd')}
                type="date"
                value={values.dataFimPromocao ?? ''}
                onChange={(e) => update({ dataFimPromocao: e.target.value || null })}
              />
            </div>
          )}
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
          <p className="text-base font-semibold text-primary">{t('procf.activeProcedure')}</p>
          <p className="text-sm text-ink-muted">{values.ativo ? t('procf.activeOn') : t('procf.activeOff')}</p>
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
    dataInicioPromocao: model?.dataInicioPromocao ? model.dataInicioPromocao.slice(0, 10) : null,
    dataFimPromocao: model?.dataFimPromocao ? model.dataFimPromocao.slice(0, 10) : null,
  };
}

export function validateProcedimento(v: ProcedimentoFormValues, t: TFn): string | null {
  if (v.nome.trim().length < 2) return t('procf.invalidName');
  if (!v.categoriaId) return t('procf.selectCategory');
  if (v.preco <= 0) return t('procf.priceGtZero');
  if (v.duracaoMinutos < 5) return t('procf.invalidDuration');
  if (v.precoPromocional != null && v.precoPromocional >= v.preco)
    return t('procf.promoLessThanPrice');
  return null;
}
