import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, CalendarDays, Check, Layers, Search, Sparkles, User } from 'lucide-react';
import { clientsRepo } from '@/repositories/clients';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { useAuth } from '@/stores/auth';
import type {
  PacoteTemplateModel,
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

export default function AdminNovoAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  // Encaixe vindo da Lista de espera: pré-seleciona cliente e serviço.
  const waitlist = (useLocation().state as any)?.waitlist as
    | { clienteId?: string; clienteNome?: string; servicoId?: string | null; profissionalId?: string | null }
    | undefined;
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const clinicasAcessiveis = useAuth((s) => s.clinicasAcessiveis);
  const [step, setStep] = useState<Step>('procedure');

  // Step 0
  const [services, setServices] = useState<ServiceModel[]>([]);
  const [packages, setPackages] = useState<PacoteTemplateModel[]>([]);
  const [procedureSearch, setProcedureSearch] = useState('');
  const [loadingProcedures, setLoadingProcedures] = useState(true);
  const [selectedService, setSelectedService] = useState<ServiceModel | null>(null);
  const [selectedPackage, setSelectedPackage] = useState<PacoteTemplateModel | null>(null);

  // Step 1
  const [clients, setClients] = useState<ProfileModel[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState<ProfileModel | null>(null);

  useEffect(() => {
    if (!clinicaAtivaId) return;
    (async () => {
      setLoadingProcedures(true);
      try {
        const [s, p] = await Promise.all([
          servicesRepo.listActive(clinicaAtivaId),
          packagesRepo.listTemplates(clinicaAtivaId, true),
        ]);
        setServices(s);
        setPackages(p);
      } catch (e: any) {
        toast.error(e?.message ?? t('anovoag.loadProcError'));
      } finally {
        setLoadingProcedures(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaAtivaId]);

  // Aplica o encaixe da lista de espera assim que os procedimentos carregam.
  const waitlistApplied = useRef(false);
  useEffect(() => {
    if (!waitlist || waitlistApplied.current || loadingProcedures) return;
    waitlistApplied.current = true;
    if (waitlist.servicoId) {
      const svc = services.find((s) => s.id === waitlist.servicoId);
      if (svc) {
        setSelectedService(svc);
        setSelectedPackage(null);
      }
    }
    if (waitlist.clienteId) {
      setSelectedClient({
        id: waitlist.clienteId,
        nomeCompleto: waitlist.clienteNome ?? t('common.cliente'),
        email: '',
        tipo: 'cliente',
      } as ProfileModel);
      setStep('client');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitlist, loadingProcedures, services]);

  useEffect(() => {
    if (step !== 'client' || !clinicaAtivaId) return;
    const handle = setTimeout(async () => {
      setLoadingClients(true);
      try {
        const all = await clientsRepo.list(clientSearch.trim() || undefined, clinicaAtivaId);
        setClients(all.slice(0, 30));
      } catch (e: any) {
        toast.error(e?.message ?? t('anovoag.loadClientsError'));
      } finally {
        setLoadingClients(false);
      }
    }, 250);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, clientSearch, clinicaAtivaId]);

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

  const goNext = () => {
    if (step === 'procedure') {
      if (!selectedService && !selectedPackage) {
        toast.error(t('prof.novoag.errSelectProc'));
        return;
      }
      setStep('client');
      return;
    }
    if (!selectedClient) {
      toast.error(t('prof.novoag.errSelectClient'));
      return;
    }
    // A página de agendamento vive sob /c/:slug — sem o slug, o router cai na
    // home (Clínicas). Resolve o slug da clínica ativa do admin.
    const slug = clinicasAcessiveis.find((c) => c.clinicaId === clinicaAtivaId)?.slug;
    if (!slug) {
      toast.error(t('anovoag.noClinic'));
      return;
    }
    // Admin não pré-seleciona profissional — a página de agendamento irá escolher.
    navigate(`/c/${slug}/agendamento`, {
      state: {
        service: selectedService ?? undefined,
        pacote: selectedPackage ?? undefined,
        clientId: selectedClient.id,
        clientName: selectedClient.nomeCompleto,
      },
    });
  };

  return (
    <div>
      <PageHeader
        title={step === 'procedure' ? t('prof.novoag.selectProcedure') : t('prof.novoag.selectClient')}
        subtitle={t('anovoag.subtitle')}
        actions={
          step === 'client' ? (
            <Button
              variant="text"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={() => setStep('procedure')}
            >
              {t('common.voltar')}
            </Button>
          ) : (
            <Button
              variant="text"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={() => navigate('/admin/agendamentos')}
            >
              {t('common.voltar')}
            </Button>
          )
        }
      />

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
            step === 'procedure' ? !selectedService && !selectedPackage : !selectedClient
          }
        >
          {step === 'procedure' ? t('prof.novoag.next') : t('prof.novoag.schedule')}
        </Button>
      </div>
    </div>
  );
}

function StepIndicator({ n, label, active, done }: { n: number; label: string; active: boolean; done: boolean }) {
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
        <Card className="text-center text-sm text-ink-muted">{t('anovoag.noActiveProc')}</Card>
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
                'flex items-center gap-3 rounded-2xl border bg-white px-4 py-3 text-left shadow-card transition',
                selected?.id === c.id
                  ? 'border-accent bg-accent/5'
                  : 'border-transparent hover:bg-bg'
              )}
            >
              <Avatar src={c.avatarUrl} name={c.nomeCompleto} size={48} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-base font-bold text-primary">{c.nomeCompleto}</p>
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

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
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
