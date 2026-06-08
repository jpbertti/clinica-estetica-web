import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  Key,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import type { PlanoModel } from '@/types/models';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import { cepMask, currency, phoneMask } from '@/utils/format';
import { cn } from '@/lib/cn';
import { registrarConsentimento } from '@/features/lgpd/consent';
import { useT } from '@/i18n';

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
}

type Step = 1 | 2 | 3 | 4;

export default function CadastroClinicaPage() {
  const navigate = useNavigate();
  const t = useT();
  const login = useAuth((s) => s.login);
  const setFromSlug = useClinicSelection((s) => s.setFromSlug);

  const [step, setStep] = useState<Step>(1);
  const [planos, setPlanos] = useState<PlanoModel[]>([]);
  const [loadingPlanos, setLoadingPlanos] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showPwd, setShowPwd] = useState(false);

  // Dados do dono
  const [ownerNome, setOwnerNome] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerTelefone, setOwnerTelefone] = useState('');

  // Dados da clínica
  const [clinicaNome, setClinicaNome] = useState('');
  const [clinicaSlug, setClinicaSlug] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [clinicaCep, setClinicaCep] = useState('');
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [clinicaRua, setClinicaRua] = useState('');
  const [clinicaNumero, setClinicaNumero] = useState('');
  const [clinicaBairro, setClinicaBairro] = useState('');
  const [clinicaCidade, setClinicaCidade] = useState('');
  const [clinicaUf, setClinicaUf] = useState('');
  const [clinicaDescricao, setClinicaDescricao] = useState('');

  // Plano
  const [planoId, setPlanoId] = useState<string>('');

  // LGPD — aceite obrigatório na revisão
  const [aceito, setAceito] = useState(false);

  // Errors
  const [errors, setErrors] = useState<Record<string, string>>({});

  /** Remove a mensagem de erro de um campo assim que o usuário começa a digitar. */
  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  useEffect(() => {
    (async () => {
      try {
        const list = await subscriptionsRepo.listAtivos();
        setPlanos(list);
        if (list.length > 0) setPlanoId(list[0].id);
      } catch (e: any) {
        toast.error(t('reg.loadPlansError') + (e?.message ?? ''));
      } finally {
        setLoadingPlanos(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-slug pelo nome da clínica (até o usuário editar manualmente)
  useEffect(() => {
    if (!slugManuallyEdited && clinicaNome) {
      setClinicaSlug(slugify(clinicaNome));
    }
  }, [clinicaNome, slugManuallyEdited]);

  const planoSelecionado = useMemo(
    () => planos.find((p) => p.id === planoId),
    [planos, planoId]
  );

  const validateStep = (s: Step): Record<string, string> => {
    const errs: Record<string, string> = {};
    if (s === 1) {
      if (!ownerNome.trim()) errs.ownerNome = t('reg.required');
      else if (ownerNome.trim().length < 3) errs.ownerNome = t('reg.nameShort');
      if (!ownerEmail.trim()) errs.ownerEmail = t('reg.required');
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail.trim()))
        errs.ownerEmail = t('cli.perfil.invalidEmail');
      if (!ownerPassword) errs.ownerPassword = t('reg.required');
      else if (ownerPassword.length < 6)
        errs.ownerPassword = t('reg.pwdMin6');
      if (!ownerTelefone.trim()) errs.ownerTelefone = t('reg.required');
      else if (ownerTelefone.replace(/\D/g, '').length < 10)
        errs.ownerTelefone = t('cli.perfil.invalidPhone');
    }
    if (s === 2) {
      if (!clinicaNome.trim()) errs.clinicaNome = t('reg.required');
      if (!clinicaSlug.trim()) errs.clinicaSlug = t('reg.required');
      else if (!/^[a-z0-9-]+$/.test(clinicaSlug))
        errs.clinicaSlug = t('reg.slugRule');
      if (!clinicaCidade.trim()) errs.clinicaCidade = t('reg.required');
      if (!clinicaUf.trim() || clinicaUf.length !== 2)
        errs.clinicaUf = t('reg.ufRule');
    }
    if (s === 3) {
      if (!planoId) errs.plano = t('reg.choosePlan');
    }
    return errs;
  };

  // Busca Cidade/UF no ViaCEP a partir do CEP (8 dígitos).
  const buscarCep = async (cepDigits: string) => {
    setBuscandoCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cepDigits}/json/`);
      const data = await res.json();
      if (data?.erro) {
        toast.error(t('reg.cepNotFound'));
        return;
      }
      if (data?.logradouro) setClinicaRua(data.logradouro);
      if (data?.bairro) setClinicaBairro(data.bairro);
      if (data?.localidade) setClinicaCidade(data.localidade);
      if (data?.uf) setClinicaUf(String(data.uf).toUpperCase().slice(0, 2));
      // Limpa erros desses campos após preencher.
      setErrors((prev) => {
        const next = { ...prev };
        delete next.clinicaCidade;
        delete next.clinicaUf;
        return next;
      });
    } catch {
      toast.error(t('reg.cepError'));
    } finally {
      setBuscandoCep(false);
    }
  };

  const handleCepChange = (raw: string) => {
    const masked = cepMask(raw);
    setClinicaCep(masked);
    const digits = masked.replace(/\D/g, '');
    if (digits.length === 8) buscarCep(digits);
  };

  const handleNext = () => {
    const errs = validateStep(step);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error(t('reg.fillRequired'));
      return;
    }
    setStep((step + 1) as Step);
  };

  const handleBack = () => {
    setErrors({});
    setStep((step - 1) as Step);
  };

  // Monta o endereço completo a partir de rua, número, bairro, cidade e UF.
  const montarEndereco = () => {
    const linha1 = [clinicaRua.trim(), clinicaNumero.trim()].filter(Boolean).join(', ');
    const cidadeUf = [clinicaCidade.trim(), clinicaUf.trim().toUpperCase()]
      .filter(Boolean)
      .join(' - ');
    return [linha1, clinicaBairro.trim(), cidadeUf].filter(Boolean).join(' - ');
  };

  const handleSubmit = async () => {
    if (!aceito) {
      toast.error(t('reg.mustAccept'));
      return;
    }
    setSubmitting(true);
    try {
      const { clinicaId } = await subscriptionsRepo.registerClinicOwner({
        ownerNome: ownerNome.trim(),
        ownerEmail: ownerEmail.trim(),
        ownerPassword,
        ownerTelefone: ownerTelefone.trim(),
        clinicaNome: clinicaNome.trim(),
        clinicaSlug: clinicaSlug.trim(),
        clinicaCidade: clinicaCidade.trim(),
        clinicaUf: clinicaUf.trim().toUpperCase(),
        clinicaDescricao: clinicaDescricao.trim(),
        planoId,
        trialDias: 14,
      });
      // Auto-login
      await login(ownerEmail.trim(), ownerPassword);
      // Registra o consentimento (LGPD)
      await registrarConsentimento(ownerEmail.trim(), 'cadastro_clinica');
      // Grava o endereço completo na config (RLS exige estar logado como admin).
      const endereco = montarEndereco();
      if (endereco) {
        try {
          await subscriptionsRepo.setClinicEndereco(clinicaId, {
            endereco,
            cep: clinicaCep.trim(),
            rua: clinicaRua.trim(),
            numero: clinicaNumero.trim(),
            bairro: clinicaBairro.trim(),
            cidade: clinicaCidade.trim(),
            uf: clinicaUf.trim().toUpperCase(),
          });
        } catch {
          // Não bloqueia o cadastro; o endereço pode ser ajustado depois nas configurações.
        }
      }
      // Seleciona a clínica recém-criada (pra navegação posterior se precisar)
      await setFromSlug(clinicaSlug.trim());
      toast.success(t('reg.success'));
      navigate('/admin', { replace: true });
    } catch (e: any) {
      const msg = e?.message ?? t('reg.submitError');
      toast.error(msg);
      // Se o erro é de e-mail ou slug duplicado, volta pra o step relevante
      if (msg.includes('E-mail')) setStep(1);
      else if (msg.includes('Slug')) setStep(2);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-divider bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline">
            <ChevronLeft className="h-4 w-4" />
            {t('common.voltar')}
          </Link>
          <h1 className="font-display text-lg font-bold text-primary md:text-xl">
            {t('reg.title')}
          </h1>
          <Link to="/login" className="text-sm font-semibold text-primary hover:underline">
            {t('reg.haveAccount')}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 md:px-6">
        <StepIndicator step={step} />

        <div className="mt-6">
          {step === 1 && (
            <Card>
              <h2 className="mb-1 font-display text-xl font-bold text-primary">
                {t('reg.step1Title')}
              </h2>
              <p className="mb-5 text-sm text-ink-muted">
                {t('reg.step1Sub')}
              </p>
              <div className="space-y-3">
                <Input
                  label={t('sup.fullName')}
                  value={ownerNome}
                  onChange={(e) => {
                    setOwnerNome(e.target.value);
                    clearError('ownerNome');
                  }}
                  leftIcon={<UserIcon className="h-4 w-4" />}
                  placeholder={t('reg.namePlaceholder')}
                  error={errors.ownerNome}
                />
                <Input
                  label={t('sup.email')}
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => {
                    setOwnerEmail(e.target.value);
                    clearError('ownerEmail');
                  }}
                  leftIcon={<Mail className="h-4 w-4" />}
                  placeholder={t('reg.emailPlaceholder')}
                  error={errors.ownerEmail}
                />
                <Input
                  label={t('reg.pwdLabel')}
                  type={showPwd ? 'text' : 'password'}
                  value={ownerPassword}
                  onChange={(e) => {
                    setOwnerPassword(e.target.value);
                    clearError('ownerPassword');
                  }}
                  leftIcon={<Key className="h-4 w-4" />}
                  placeholder={t('reg.pwdPlaceholder')}
                  rightIcon={
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="pointer-events-auto text-ink-muted"
                    >
                      {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }
                  error={errors.ownerPassword}
                />
                <Input
                  label={t('reg.phoneLabel')}
                  value={ownerTelefone}
                  onChange={(e) => {
                    setOwnerTelefone(phoneMask(e.target.value));
                    clearError('ownerTelefone');
                  }}
                  leftIcon={<Phone className="h-4 w-4" />}
                  placeholder="(00) 00000-0000"
                  error={errors.ownerTelefone}
                />
              </div>
            </Card>
          )}

          {step === 2 && (
            <Card>
              <h2 className="mb-1 font-display text-xl font-bold text-primary">
                {t('reg.step2Title')}
              </h2>
              <p className="mb-5 text-sm text-ink-muted">
                {t('reg.step2Sub')}
              </p>
              <div className="space-y-3">
                <Input
                  label={t('sup.commercialName')}
                  value={clinicaNome}
                  onChange={(e) => {
                    setClinicaNome(e.target.value);
                    clearError('clinicaNome');
                  }}
                  leftIcon={<Building2 className="h-4 w-4" />}
                  placeholder={t('reg.clinicNamePlaceholder')}
                  error={errors.clinicaNome}
                />
                <Input
                  label={t('reg.slugLabel')}
                  value={clinicaSlug}
                  onChange={(e) => {
                    setSlugManuallyEdited(true);
                    setClinicaSlug(slugify(e.target.value));
                    clearError('clinicaSlug');
                  }}
                  hint={`${t('reg.slugHintPrefix')}/c/${clinicaSlug || t('reg.slugFallback')}`}
                  error={errors.clinicaSlug}
                />
                <Input
                  label="CEP"
                  value={clinicaCep}
                  onChange={(e) => handleCepChange(e.target.value)}
                  leftIcon={<MapPin className="h-4 w-4" />}
                  rightIcon={
                    buscandoCep ? (
                      <Loader2 className="h-4 w-4 animate-spin text-accent" />
                    ) : undefined
                  }
                  placeholder="00000-000"
                  inputMode="numeric"
                  hint={t('reg.cepHint')}
                />
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <Input
                      label={t('reg.street')}
                      value={clinicaRua}
                      onChange={(e) => setClinicaRua(e.target.value)}
                      leftIcon={<MapPin className="h-4 w-4" />}
                      placeholder={t('reg.streetPlaceholder')}
                    />
                  </div>
                  <Input
                    label={t('reg.number')}
                    value={clinicaNumero}
                    onChange={(e) => setClinicaNumero(e.target.value)}
                    placeholder="Nº"
                    inputMode="numeric"
                  />
                </div>
                <Input
                  label={t('reg.district')}
                  value={clinicaBairro}
                  onChange={(e) => setClinicaBairro(e.target.value)}
                  leftIcon={<MapPin className="h-4 w-4" />}
                  placeholder={t('reg.districtPlaceholder')}
                />
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <Input
                      label={t('sup.city')}
                      value={clinicaCidade}
                      onChange={(e) => {
                        setClinicaCidade(e.target.value);
                        clearError('clinicaCidade');
                      }}
                      leftIcon={<MapPin className="h-4 w-4" />}
                      error={errors.clinicaCidade}
                    />
                  </div>
                  <Input
                    label="UF"
                    maxLength={2}
                    value={clinicaUf}
                    onChange={(e) => {
                      setClinicaUf(e.target.value.toUpperCase().slice(0, 2));
                      clearError('clinicaUf');
                    }}
                    error={errors.clinicaUf}
                  />
                </div>
                <div>
                  <label className="label">{t('mod.descLabel')}</label>
                  <textarea
                    rows={3}
                    className="input-field resize-none"
                    value={clinicaDescricao}
                    onChange={(e) => setClinicaDescricao(e.target.value)}
                    placeholder={t('reg.descPlaceholder')}
                  />
                </div>
              </div>
            </Card>
          )}

          {step === 3 && (
            <div>
              <h2 className="mb-1 text-center font-display text-2xl font-bold text-primary">
                {t('reg.step3Title')}
              </h2>
              <p className="mb-6 text-center text-sm text-ink-muted">
                {t('reg.step3Sub')}
              </p>
              {loadingPlanos ? (
                <Loading />
              ) : (
                <div className="grid gap-4 md:grid-cols-3">
                  {planos.map((p) => (
                    <PlanoCard
                      key={p.id}
                      plano={p}
                      selected={planoId === p.id}
                      onSelect={() => setPlanoId(p.id)}
                    />
                  ))}
                </div>
              )}
              {errors.plano && (
                <p className="mt-3 text-center text-sm font-semibold text-status-error">
                  {errors.plano}
                </p>
              )}
            </div>
          )}

          {step === 4 && planoSelecionado && (
            <Card>
              <h2 className="mb-1 font-display text-xl font-bold text-primary">
                {t('reg.step4Title')}
              </h2>
              <p className="mb-5 text-sm text-ink-muted">
                {t('reg.step4SubA')}<b>{t('reg.trial14')}</b>{t('reg.step4SubB')}<b>{planoSelecionado.nome}</b>{t('reg.step4SubC')}
              </p>

              <div className="space-y-4">
                <SummarySection
                  title={t('reg.step1Title')}
                  items={[
                    [t('reg.name'), ownerNome],
                    [t('sup.email'), ownerEmail],
                    [t('cli.perfil.fieldPhone'), ownerTelefone],
                  ]}
                  onEdit={() => setStep(1)}
                />
                <SummarySection
                  title={t('reg.step2Title')}
                  items={[
                    [t('reg.name'), clinicaNome],
                    [t('reg.publicUrl'), `/c/${clinicaSlug}`],
                    [t('cli.svcs.address'), montarEndereco() || '—'],
                    [t('sup.city'), `${clinicaCidade}, ${clinicaUf}`],
                    [t('sup.description'), clinicaDescricao || '—'],
                  ]}
                  onEdit={() => setStep(2)}
                />
                <SummarySection
                  title={t('reg.plan')}
                  items={[
                    [t('reg.plan'), planoSelecionado.nome],
                    [t('reg.priceAfterTrial'), `${currency(planoSelecionado.precoMensal)}${t('reg.perMonth')}`],
                    [t('reg.freeTrial'), t('reg.days14')],
                  ]}
                  onEdit={() => setStep(3)}
                />

                <label className="flex items-start gap-2 text-sm text-ink-muted">
                  <input
                    type="checkbox"
                    checked={aceito}
                    onChange={(e) => setAceito(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  <span>
                    {t('reg.acceptA')}
                    <Link to="/privacidade" target="_blank" className="font-semibold text-primary hover:underline">
                      {t('legal.privacyTitle')}
                    </Link>
                    {t('reg.acceptMid')}
                    <Link to="/termos" target="_blank" className="font-semibold text-primary hover:underline">
                      {t('legal.termsTitle')}
                    </Link>
                    {t('reg.acceptB')}
                  </span>
                </label>
              </div>
            </Card>
          )}
        </div>

        {/* Navegação */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {step > 1 ? (
            <Button
              variant="text"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={handleBack}
              disabled={submitting}
            >
              {t('common.voltar')}
            </Button>
          ) : (
            <span />
          )}
          {step < 4 ? (
            <Button
              rightIcon={<ArrowRight className="h-4 w-4" />}
              onClick={handleNext}
              disabled={loadingPlanos && step === 3}
            >
              {t('reg.continue')}
            </Button>
          ) : (
            <Button
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
              onClick={handleSubmit}
              loading={submitting}
            >
              {t('reg.createAccount')}
            </Button>
          )}
        </div>
      </main>
    </div>
  );
}

/* ============== Sub-components ============== */

function StepIndicator({ step }: { step: Step }) {
  const t = useT();
  const steps = [t('reg.stepAccount'), t('reg.stepClinic'), t('reg.stepPlan'), t('reg.stepReview')];
  return (
    <ol className="flex items-center justify-between gap-2">
      {steps.map((label, i) => {
        const n = (i + 1) as Step;
        const active = n === step;
        const done = n < step;
        return (
          <li key={label} className="flex flex-1 items-center gap-2">
            <div
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                done && 'bg-primary text-white',
                active && 'bg-accent text-white',
                !done && !active && 'bg-divider/40 text-ink-muted'
              )}
            >
              {done ? <Check className="h-4 w-4" /> : n}
            </div>
            <span
              className={cn(
                'truncate text-xs font-semibold uppercase tracking-widest',
                active ? 'text-primary' : 'text-ink-muted'
              )}
            >
              {label}
            </span>
            {n < steps.length && (
              <div className="ml-1 hidden h-px flex-1 bg-divider md:block" />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function PlanoCard({
  plano,
  selected,
  onSelect,
}: {
  plano: PlanoModel;
  selected: boolean;
  onSelect: () => void;
}) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'flex flex-col rounded-2xl bg-white p-5 text-left shadow-card transition hover:shadow-elev',
        selected && 'ring-2 ring-primary'
      )}
    >
      <div className="flex items-start justify-between">
        <h3 className="font-display text-xl font-bold text-primary">{plano.nome}</h3>
        {selected && (
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white">
            <Check className="h-4 w-4" />
          </span>
        )}
      </div>
      {plano.descricao && (
        <p className="mt-1 text-sm text-ink-muted">{plano.descricao}</p>
      )}
      <p className="mt-4">
        {plano.precoOriginal != null && plano.precoOriginal > plano.precoMensal && (
          <span className="mr-2 align-middle text-sm font-semibold text-ink-muted line-through">
            {currency(plano.precoOriginal)}
          </span>
        )}
        <span className="font-display text-3xl font-bold text-primary">
          {currency(plano.precoMensal)}
        </span>
        <span className="ml-1 text-sm text-ink-muted">{t('reg.perMonth')}</span>
      </p>
      <ul className="mt-4 flex-1 space-y-2">
        {plano.recursos.map((r, i) => (
          <li key={i} className="flex items-start gap-2 text-sm text-ink">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
            {r}
          </li>
        ))}
      </ul>
    </button>
  );
}

function SummarySection({
  title,
  items,
  onEdit,
}: {
  title: string;
  items: Array<[string, string]>;
  onEdit: () => void;
}) {
  const t = useT();
  return (
    <div className="rounded-xl border border-divider bg-bg p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-widest text-accent">{title}</p>
        <button
          type="button"
          onClick={onEdit}
          className="text-xs font-semibold text-primary hover:underline"
        >
          {t('ana.edit')}
        </button>
      </div>
      <dl className="grid grid-cols-1 gap-1 text-sm md:grid-cols-2">
        {items.map(([k, v]) => (
          <div key={k} className="flex items-baseline gap-2">
            <dt className="shrink-0 text-ink-muted">{k}:</dt>
            <dd className="font-semibold text-ink truncate">{v || '—'}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
