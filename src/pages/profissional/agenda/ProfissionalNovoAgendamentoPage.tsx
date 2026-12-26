import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useAuth } from '@/stores/auth';
import { clientsRepo, type ClienteBusca } from '@/repositories/clients';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { professionalsRepo } from '@/repositories/professionals';
import type {
  PacoteTemplateModel,
  ProfileModel,
  ServiceModel,
} from '@/types/models';
import { NovoAgendamentoForm, type NovoAgendamentoStep } from '@/components/agenda/NovoAgendamentoForm';
import { useT } from '@/i18n';
import { useAgendarPelaEquipe } from '@/features/atendimentos/useAgendarPelaEquipe';
import { useClienteEscolhida } from '@/features/atendimentos/useClienteEscolhida';
import { humanizeError } from '@/lib/errors';

type Step = NovoAgendamentoStep;

const EMPTY_SERVICES: ServiceModel[] = [];
const EMPTY_PACKAGES: PacoteTemplateModel[] = [];
const EMPTY_CLIENTS: ClienteBusca[] = [];

export default function ProfissionalNovoAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const { userId, clinicaAtivaId } = useAuth();
  const agendar = useAgendarPelaEquipe();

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

  // Lista de espera, aniversariantes e retornos já mandam a cliente (e às vezes o serviço).
  const esperaDe = useClienteEscolhida({
    pronto: !loadingProcedures,
    services,
    onService: setSelectedService,
    onClient: setSelectedClient,
    onStep: setStep,
  });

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
  const goNext = async () => {
    if (!selectedService && !selectedPackage) {
      toast.error(t('profissional.novoag.errSelectProc'));
      setStep('procedure');
      return;
    }
    if (!selectedClient) {
      if (step === 'client') toast.error(t('profissional.novoag.errSelectClient'));
      setStep('client');
      return;
    }
    await agendar({
      service: selectedService,
      pacote: selectedPackage,
      cliente: selectedClient,
      esperaId: esperaDe(selectedClient.id),
    });
  };

  return (
    <NovoAgendamentoForm
      step={step}
      onStepChange={setStep}
      onCancel={() => navigate('/profissional/agenda')}
      onNext={goNext}
      loadingProcedures={loadingProcedures}
      totalProcedures={services.length + packages.length}
      procedureSearch={procedureSearch}
      onProcedureSearch={setProcedureSearch}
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
      emptyProceduresText={t('profissional.novoag.noProc')}
      loadingClients={loadingClients}
      clientSearch={clientSearch}
      onClientSearch={setClientSearch}
      clients={clients}
      selectedClient={selectedClient}
      onPickClient={setSelectedClient}
      onRequestLink={async (c) => {
        try {
          await clientsRepo.solicitarVinculo(clinicaAtivaId as string, c.id);
          toast.success(t('novoAgendamento.requestSentToast'));
        } catch (e) {
          toast.error(humanizeError(e, t('novoAgendamento.requestError')));
          throw e;
        }
      }}
    />
  );
}
