/**
 * Formulário compartilhado por AdminAdd/EditProcedimentoPage.
 * Stand-alone — apenas controla state, salvamento é do parent.
 */
import { useEffect, useRef, useState } from 'react';
import { Camera, Clock, DollarSign, Image as ImageIcon, Sparkles, Tag } from 'lucide-react';
import { Card } from '@/components/ui/Card';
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

  return (
    <div className="grid gap-6 md:grid-cols-3">
      <Card className="flex flex-col items-center md:col-span-1">
        <div className="relative">
          <div className="h-32 w-32 overflow-hidden rounded-full border-4 border-white shadow-elev">
            {imagePreview || values.imagemUrl ? (
              <img src={imagePreview ?? values.imagemUrl ?? ''} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-soft-green">
                <Sparkles className="h-12 w-12 text-primary" />
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="absolute bottom-0 right-0 flex h-10 w-10 items-center justify-center rounded-full border-4 border-white bg-accent text-white shadow-card hover:opacity-90"
          >
            <Camera className="h-4 w-4" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => onImageFile(e.target.files?.[0] ?? null)}
          />
        </div>
        <p className="mt-4 text-center text-xs text-ink-muted">{t('procf.photoHint')}</p>

        <div className="mt-6 w-full rounded-lg bg-bg px-4 py-3">
          <label className="flex items-center justify-between text-sm">
            <span className="font-semibold text-primary">{t('procf.activeProcedure')}</span>
            <input
              type="checkbox"
              checked={values.ativo}
              onChange={(e) => update({ ativo: e.target.checked })}
              className="h-5 w-5 accent-primary"
            />
          </label>
        </div>
      </Card>

      <div className="space-y-4 md:col-span-2">
        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">{t('procf.dataTitle')}</h3>
          <div className="space-y-3">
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
              <label className="label">{t('procf.category')}</label>
              <select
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
              <label className="label">{t('procf.description')}</label>
              <textarea
                value={values.descricao}
                onChange={(e) => update({ descricao: e.target.value })}
                rows={4}
                className="input-field resize-none"
                placeholder={t('procf.descPlaceholder')}
              />
            </div>
          </div>
        </Card>

        <Card>
          <h3 className="mb-3 font-display text-lg text-primary">{t('procf.priceDuration')}</h3>
          <div className="grid gap-3 md:grid-cols-3">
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
              leftIcon={<DollarSign className="h-4 w-4" />}
              placeholder="0,00"
            />
            <Input
              label={t('procf.promoPrice')}
              type="text"
              inputMode="numeric"
              value={
                values.precoPromocional != null
                  ? numberToCurrency(values.precoPromocional)
                  : ''
              }
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '');
                update({ precoPromocional: digits ? parseCurrency(e.target.value) : null });
              }}
              leftIcon={<DollarSign className="h-4 w-4" />}
              placeholder="0,00"
              hint={t('common.optional')}
            />
            <div>
              <label className="label">
                <Clock className="mr-1 inline h-3 w-3" /> {t('procf.duration')}
              </label>
              <select
                value={values.duracaoMinutos}
                onChange={(e) => update({ duracaoMinutos: Number(e.target.value) })}
                className="input-field"
              >
                {durationsWithCurrent.map((d) => (
                  <option key={d} value={d}>
                    {d} min
                  </option>
                ))}
              </select>
            </div>
          </div>

          {values.precoPromocional != null && values.precoPromocional > 0 && (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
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

          {values.precoPromocional != null && values.precoPromocional >= values.preco && (
            <p className="mt-2 text-xs text-status-error">
              {t('procf.promoLessThanPrice')}
            </p>
          )}
        </Card>
      </div>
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
