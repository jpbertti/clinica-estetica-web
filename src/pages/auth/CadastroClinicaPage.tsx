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
  Gift,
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
import type { CicloCobranca, PlanoModel, PlanoPrecoCicloModel } from '@/types/models';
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

const MESES_CICLO: Record<CicloCobranca, number> = { mensal: 1, semestral: 6, anual: 12 };

export default function CadastroClinicaPage() {
  const navigate = useNavigate();
  const t = useT();
  const login = useAuth((s) => s.login);
  const setFromSlug = useClinicSelection((s) => s.setFromSlug);

  const [step, setStep] = useState<Step>(1);
  const [planos, setPlanos] = useState<PlanoModel[]>([]);
  const [precosCiclo, setPrecosCiclo] = useState<PlanoPrecoCicloModel[]>([]);
  const [cycle, setCycle] = useState<CicloCobranca>('anual');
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

  // Pular a escolha do plano → testa a melhor versão (Empresarial). Trial = 30 dias
  // tanto escolhendo um plano quanto pulando.
  const [skipModalOpen, setSkipModalOpen] = useState(false);
  const [planSkipped, setPlanSkipped] = useState(false);
  const trialDias = 30;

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
        const [list, precos] = await Promise.all([
          subscriptionsRepo.listAtivos(),
          subscriptionsRepo.listPrecosCiclo().catch(() => [] as PlanoPrecoCicloModel[]),
        ]);
        setPlanos(list);
        setPrecosCiclo(precos);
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

  // Melhor plano (último por ordem) — usado ao "pular" a escolha (trial completo).
  const melhorPlano = useMemo(
    () => (planos.length ? planos[planos.length - 1] : undefined),
    [planos]
  );

  // Preço de um plano no ciclo escolhido (fonte: planos_precos_ciclo; cai no
  // preço do plano se a tabela não tiver a linha).
  const precoDoPlano = (p: PlanoModel, ciclo: CicloCobranca) => {
    const row = precosCiclo.find((x) => x.planoId === p.id && x.ciclo === ciclo);
    if (row) return { mensal: row.precoMensal, original: row.precoMensalOriginal };
    return { mensal: p.precoMensal, original: p.precoOriginal };
  };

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

  // Step 3: escolher um plano vai direto pra revisão (trial padrão de 14 dias).
  const handleChoosePlan = (id: string) => {
    setPlanoId(id);
    setPlanSkipped(false);
    setErrors({});
    setStep(4);
  };

  // Step 3: pular a escolha → 30 dias testando a MELHOR versão (plano Empresarial).
  const handleSkipPlan = () => {
    setPlanSkipped(true);
    if (melhorPlano) setPlanoId(melhorPlano.id);
    setSkipModalOpen(false);
    setErrors({});
    setStep(4);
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
        trialDias,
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

      <main className="mx-auto max-w-5xl px-4 py-8 md:px-6">
        <div className="mx-auto max-w-3xl">
          <StepIndicator step={step} />
        </div>

        <div className="mt-6">
          {step === 1 && (
            <Card className="mx-auto max-w-2xl">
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
            <Card className="mx-auto max-w-2xl">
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
              <p className="text-center text-sm text-ink-muted">
                {t('reg.step3Sub')}
              </p>
              <p className="mb-6 text-center text-xs font-semibold text-accent">
                {t('reg.skipHintTrial')}
              </p>

              {/* Ciclo: mensal / semestral / anual */}
              {!loadingPlanos && (
                <div className="mb-8 flex justify-center">
                  <div className="inline-flex items-center gap-1 rounded-full border border-divider bg-white p-1 shadow-card">
                    {(
                      [
                        { key: 'mensal', label: t('lp.plans.monthly') },
                        { key: 'semestral', label: t('lp.plans.semestral') },
                        { key: 'anual', label: t('lp.plans.annual'), badge: t('lp.plans.annualBadge') },
                      ] as { key: CicloCobranca; label: string; badge?: string }[]
                    ).map((c) => {
                      const on = cycle === c.key;
                      return (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => setCycle(c.key)}
                          className={cn(
                            'inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold transition',
                            on ? 'bg-primary text-white shadow-card' : 'text-ink-muted hover:text-primary'
                          )}
                        >
                          {c.label}
                          {c.badge && (
                            <span
                              className={cn(
                                'rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                                on ? 'bg-white/20 text-white' : 'bg-soft-gold text-accent'
                              )}
                            >
                              {c.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {loadingPlanos ? (
                <Loading />
              ) : (
                <div className="grid items-stretch gap-5 md:grid-cols-3">
                  {planos.map((p) => (
                    <PlanoCard
                      key={p.id}
                      plano={p}
                      cycle={cycle}
                      price={precoDoPlano(p, cycle)}
                      selected={planoId === p.id && !planSkipped}
                      onSelect={() => {
                        setPlanoId(p.id);
                        setPlanSkipped(false);
                      }}
                      onChoose={() => handleChoosePlan(p.id)}
                    />
                  ))}
                </div>
              )}
              {errors.plano && (
                <p className="mt-3 text-center text-sm font-semibold text-status-error">
                  {errors.plano}
                </p>
              )}

              {/* Card: pular a escolha do plano (ganha 30 dias grátis) */}
              <button
                type="button"
                onClick={() => setSkipModalOpen(true)}
                className="group mt-6 flex w-full items-center justify-between gap-4 rounded-2xl border border-dashed border-divider bg-white px-6 py-5 text-left shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:border-accent hover:shadow-elev"
              >
                <span className="flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-soft-gold text-accent transition group-hover:scale-110">
                    <Gift className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="block font-display text-base font-bold text-primary group-hover:text-accent">
                      {t('reg.skipStep')}
                    </span>
                    <span className="block text-xs text-ink-muted">{t('reg.skipHint')}</span>
                  </span>
                </span>
                <ArrowRight className="h-5 w-5 shrink-0 text-accent transition group-hover:translate-x-1" />
              </button>
            </div>
          )}

          {step === 4 && planoSelecionado && (
            <Card className="mx-auto max-w-2xl">
              <h2 className="mb-1 font-display text-xl font-bold text-primary">
                {t('reg.step4Title')}
              </h2>
              <p className="mb-5 text-sm text-ink-muted">
                {t('reg.step4SubA')}<b>{t('reg.trial30')}</b>{t('reg.step4SubB')}<b>{planoSelecionado.nome}</b>{t('reg.step4SubC')}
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
                  items={(() => {
                    const pr = precoDoPlano(planoSelecionado, cycle);
                    const totalSel = pr.mensal * MESES_CICLO[cycle];
                    const cicloLabel =
                      cycle === 'mensal'
                        ? t('lp.plans.monthly')
                        : cycle === 'semestral'
                          ? t('lp.plans.semestral')
                          : t('lp.plans.annual');
                    const rows: Array<[string, string]> = [
                      [t('reg.plan'), planoSelecionado.nome],
                      [t('reg.cycle'), cicloLabel],
                      [t('reg.priceAfterTrial'), `${currency(pr.mensal)}${t('reg.perMonth')}`],
                    ];
                    if (cycle !== 'mensal') rows.push([t('reg.totalPeriod'), currency(totalSel)]);
                    rows.push([t('reg.freeTrial'), t('reg.days30')]);
                    return rows;
                  })()}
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
          {step < 3 ? (
            <Button
              rightIcon={<ArrowRight className="h-4 w-4" />}
              onClick={handleNext}
            >
              {t('reg.continue')}
            </Button>
          ) : step === 4 ? (
            <Button
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
              onClick={handleSubmit}
              loading={submitting}
            >
              {t('reg.createAccount')}
            </Button>
          ) : (
            <span />
          )}
        </div>
      </main>

      <SkipTrialModal
        open={skipModalOpen}
        planoNome={melhorPlano?.nome}
        onClose={() => setSkipModalOpen(false)}
        onConfirm={handleSkipPlan}
      />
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
  cycle,
  price,
  selected,
  onSelect,
  onChoose,
}: {
  plano: PlanoModel;
  cycle: CicloCobranca;
  price: { mensal: number; original: number | null };
  selected: boolean;
  onSelect: () => void;
  onChoose: () => void;
}) {
  const t = useT();
  const hasPromo = price.original != null && price.original > price.mensal;
  const total = price.mensal * MESES_CICLO[cycle];
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        'relative flex h-full cursor-pointer flex-col rounded-3xl bg-white p-7 text-left shadow-card transition-all duration-300',
        'ring-offset-2 ring-offset-bg',
        selected
          ? '-translate-y-1 ring-2 ring-accent shadow-elev'
          : 'ring-1 ring-transparent hover:-translate-y-1 hover:shadow-elev hover:ring-2 hover:ring-accent/40'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-display text-2xl font-bold text-primary">{plano.nome}</h3>
        <span
          className={cn(
            'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-all duration-300',
            selected ? 'scale-100 bg-accent text-white shadow-card' : 'scale-90 bg-soft-gold text-accent'
          )}
        >
          <Check className="h-4 w-4" />
        </span>
      </div>
      {plano.descricao && (
        <p className="mt-1 min-h-[2.75rem] text-sm text-ink-muted">{plano.descricao}</p>
      )}

      {/* Preço: promoção em destaque, valor cheio riscado embaixo */}
      <div className="mt-5">
        <div className="flex items-end gap-1.5">
          <span className="font-display text-4xl font-bold text-primary">
            {currency(price.mensal)}
          </span>
          <span className="mb-1.5 text-sm text-ink-muted">{t('reg.perMonth')}</span>
        </div>
        {hasPromo && (
          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-sm font-semibold text-ink-muted line-through">
              {t('reg.priceFrom')} {currency(price.original!)}
            </span>
            <span className="rounded-full bg-soft-gold px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
              {t('reg.promo')}
            </span>
          </div>
        )}
        {cycle !== 'mensal' && (
          <p className="mt-1.5 text-xs text-ink-muted">
            {cycle === 'semestral' ? t('lp.plans.billedSemiannually') : t('lp.plans.billedAnnually')}{' '}
            {currency(total)}
          </p>
        )}
      </div>

      <ul className="mt-5 flex-1 space-y-2">
        {plano.recursos.map((r, i) => (
          <li key={i} className="flex items-start gap-2 text-sm text-ink">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
            <span className="leading-snug">{r}</span>
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onChoose();
        }}
        className={cn(
          'mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition',
          selected
            ? 'bg-accent text-white shadow-card hover:opacity-90'
            : 'border border-primary/20 text-primary hover:bg-primary/5'
        )}
      >
        {t('reg.choose')} <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Modal de confirmação ao pular a escolha do plano (ganha 30 dias grátis). */
function SkipTrialModal({
  open,
  planoNome,
  onClose,
  onConfirm,
}: {
  open: boolean;
  planoNome?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useT();
  if (!open) return null;
  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + 30);
  const fmt = (d: Date) =>
    d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white p-6 shadow-elev md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-soft-gold text-accent">
          <Gift className="h-7 w-7" />
        </div>
        <h3 className="mt-4 text-center font-display text-xl font-bold text-primary">
          {t('reg.skipModalTitle')}
        </h3>
        <p className="mt-2 text-center text-sm text-ink-muted">{t('reg.skipModalDesc')}</p>

        <div className="mt-5 rounded-2xl border border-accent/30 bg-soft-gold/40 p-4">
          <p className="text-center text-xs font-bold uppercase tracking-widest text-accent">
            {t('reg.trial30')}
            {planoNome ? ` · ${t('reg.plan')} ${planoNome}` : ''}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 text-center">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-ink-muted">
                {t('reg.trialStartsAt')}
              </p>
              <p className="mt-1 text-sm font-bold text-primary">{fmt(start)}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-ink-muted">
                {t('reg.trialEndsAt')}
              </p>
              <p className="mt-1 text-sm font-bold text-primary">{fmt(end)}</p>
            </div>
          </div>
        </div>

        <p className="mt-4 rounded-xl bg-bg px-3 py-2.5 text-center text-xs text-ink-muted">
          {t('reg.skipModalWarn')}
        </p>

        <div className="mt-5 flex flex-col gap-2">
          <Button leftIcon={<Gift className="h-4 w-4" />} onClick={onConfirm}>
            {t('reg.skipConfirm')}
          </Button>
          <Button variant="text" onClick={onClose}>
            {t('reg.skipCancel')}
          </Button>
        </div>
      </div>
    </div>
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
