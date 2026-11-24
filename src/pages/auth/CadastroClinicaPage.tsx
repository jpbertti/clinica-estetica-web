import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Building2,
  Check,
  Eye,
  EyeOff,
  Gift,
  Key,
  Link as LinkIcon,
  Mail,
  MapPin,
  Phone,
  User as UserIcon,
} from 'lucide-react';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import type { CicloCobranca, PlanoModel, PlanoPrecoCicloModel } from '@/types/models';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { Tabs } from '@/components/ui/Tabs';
import { Spinner } from '@/components/ui/Spinner';
import { Loading } from '@/components/common/Loading';
import { FlowSteps } from '@/components/common/FlowSteps';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { cepMask, currency, phoneMask } from '@/utils/format';
import { cn } from '@/lib/cn';
import { registrarConsentimento } from '@/features/lgpd/consent';
import { useT } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';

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

const PASSOS = ['conta', 'clinica', 'plano', 'revisao'] as const;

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
      const res = await fetch(`https://viacep.com.br/ws/${cepDigits}/json/`, {
        signal: AbortSignal.timeout(8_000),
      });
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
      // O erro já aparece embaixo de cada campo: leva o foco ao primeiro, sem aviso por cima.
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setStep((step + 1) as Step);
  };

  // Cada passo começa do topo.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step]);

  const handleBack = () => {
    setErrors({});
    setStep((step - 1) as Step);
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

  const cicloLabel = (c: CicloCobranca) =>
    c === 'mensal' ? t('lp.plans.monthly') : c === 'semestral' ? t('lp.plans.semestral') : t('lp.plans.annual');

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <div className="gutter mx-auto w-full max-w-xl flex-1 pt-6">
        <FlowSteps passos={PASSOS} atual={PASSOS[step - 1]} />
        <PageHeader back={step > 1 ? handleBack : '/'} fit title={t('reg.title')} />

        <div key={step} className="anim-page">
          {step === 1 && (
            <section>
              <SectionTitle eyebrow={t('reg.eyebrow1')} title={t('reg.step1Title')} sub={t('reg.step1Sub')} />
              <div className="space-y-4">
                <Input
                  label={t('sup.fullName')}
                  value={ownerNome}
                  onChange={(e) => {
                    setOwnerNome(e.target.value);
                    clearError('ownerNome');
                  }}
                  leftIcon={<UserIcon className="h-4 w-4" />}
                  placeholder={t('reg.namePlaceholder')}
                  autoComplete="name"
                  error={errors.ownerNome}
                />
                <Input
                  label={t('sup.email')}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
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
                  autoComplete="new-password"
                  value={ownerPassword}
                  onChange={(e) => {
                    setOwnerPassword(e.target.value);
                    clearError('ownerPassword');
                  }}
                  leftIcon={<Key className="h-4 w-4" />}
                  rightIcon={
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      aria-label={showPwd ? t('proff.hidePwd') : t('proff.showPwd')}
                      className="pointer-events-auto text-ink-muted"
                    >
                      {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }
                  hint={t('reg.pwdHint')}
                  error={errors.ownerPassword}
                />
                <Input
                  label={t('reg.phoneLabel')}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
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
            </section>
          )}

          {step === 2 && (
            <>
              <section>
                <SectionTitle eyebrow={t('reg.eyebrow2')} title={t('reg.step2Title')} sub={t('reg.step2Sub')} />
                <div className="space-y-4">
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
                    leftIcon={<LinkIcon className="h-4 w-4" />}
                    autoCapitalize="none"
                    hint={`${t('reg.slugHintPrefix')}${window.location.host}/c/${clinicaSlug || t('reg.slugFallback')}`}
                    error={errors.clinicaSlug}
                  />
                  <Textarea
                    label={t('mod.descLabel')}
                    value={clinicaDescricao}
                    onChange={(e) => setClinicaDescricao(e.target.value)}
                    placeholder={t('reg.descPlaceholder')}
                  />
                </div>
              </section>

              <section className="mt-8">
                <SectionTitle eyebrow={t('reg.eyebrowEndereco')} title={t('reg.addressTitle')} />
                <div className="space-y-4">
                  <Input
                    label="CEP"
                    value={clinicaCep}
                    onChange={(e) => handleCepChange(e.target.value)}
                    leftIcon={<MapPin className="h-4 w-4" />}
                    rightIcon={buscandoCep ? <Spinner className="h-4 w-4" /> : undefined}
                    placeholder="00000-000"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    hint={t('reg.cepHint')}
                  />
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <Input
                        label={t('reg.street')}
                        value={clinicaRua}
                        onChange={(e) => setClinicaRua(e.target.value)}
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
                        error={errors.clinicaCidade}
                      />
                    </div>
                    <Input
                      label="UF"
                      maxLength={2}
                      autoCapitalize="characters"
                      value={clinicaUf}
                      onChange={(e) => {
                        setClinicaUf(e.target.value.toUpperCase().slice(0, 2));
                        clearError('clinicaUf');
                      }}
                      error={errors.clinicaUf}
                    />
                  </div>
                </div>
              </section>
            </>
          )}

          {step === 3 && (
            <section>
              <SectionTitle eyebrow={t('reg.eyebrow3')} title={t('reg.step3Title')} sub={t('reg.step3Sub')} />

              {loadingPlanos ? (
                <Loading />
              ) : (
                <>
                  <Tabs
                    items={(['mensal', 'semestral', 'anual'] as CicloCobranca[]).map((c) => ({ id: c, label: cicloLabel(c) }))}
                    value={cycle}
                    onChange={setCycle}
                  />
                  <p className="mt-2 text-xs text-ink-muted">{t('reg.annualHint')}</p>

                  <div role="radiogroup" aria-label={t('reg.step3Title')} className="anim-stagger mt-4 space-y-3">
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
                          clearError('plano');
                        }}
                      />
                    ))}
                  </div>
                  {errors.plano && (
                    <p className="mt-3 text-sm font-semibold text-status-error">{errors.plano}</p>
                  )}

                  {/* Pular a escolha: 30 dias na versão mais completa */}
                  <div className="mt-6 flex items-start gap-3 rounded-2xl bg-soft-gold/50 p-4">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-accent">
                      <Gift className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-primary">{t('reg.skipTitle')}</p>
                      <p className="text-xs text-ink-muted">{t('reg.skipHint')}</p>
                      <button type="button" onClick={() => setSkipModalOpen(true)} className="link-action mt-2 text-sm">
                        {t('reg.skipAction')}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {step === 4 && planoSelecionado && (
            <section>
              <SectionTitle
                eyebrow={t('reg.eyebrow4')}
                title={t('reg.step4Title')}
                sub={
                  <>
                    {t('reg.step4SubA')}
                    <b className="font-semibold text-ink">{t('reg.trial30')}</b>
                    {t('reg.step4SubB')}
                    <b className="font-semibold text-ink">{planoSelecionado.nome}</b>
                    {t('reg.step4SubC')}
                  </>
                }
              />

              <div className="divide-y divide-divider overflow-hidden rounded-2xl border border-divider bg-bg-card shadow-card">
                <SummarySection
                  title={t('reg.step1Title')}
                  onEdit={() => setStep(1)}
                  items={[
                    [t('reg.name'), ownerNome],
                    [t('sup.email'), ownerEmail],
                    [t('cli.perfil.fieldPhone'), ownerTelefone],
                  ]}
                />
                <SummarySection
                  title={t('reg.step2Title')}
                  onEdit={() => setStep(2)}
                  items={[
                    [t('reg.name'), clinicaNome],
                    [t('reg.slugLabel'), `${window.location.host}/c/${clinicaSlug}`],
                    [t('cli.svcs.address'), montarEndereco() || t('common.naoInformado')],
                    [t('sup.description'), clinicaDescricao || t('common.naoInformado')],
                  ]}
                />
                {(() => {
                  const pr = precoDoPlano(planoSelecionado, cycle);
                  const totalSel = pr.mensal * MESES_CICLO[cycle];
                  return (
                    <SummarySection
                      title={t('reg.plan')}
                      onEdit={() => setStep(3)}
                      items={[
                        [t('reg.plan'), t('reg.planLine', { plano: planoSelecionado.nome, ciclo: cicloLabel(cycle) })],
                        [t('reg.freeTrial'), t('reg.days30')],
                        [
                          t('reg.priceAfterTrial'),
                          `${currency(pr.mensal)}${t('reg.perMonth')}` +
                            (cycle !== 'mensal'
                              ? ` (${cycle === 'semestral' ? t('lp.plans.billedSemiannually') : t('lp.plans.billedAnnually')} ${currency(totalSel)})`
                              : ''),
                        ],
                      ]}
                    />
                  );
                })()}
              </div>
            </section>
          )}
        </div>
      </div>

      <StickyActionBar>
        <div className="mx-auto flex w-full max-w-xl flex-col gap-3">
          {step === 3 && planoSelecionado && !loadingPlanos && (
            <p key={`${planoId}-${cycle}`} className="anim-swap text-center text-sm font-semibold text-primary">
              {t('reg.selectedPlan', {
                plano: planoSelecionado.nome,
                preco: currency(precoDoPlano(planoSelecionado, cycle).mensal),
              })}
            </p>
          )}
          {step === 4 && (
            <label className="flex cursor-pointer items-start gap-3 text-sm text-ink-muted">
              <input
                type="checkbox"
                checked={aceito}
                onChange={(e) => setAceito(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
              />
              <span>
                {t('reg.acceptA')}
                <Link to="/privacidade" target="_blank" className="link-action">
                  {t('legal.privacyTitle')}
                </Link>
                {t('reg.acceptMid')}
                <Link to="/termos" target="_blank" className="link-action">
                  {t('legal.termsTitle')}
                </Link>
                {t('reg.acceptB')}
              </span>
            </label>
          )}
          {step < 4 ? (
            <Button size="lg" className="w-full" onClick={handleNext} disabled={step === 3 && loadingPlanos}>
              {t('reg.continue')}
            </Button>
          ) : (
            <Button size="lg" className="w-full" onClick={handleSubmit} loading={submitting} disabled={!aceito}>
              {t('reg.createAccount')}
            </Button>
          )}
          {step === 1 && (
            <p className="text-center text-sm text-ink-muted">
              {t('reg.haveAccountQ')}{' '}
              <Link to="/login" className="link-action">
                {t('reg.signIn')}
              </Link>
            </p>
          )}
        </div>
      </StickyActionBar>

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

/** Sobretítulo em itálico dourado + título em Playfair + apoio (DESIGN.md › Fluxo de reserva). */
function SectionTitle({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: ReactNode }) {
  return (
    <div className="mb-4">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{title}</h2>
      {sub && <p className="mt-1 text-sm text-ink-muted">{sub}</p>}
    </div>
  );
}

/** Cartão de plano: o cartão inteiro escolhe (rádio); preço em tinta, recursos com ✓. */
function PlanoCard({
  plano,
  cycle,
  price,
  selected,
  onSelect,
}: {
  plano: PlanoModel;
  cycle: CicloCobranca;
  price: { mensal: number; original: number | null };
  selected: boolean;
  onSelect: () => void;
}) {
  const t = useT();
  const hasPromo = price.original != null && price.original > price.mensal;
  const total = price.mensal * MESES_CICLO[cycle];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'press block w-full rounded-2xl border bg-bg-card p-5 text-left shadow-card transition-colors duration-fast',
        selected ? 'border-primary ring-[3px] ring-primary/15' : 'border-divider hover:border-primary/40',
      )}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn(
            'mt-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-fast',
            selected ? 'border-primary bg-primary text-white' : 'border-divider bg-white',
          )}
        >
          {selected && <Check className="h-3 w-3" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-lg font-semibold text-primary">{plano.nome}</p>
            <p className="shrink-0 text-ink">
              <span className="num text-xl font-bold">{currency(price.mensal)}</span>
              <span className="text-sm text-ink-muted">{t('reg.perMonth')}</span>
            </p>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            {plano.descricao ? <p className="text-sm text-ink-muted">{plano.descricao}</p> : <span />}
            {hasPromo && (
              <p className="num shrink-0 text-xs text-ink-muted line-through">{currency(price.original!)}</p>
            )}
          </div>
          {cycle !== 'mensal' && (
            <p className="mt-1 text-xs text-ink-muted">
              {cycle === 'semestral' ? t('lp.plans.billedSemiannually') : t('lp.plans.billedAnnually')}{' '}
              <span className="num">{currency(total)}</span>
            </p>
          )}
          {plano.recursos.length > 0 && (
            <ul className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 border-t border-divider pt-3 sm:grid-cols-2">
              {plano.recursos.map((r, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-ink">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="leading-snug">{r}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </button>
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
    d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '').replace(/ de /g, ' ');
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-panel max-w-md overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-soft-gold text-accent">
          <Gift className="h-7 w-7" />
        </div>
        <h3 className="mt-4 text-center font-display text-xl font-bold text-primary">{t('reg.skipModalTitle')}</h3>
        <p className="mt-2 text-center text-sm text-ink-muted">{t('reg.skipModalDesc')}</p>

        <div className="mt-5 rounded-2xl bg-soft-gold/50 p-4">
          <p className="text-center text-sm font-semibold text-primary">
            {planoNome ? t('reg.trialOn', { plano: planoNome }) : t('reg.trial30')}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 text-center">
            <div>
              <p className="meta-label">{t('reg.trialStartsAt')}</p>
              <p className="num mt-1 text-sm font-semibold text-ink">{fmt(start)}</p>
            </div>
            <div>
              <p className="meta-label">{t('reg.trialEndsAt')}</p>
              <p className="num mt-1 text-sm font-semibold text-ink">{fmt(end)}</p>
            </div>
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-ink-muted">{t('reg.skipModalWarn')}</p>

        <div className="mt-5 flex flex-col gap-2">
          <Button size="lg" onClick={onConfirm}>
            {t('reg.skipConfirm')}
          </Button>
          <Button variant="cancel" onClick={onClose}>
            {t('reg.skipCancel')}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Bloco da revisão: título do bloco + Editar; cada dado com o rótulo em cima e o valor inteiro embaixo. */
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
    <div className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <p className="font-display text-lg font-bold text-primary">{title}</p>
        <button type="button" onClick={onEdit} className="link-action text-sm">
          {t('ana.edit')}
        </button>
      </div>
      <dl className="space-y-3">
        {items.map(([k, v]) => (
          <div key={k}>
            <dt className="meta-label">{k}</dt>
            <dd className="mt-0.5 break-words text-sm text-ink">{v || t('common.naoInformado')}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
