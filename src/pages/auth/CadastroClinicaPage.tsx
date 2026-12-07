import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Building2,
  Eye,
  EyeOff,
  Gift,
  Lock,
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
import { PlanoCard } from '@/components/assinatura/PlanoCard';
import { registrarConsentimento } from '@/features/lgpd/consent';
import { VERSAO_TERMOS_CLINICA } from '@/features/legal/documentos';
import { useT } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { Turnstile } from '@/components/auth/Turnstile';
import { ImagemLateral } from '@/components/auth/AuthLayout';
import { TURNSTILE_SITE_KEY } from '@/lib/turnstile';
import { humanizeError, lerErro } from '@/lib/errors';
import { emailValido } from '@/utils/validacao';
import { apagarSessao, gravarSessao } from '@/lib/armazenamento';
import { captureError } from '@/lib/monitoring';

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
}

/** Como `slugify`, mas mantém o hífen do fim enquanto a pessoa digita: sem
 *  isso, "bella-pele" digitado letra a letra virava "bellapele". O hífen que
 *  sobrar sai quando o campo perde o foco. */
function slugDigitado(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .slice(0, 60);
}

type Step = 1 | 2 | 3 | 4;

/** Rascunho do cadastro guardado na aba (sem a senha), para o F5 não apagar tudo. */
const RASCUNHO_KEY = 'cadastro-clinica:rascunho';
interface Rascunho {
  step: Step;
  ownerNome: string;
  ownerEmail: string;
  ownerTelefone: string;
  clinicaNome: string;
  clinicaSlug: string;
  slugManuallyEdited: boolean;
  clinicaCep: string;
  clinicaRua: string;
  clinicaNumero: string;
  clinicaBairro: string;
  clinicaCidade: string;
  clinicaUf: string;
  clinicaDescricao: string;
  planoId: string;
  cycle: CicloCobranca;
  planSkipped: boolean;
}
function lerRascunho(): Partial<Rascunho> {
  try {
    return JSON.parse(sessionStorage.getItem(RASCUNHO_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const PASSOS = ['conta', 'clinica', 'plano', 'revisao'] as const;

const MESES_CICLO: Record<CicloCobranca, number> = { mensal: 1, semestral: 6, anual: 12 };

export default function CadastroClinicaPage() {
  const navigate = useNavigate();
  const t = useT();
  const login = useAuth((s) => s.login);
  const setFromSlug = useClinicSelection((s) => s.setFromSlug);

  // Rascunho da aba: o F5 volta ao passo em que estava, sem a senha (que o
  // passo 1 pede de novo).
  const rascunho = useRef(lerRascunho()).current;
  const [step, setStep] = useState<Step>(rascunho.step ?? 1);
  const [planos, setPlanos] = useState<PlanoModel[]>([]);
  const [precosCiclo, setPrecosCiclo] = useState<PlanoPrecoCicloModel[]>([]);
  const [cycle, setCycle] = useState<CicloCobranca>(rascunho.cycle ?? 'anual');
  const [loadingPlanos, setLoadingPlanos] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showPwd, setShowPwd] = useState(false);

  // Dados do dono
  const [ownerNome, setOwnerNome] = useState(rascunho.ownerNome ?? '');
  const [ownerEmail, setOwnerEmail] = useState(rascunho.ownerEmail ?? '');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerTelefone, setOwnerTelefone] = useState(rascunho.ownerTelefone ?? '');

  // Dados da clínica
  const [clinicaNome, setClinicaNome] = useState(rascunho.clinicaNome ?? '');
  const [clinicaSlug, setClinicaSlug] = useState(rascunho.clinicaSlug ?? '');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(rascunho.slugManuallyEdited ?? false);
  const [clinicaCep, setClinicaCep] = useState(rascunho.clinicaCep ?? '');
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [clinicaRua, setClinicaRua] = useState(rascunho.clinicaRua ?? '');
  const [clinicaNumero, setClinicaNumero] = useState(rascunho.clinicaNumero ?? '');
  const [clinicaBairro, setClinicaBairro] = useState(rascunho.clinicaBairro ?? '');
  const [clinicaCidade, setClinicaCidade] = useState(rascunho.clinicaCidade ?? '');
  const [clinicaUf, setClinicaUf] = useState(rascunho.clinicaUf ?? '');
  const [clinicaDescricao, setClinicaDescricao] = useState(rascunho.clinicaDescricao ?? '');

  // Plano
  const [planoId, setPlanoId] = useState<string>(rascunho.planoId ?? '');

  // LGPD — aceite obrigatório na revisão
  const [aceito, setAceito] = useState(false);

  // Pular a escolha do plano → testa a melhor versão (Empresarial). Trial = 30 dias
  // tanto escolhendo um plano quanto pulando.
  const [skipModalOpen, setSkipModalOpen] = useState(false);
  const [planSkipped, setPlanSkipped] = useState(rascunho.planSkipped ?? false);
  // CAPTCHA (Turnstile). A chave muda para remontar o widget depois de uma
  // tentativa: cada token vale uma vez só.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const precisaCaptcha = !!TURNSTILE_SITE_KEY;

  // Guarda o rascunho a cada mudança (sem a senha).
  useEffect(() => {
    const r: Rascunho = {
      step, ownerNome, ownerEmail, ownerTelefone, clinicaNome, clinicaSlug, slugManuallyEdited,
      clinicaCep, clinicaRua, clinicaNumero, clinicaBairro, clinicaCidade, clinicaUf, clinicaDescricao,
      planoId, cycle, planSkipped,
    };
    gravarSessao(RASCUNHO_KEY, JSON.stringify(r)); // aba sem armazenamento: segue sem rascunho
  }, [step, ownerNome, ownerEmail, ownerTelefone, clinicaNome, clinicaSlug, slugManuallyEdited,
      clinicaCep, clinicaRua, clinicaNumero, clinicaBairro, clinicaCidade, clinicaUf, clinicaDescricao,
      planoId, cycle, planSkipped]);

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
        if (list.length > 0) setPlanoId((atual) => (atual && list.some((p) => p.id === atual) ? atual : list[0].id));
      } catch (e) {
        toast.error(humanizeError(e, t('reg.loadPlansError')));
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
      else if (!emailValido(ownerEmail))
        errs.ownerEmail = t('cli.perfil.invalidEmail');
      if (!ownerPassword) errs.ownerPassword = t('reg.required');
      else if (ownerPassword.length < 8)
        errs.ownerPassword = t('reg.pwdMin8');
      if (!ownerTelefone.trim()) errs.ownerTelefone = t('reg.required');
      else if (ownerTelefone.replace(/\D/g, '').length < 10)
        errs.ownerTelefone = t('cli.perfil.invalidPhone');
    }
    if (s === 2) {
      if (!clinicaNome.trim()) errs.clinicaNome = t('reg.required');
      if (!clinicaSlug.trim()) errs.clinicaSlug = t('reg.required');
      else if (clinicaSlug.length < 3 || clinicaSlug.length > 60 || !SLUG_RE.test(clinicaSlug))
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
    // Depois de um F5 o rascunho volta sem a senha: pede de novo no passo 1.
    if (!ownerPassword) {
      setErrors({ ownerPassword: t('reg.pwdAgain') });
      setStep(1);
      return;
    }
    if (precisaCaptcha && !captchaToken) {
      toast.error(t('reg.captchaPending'));
      return;
    }
    setSubmitting(true);
    let clinicaId: string;
    try {
      ({ clinicaId } = await subscriptionsRepo.registerClinicOwner({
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
        captchaToken,
        aceiteVersao: VERSAO_TERMOS_CLINICA,
      }));
    } catch (e) {
      const msg = humanizeError(e, t('reg.submitError'));
      toast.error(msg);
      // O token do CAPTCHA vale uma vez: monta o widget de novo.
      setCaptchaToken(null);
      setCaptchaKey((k) => k + 1);
      // E-mail ou slug em uso: volta ao passo do campo, com o erro nele.
      const { code } = lerErro(e);
      if (code === 'invalid_email' || code === 'weak_password' || msg.includes('E-mail')) {
        setErrors({ [code === 'weak_password' ? 'ownerPassword' : 'ownerEmail']: msg });
        setStep(1);
      } else if (code === 'invalid_slug' || msg.includes('Slug')) {
        setErrors({ clinicaSlug: msg });
        setStep(2);
      }
      setSubmitting(false);
      return;
    }

    // A clínica já existe daqui para baixo. Uma falha agora não pode voltar ao
    // passo 1 (o e-mail apareceria como "já cadastrado"): manda para o login.
    apagarSessao(RASCUNHO_KEY);
    try {
      await login(ownerEmail.trim(), ownerPassword);
    } catch {
      toast.success(t('reg.createdLoginFailed'), { duration: 8000 });
      navigate('/login', { replace: true });
      return;
    }
    try {
      // Registra o consentimento (LGPD)
      await registrarConsentimento(ownerEmail.trim(), 'cadastro_clinica');
      // Grava o endereço completo na config (RLS exige estar logado como admin).
      const endereco = montarEndereco();
      if (endereco) {
        await subscriptionsRepo.setClinicEndereco(clinicaId, {
          endereco,
          cep: clinicaCep.trim(),
          rua: clinicaRua.trim(),
          numero: clinicaNumero.trim(),
          bairro: clinicaBairro.trim(),
          cidade: clinicaCidade.trim(),
          uf: clinicaUf.trim().toUpperCase(),
        });
      }
    } catch (e) {
      // Não bloqueia o cadastro; o endereço pode ser ajustado depois nas configurações: segue, mas fica registrado.
      captureError(e, { onde: 'cadastroClinica.endereco' });
    }
    // Seleciona a clínica recém-criada (pra navegação posterior se precisar)
    await setFromSlug(clinicaSlug.trim()).catch(() => undefined);
    setSubmitting(false);
    // Primeira tela: boas-vindas, com a pergunta do guia do painel.
    navigate('/admin/boas-vindas', { replace: true });
  };

  const cicloLabel = (c: CicloCobranca) =>
    c === 'mensal' ? t('lp.plans.monthly') : c === 'semestral' ? t('lp.plans.semestral') : t('lp.plans.annual');

  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-2">
      <div className="flex min-h-dvh flex-col">
      <div className="gutter flex-1 pt-6">
        <div className="mx-auto w-full max-w-xl">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link to="/" aria-label="Vellora">
            <img loading="eager" src="/vellora_escrito.webp" alt="Vellora" width={384} height={109} className="h-7 w-auto" />
          </Link>
          <LanguageSwitcher />
        </div>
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
                  leftIcon={<Lock className="h-4 w-4" />}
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
                  placeholder="(11) 98765-4321"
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
                      setClinicaSlug(slugDigitado(e.target.value));
                      clearError('clinicaSlug');
                    }}
                    onBlur={() => setClinicaSlug((s) => slugify(s))}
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
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-bg-card text-accent">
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
                <Link to="/termos-clinica" target="_blank" className="link-action">
                  {t('reg.acceptClinicTerms')}
                </Link>
                {t('reg.acceptMid')}
                <Link to="/dpa" target="_blank" className="link-action">
                  {t('reg.acceptDpa')}
                </Link>
                {t('reg.acceptMid2')}
                <Link to="/privacidade" target="_blank" className="link-action">
                  {t('legal.privacyTitle')}
                </Link>
                {t('reg.acceptB')}
              </span>
            </label>
          )}
          {step === 4 && <Turnstile key={captchaKey} onToken={setCaptchaToken} />}
          {step < 4 ? (
            <Button size="lg" className="w-full" onClick={handleNext} disabled={step === 3 && loadingPlanos}>
              {t('reg.continue')}
            </Button>
          ) : (
            <Button
              size="lg"
              className="w-full"
              onClick={handleSubmit}
              loading={submitting}
              disabled={!aceito || (precisaCaptcha && !captchaToken)}
            >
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
      </div>

      <ImagemLateral />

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
    <div role="presentation" className="modal-overlay" onClick={onClose}>
      <div role="presentation" className="modal-panel max-w-md overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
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
