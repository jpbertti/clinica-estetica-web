import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowLeft, CalendarDays, Check, Layers, Search, Sparkles, User } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { clientsRepo } from '@/repositories/clients';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { professionalsRepo } from '@/repositories/professionals';
import type {
  PacoteTemplateModel,
  ProfessionalModel,
  ProfileModel,
  ServiceModel,
} from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/common/Avatar';
import { Loading } from '@/components/common/Loading';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

type Step = 'procedure' | 'client';

const EMPTY_SERVICES: ServiceModel[] = [];
const EMPTY_PACKAGES: PacoteTemplateModel[] = [];
const EMPTY_CLIENTS: ProfileModel[] = [];

export default function ProfissionalNovoAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const { userId, userNome, userEmail, userAvatarUrl, userCargo, clinicaAtivaId } = useAuth();

  const [step, setStep] = useState<Step>('procedure');

  // Step 0 — Procedimentos
  const [procedureSearch, setProcedureSearch] = useState('');
  const [selectedService, setSelectedService] = useState<ServiceModel | null>(null);
  const [selectedPackage, setSelectedPackage] = useState<PacoteTemplateModel | null>(null);

  // Step 1 — Clientes
  const [clientSearch, setClientSearch] = useState('');
  const [debouncedClientSearch, setDebouncedClientSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState<ProfileModel | null>(null);

  // ====== Load procedimentos (vinculados ao profissional) ========
  const { data: procData, isLoading: loadingProcedures } = useQuery({
    queryKey: ['prof', 'novo-ag-procedimentos', clinicaAtivaId, userId],
    enabled: !!userId && !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const uId = userId as string;
      const [allServices, serviceIds, allPackages, pacoteIds] = await Promise.all([
        servicesRepo.listActive(cId),
        professionalsRepo.getLinkedServiceIds(uId),
        packagesRepo.listTemplates(cId, true),
        professionalsRepo.getLinkedPackageIds(uId),
      ]);
      // Sem vínculos definidos → mostra todos os ativos.
      return {
        services: serviceIds.length === 0 ? allServices : allServices.filter((s) => serviceIds.includes(s.id)),
        packages: pacoteIds.length === 0 ? allPackages : allPackages.filter((p) => pacoteIds.includes(p.id)),
      };
    },
  });
  const services = procData?.services ?? EMPTY_SERVICES;
  const packages = procData?.packages ?? EMPTY_PACKAGES;

  // ====== Load clientes (busca com debounce) =====================
  useEffect(() => {
    const h = setTimeout(() => setDebouncedClientSearch(clientSearch.trim()), 250);
    return () => clearTimeout(h);
  }, [clientSearch]);

  const { data: clientsData, isFetching: loadingClients } = useQuery({
    queryKey: ['prof', 'novo-ag-clientes', clinicaAtivaId, debouncedClientSearch],
    enabled: step === 'client' && !!clinicaAtivaId,
    queryFn: async () =>
      (await clientsRepo.list(debouncedClientSearch || undefined, clinicaAtivaId as string)).slice(0, 30),
  });
  const clients = clientsData ?? EMPTY_CLIENTS;

  // ====== Filtros derivados =====================================
  const filteredServices = useMemo(() => {
    const q = procedureSearch.trim().toLowerCase();
    if (!q) return services;
    return services.filter((s) => s.nome.toLowerCase().includes(q));
  }, [services, procedureSearch]);
  const filteredPackages = useMemo(() => {
    const q = procedureSearch.trim().toLowerCase();
    if (!q) return packages;
    return packages.filter((p) => p.titulo.toLowerCase().includes(q));
  }, [packages, procedureSearch]);

  // ====== Navegação =============================================
  const goNext = () => {
    if (step === 'procedure') {
      if (!selectedService && !selectedPackage) {
        toast.error(t('prof.novoag.errSelectProc'));
        return;
      }
      setStep('client');
      return;
    }
    if (!selectedClient || !userId) {
      toast.error(t('prof.novoag.errSelectClient'));
      return;
    }
    const profissional: ProfessionalModel = {
      id: userId,
      nomeCompleto: userNome ?? '',
      email: userEmail ?? '',
      tipo: 'profissional',
      cargo: userCargo,
      avatarUrl: userAvatarUrl,
    };
    navigate('/agendamento', {
      state: {
        service: selectedService ?? undefined,
        pacote: selectedPackage ?? undefined,
        profissional,
        clientId: selectedClient.id,
        clientName: selectedClient.nomeCompleto,
      },
    });
  };

  // ====== Render ==================================================
  return (
    <div>
      <PageHeader
        title={step === 'procedure' ? t('prof.novoag.selectProcedure') : t('prof.novoag.selectClient')}
        subtitle={t('prof.novoAgendamento')}
        actions={
          step === 'client' ? (
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => setStep('procedure')}>
              {t('common.voltar')}
            </Button>
          ) : undefined
        }
      />

      {/* Progress bar */}
      <div className="mb-4 flex items-center gap-2 text-xs">
        <StepIndicator n={1} label={t('prof.novoag.stepProcedure')} active={step === 'procedure'} done={step === 'client'} />
        <div className="h-px flex-1 bg-divider" />
        <StepIndicator n={2} label={t('common.cliente')} active={step === 'client'} done={false} />
      </div>

      {step === 'procedure' ? (
        <ProcedureStep
          search={procedureSearch}
          onSearch={setProcedureSearch}
          loading={loadingProcedures}
          services={filteredServices}
          packages={filteredPackages}
          selectedService={selectedService}
          selectedPackage={selectedPackage}
          onPickService={(s) => {
            setSelectedService(s);
            setSelectedPackage(null);
          }}
          onPickPackage={(p) => {
            setSelectedPackage(p);
            setSelectedService(null);
          }}
        />
      ) : (
        <ClientStep
          search={clientSearch}
          onSearch={setClientSearch}
          loading={loadingClients}
          clients={clients}
          selected={selectedClient}
          onPick={setSelectedClient}
          selectedProcedure={selectedService?.nome ?? selectedPackage?.titulo ?? ''}
        />
      )}

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        {step === 'client' && (
          <Button variant="text" onClick={() => setStep('procedure')}>
            {t('common.voltar')}
          </Button>
        )}
        <Button
          onClick={goNext}
          leftIcon={step === 'procedure' ? <User className="h-4 w-4" /> : <CalendarDays className="h-4 w-4" />}
          disabled={
            step === 'procedure'
              ? !selectedService && !selectedPackage
              : !selectedClient
          }
        >
          {step === 'procedure' ? t('prof.novoag.next') : t('prof.novoag.schedule')}
        </Button>
      </div>
    </div>
  );
}

function StepIndicator({
  n,
  label,
  active,
  done,
}: {
  n: number;
  label: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn(
          'flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold',
          done ? 'bg-status-success text-white' : active ? 'bg-primary text-white' : 'bg-divider text-ink-muted'
        )}
      >
        {done ? <Check className="h-3.5 w-3.5" /> : n}
      </span>
      <span className={cn('font-semibold', active ? 'text-primary' : 'text-ink-muted')}>{label}</span>
    </div>
  );
}

// ====== Step 0: Procedimentos ====================================
function ProcedureStep({
  search,
  onSearch,
  loading,
  services,
  packages,
  selectedService,
  selectedPackage,
  onPickService,
  onPickPackage,
}: {
  search: string;
  onSearch: (v: string) => void;
  loading: boolean;
  services: ServiceModel[];
  packages: PacoteTemplateModel[];
  selectedService: ServiceModel | null;
  selectedPackage: PacoteTemplateModel | null;
  onPickService: (s: ServiceModel) => void;
  onPickPackage: (p: PacoteTemplateModel) => void;
}) {
  const t = useT();
  return (
    <div>
      <Card className="mb-4">
        <Input
          leftIcon={<Search className="h-4 w-4" />}
          placeholder={t('prof.novoag.searchProc')}
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
      </Card>

      {loading ? (
        <Loading label={t('prof.novoag.loadingProc')} />
      ) : services.length === 0 && packages.length === 0 ? (
        <Card className="text-center text-sm text-ink-muted">
          {t('prof.novoag.noProc')}
        </Card>
      ) : (
        <div className="space-y-6">
          {services.length > 0 && (
            <Section title={t('nav.servicos')} icon={<Sparkles className="h-4 w-4" />}>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {services.map((s) => (
                  <SelectionCard
                    key={s.id}
                    title={s.nome}
                    subtitle={`${currency(s.preco)} · ${s.duracaoMinutos} min`}
                    imageUrl={s.imagemUrl ?? undefined}
                    isSelected={selectedService?.id === s.id}
                    onClick={() => onPickService(s)}
                    placeholderIcon={<Sparkles className="h-5 w-5 text-primary" />}
                  />
                ))}
              </div>
            </Section>
          )}
          {packages.length > 0 && (
            <Section title={t('prof.novoag.packages')} icon={<Layers className="h-4 w-4" />}>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {packages.map((p) => (
                  <SelectionCard
                    key={p.id}
                    title={p.titulo}
                    subtitle={`${p.quantidadeSessoes} ${t('prof.novoag.sessions')} · ${currency(p.valorTotal)}`}
                    imageUrl={p.imagemUrl ?? undefined}
                    isSelected={selectedPackage?.id === p.id}
                    onClick={() => onPickPackage(p)}
                    placeholderIcon={<Layers className="h-5 w-5 text-primary" />}
                  />
                ))}
              </div>
            </Section>
          )}
        </div>
      )}
    </div>
  );
}

// ====== Step 1: Clientes =========================================
function ClientStep({
  search,
  onSearch,
  loading,
  clients,
  selected,
  onPick,
  selectedProcedure,
}: {
  search: string;
  onSearch: (v: string) => void;
  loading: boolean;
  clients: ProfileModel[];
  selected: ProfileModel | null;
  onPick: (p: ProfileModel) => void;
  selectedProcedure: string;
}) {
  const t = useT();
  return (
    <div>
      {selectedProcedure && (
        <Card className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-ink-muted">{t('prof.novoag.stepProcedure')}</p>
            <p className="font-display text-base font-bold text-primary">{selectedProcedure}</p>
          </div>
        </Card>
      )}

      <Card className="mb-4">
        <Input
          leftIcon={<Search className="h-4 w-4" />}
          placeholder={t('prof.novoag.searchClient')}
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
      </Card>

      {loading ? (
        <Loading label={t('prof.novoag.loadingClients')} />
      ) : clients.length === 0 ? (
        <Card className="text-center text-sm text-ink-muted">{t('prof.novoag.noClients')}</Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {clients.map((c) => (
            <button
              key={c.id}
              onClick={() => onPick(c)}
              className={cn(
                'flex items-center gap-3 rounded-2xl border bg-white px-4 py-3 text-left transition shadow-card',
                selected?.id === c.id
                  ? 'border-accent bg-accent/5'
                  : 'border-transparent hover:bg-bg'
              )}
            >
              <Avatar src={c.avatarUrl} name={c.nomeCompleto} size={48} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-base font-bold text-primary">
                  {c.nomeCompleto}
                </p>
                <p className="truncate text-xs text-ink-muted">{c.email}</p>
                {c.telefone && <p className="truncate text-xs text-ink-muted">{c.telefone}</p>}
              </div>
              {selected?.id === c.id ? (
                <Check className="h-5 w-5 text-status-success" />
              ) : (
                <span className="h-5 w-5 rounded-full border-2 border-divider" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ====== Helpers =================================================
function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-2 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-accent">
        {icon}
        {title}
      </div>
      {children}
    </div>
  );
}

function SelectionCard({
  title,
  subtitle,
  imageUrl,
  isSelected,
  onClick,
  placeholderIcon,
}: {
  title: string;
  subtitle: string;
  imageUrl?: string;
  isSelected: boolean;
  onClick: () => void;
  placeholderIcon: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-3 rounded-2xl border bg-white p-3 text-left shadow-card transition',
        isSelected ? 'border-accent bg-accent/5' : 'border-transparent hover:bg-bg'
      )}
    >
      <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg bg-soft-green">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt=""
            className="h-full w-full object-cover"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">{placeholderIcon}</div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-base font-bold text-primary">{title}</p>
        <p className="text-xs text-ink-muted">{subtitle}</p>
      </div>
      {isSelected ? (
        <Check className="h-5 w-5 text-status-success" />
      ) : (
        <span className="h-5 w-5 rounded-full border-2 border-divider" />
      )}
    </button>
  );
}
