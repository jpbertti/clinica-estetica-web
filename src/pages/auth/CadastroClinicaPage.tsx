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
        toast.error('Erro ao carregar planos: ' + (e?.message ?? ''));
      } finally {
        setLoadingPlanos(false);
      }
    })();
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
      if (!ownerNome.trim()) errs.ownerNome = 'Campo obrigatório';
      else if (ownerNome.trim().length < 3) errs.ownerNome = 'Nome muito curto.';
      if (!ownerEmail.trim()) errs.ownerEmail = 'Campo obrigatório';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail.trim()))
        errs.ownerEmail = 'E-mail inválido.';
      if (!ownerPassword) errs.ownerPassword = 'Campo obrigatório';
      else if (ownerPassword.length < 6)
        errs.ownerPassword = 'Senha precisa ter ao menos 6 caracteres.';
      if (!ownerTelefone.trim()) errs.ownerTelefone = 'Campo obrigatório';
      else if (ownerTelefone.replace(/\D/g, '').length < 10)
        errs.ownerTelefone = 'Telefone inválido.';
    }
    if (s === 2) {
      if (!clinicaNome.trim()) errs.clinicaNome = 'Campo obrigatório';
      if (!clinicaSlug.trim()) errs.clinicaSlug = 'Campo obrigatório';
      else if (!/^[a-z0-9-]+$/.test(clinicaSlug))
        errs.clinicaSlug = 'Use apenas minúsculas, números e hífen.';
      if (!clinicaCidade.trim()) errs.clinicaCidade = 'Campo obrigatório';
      if (!clinicaUf.trim() || clinicaUf.length !== 2)
        errs.clinicaUf = 'UF com 2 letras.';
    }
    if (s === 3) {
      if (!planoId) errs.plano = 'Escolha um plano para continuar.';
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
        toast.error('CEP não encontrado.');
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
      toast.error('Não foi possível buscar o CEP. Preencha Cidade e UF manualmente.');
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
      toast.error('Preencha os campos obrigatórios.');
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
      toast.error('Você precisa aceitar a Política de Privacidade e os Termos de Uso.');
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
      toast.success('Clínica cadastrada com sucesso! Bem-vindo ao trial.');
      navigate('/admin', { replace: true });
    } catch (e: any) {
      const msg = e?.message ?? 'Erro ao cadastrar clínica.';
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
            Voltar
          </Link>
          <h1 className="font-display text-lg font-bold text-primary md:text-xl">
            Cadastre sua clínica
          </h1>
          <Link to="/login" className="text-sm font-semibold text-primary hover:underline">
            Já tenho conta
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 md:px-6">
        <StepIndicator step={step} />

        <div className="mt-6">
          {step === 1 && (
            <Card>
              <h2 className="mb-1 font-display text-xl font-bold text-primary">
                Seus dados
              </h2>
              <p className="mb-5 text-sm text-ink-muted">
                Esses dados criam sua conta de administrador.
              </p>
              <div className="space-y-3">
                <Input
                  label="Nome completo"
                  value={ownerNome}
                  onChange={(e) => {
                    setOwnerNome(e.target.value);
                    clearError('ownerNome');
                  }}
                  leftIcon={<UserIcon className="h-4 w-4" />}
                  placeholder="Seu nome completo"
                  error={errors.ownerNome}
                />
                <Input
                  label="E-mail"
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => {
                    setOwnerEmail(e.target.value);
                    clearError('ownerEmail');
                  }}
                  leftIcon={<Mail className="h-4 w-4" />}
                  placeholder="seuemail@exemplo.com"
                  error={errors.ownerEmail}
                />
                <Input
                  label="Senha (mín. 6 caracteres)"
                  type={showPwd ? 'text' : 'password'}
                  value={ownerPassword}
                  onChange={(e) => {
                    setOwnerPassword(e.target.value);
                    clearError('ownerPassword');
                  }}
                  leftIcon={<Key className="h-4 w-4" />}
                  placeholder="Mínimo de 6 caracteres"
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
                  label="Telefone (WhatsApp)"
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
                Sua clínica
              </h2>
              <p className="mb-5 text-sm text-ink-muted">
                Informações que aparecem para seus clientes na plataforma.
              </p>
              <div className="space-y-3">
                <Input
                  label="Nome comercial"
                  value={clinicaNome}
                  onChange={(e) => {
                    setClinicaNome(e.target.value);
                    clearError('clinicaNome');
                  }}
                  leftIcon={<Building2 className="h-4 w-4" />}
                  placeholder="Nome da sua clínica"
                  error={errors.clinicaNome}
                />
                <Input
                  label="Endereço público (slug)"
                  value={clinicaSlug}
                  onChange={(e) => {
                    setSlugManuallyEdited(true);
                    setClinicaSlug(slugify(e.target.value));
                    clearError('clinicaSlug');
                  }}
                  hint={`Seus clientes acessam em: /c/${clinicaSlug || 'sua-clinica'}`}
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
                  hint="Digite o CEP para preencher o endereço automaticamente."
                />
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <Input
                      label="Rua"
                      value={clinicaRua}
                      onChange={(e) => setClinicaRua(e.target.value)}
                      leftIcon={<MapPin className="h-4 w-4" />}
                      placeholder="Preenchida pelo CEP — pode alterar"
                    />
                  </div>
                  <Input
                    label="Número"
                    value={clinicaNumero}
                    onChange={(e) => setClinicaNumero(e.target.value)}
                    placeholder="Nº"
                    inputMode="numeric"
                  />
                </div>
                <Input
                  label="Bairro"
                  value={clinicaBairro}
                  onChange={(e) => setClinicaBairro(e.target.value)}
                  leftIcon={<MapPin className="h-4 w-4" />}
                  placeholder="Preenchido pelo CEP — pode alterar"
                />
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <Input
                      label="Cidade"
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
                  <label className="label">Descrição (opcional)</label>
                  <textarea
                    rows={3}
                    className="input-field resize-none"
                    value={clinicaDescricao}
                    onChange={(e) => setClinicaDescricao(e.target.value)}
                    placeholder="Conte o diferencial da sua clínica em poucas linhas..."
                  />
                </div>
              </div>
            </Card>
          )}

          {step === 3 && (
            <div>
              <h2 className="mb-1 text-center font-display text-2xl font-bold text-primary">
                Escolha seu plano
              </h2>
              <p className="mb-6 text-center text-sm text-ink-muted">
                14 dias grátis. Sem cartão de crédito agora.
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
                Pronto pra começar?
              </h2>
              <p className="mb-5 text-sm text-ink-muted">
                Revise os dados antes de criar sua conta. Você terá <b>14 dias grátis</b> no
                plano <b>{planoSelecionado.nome}</b>.
              </p>

              <div className="space-y-4">
                <SummarySection
                  title="Seus dados"
                  items={[
                    ['Nome', ownerNome],
                    ['E-mail', ownerEmail],
                    ['Telefone', ownerTelefone],
                  ]}
                  onEdit={() => setStep(1)}
                />
                <SummarySection
                  title="Sua clínica"
                  items={[
                    ['Nome', clinicaNome],
                    ['URL pública', `/c/${clinicaSlug}`],
                    ['Endereço', montarEndereco() || '—'],
                    ['Cidade', `${clinicaCidade}, ${clinicaUf}`],
                    ['Descrição', clinicaDescricao || '—'],
                  ]}
                  onEdit={() => setStep(2)}
                />
                <SummarySection
                  title="Plano"
                  items={[
                    ['Plano', planoSelecionado.nome],
                    ['Preço após trial', `${currency(planoSelecionado.precoMensal)}/mês`],
                    ['Trial grátis', '14 dias'],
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
                    Li e aceito a{' '}
                    <Link to="/privacidade" target="_blank" className="font-semibold text-primary hover:underline">
                      Política de Privacidade
                    </Link>{' '}
                    e os{' '}
                    <Link to="/termos" target="_blank" className="font-semibold text-primary hover:underline">
                      Termos de Uso
                    </Link>.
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
              Voltar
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
              Continuar
            </Button>
          ) : (
            <Button
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
              onClick={handleSubmit}
              loading={submitting}
            >
              Criar conta e começar trial
            </Button>
          )}
        </div>
      </main>
    </div>
  );
}

/* ============== Sub-components ============== */

function StepIndicator({ step }: { step: Step }) {
  const steps = ['Conta', 'Clínica', 'Plano', 'Revisão'];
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
        <span className="font-display text-3xl font-bold text-primary">
          {currency(plano.precoMensal)}
        </span>
        <span className="ml-1 text-sm text-ink-muted">/mês</span>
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
  return (
    <div className="rounded-xl border border-divider bg-bg p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-widest text-accent">{title}</p>
        <button
          type="button"
          onClick={onEdit}
          className="text-xs font-semibold text-primary hover:underline"
        >
          Editar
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
