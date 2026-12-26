import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { clientsRepo, type ClienteBusca } from '@/repositories/clients';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { useAuth } from '@/stores/auth';
import type { PacoteTemplateModel, ProfileModel, ServiceModel } from '@/types/models';
import { NovoAgendamentoForm, type NovoAgendamentoStep } from '@/components/agenda/NovoAgendamentoForm';
import { useT } from '@/i18n';
import { useAgendarPelaEquipe } from '@/features/atendimentos/useAgendarPelaEquipe';
import { useClienteEscolhida } from '@/features/atendimentos/useClienteEscolhida';
import { humanizeError } from '@/lib/errors';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

type Step = NovoAgendamentoStep;

export default function AdminNovoAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const agendar = useAgendarPelaEquipe();
  const [step, setStep] = useState<Step>('procedure');

  // Step 0
  const [services, setServices] = useState<ServiceModel[]>([]);
  const [packages, setPackages] = useState<PacoteTemplateModel[]>([]);
  const [procedureSearch, setProcedureSearch] = useState('');
  const [loadingProcedures, setLoadingProcedures] = useState(true);
  const [selectedService, setSelectedService] = useState<ServiceModel | null>(null);
  const [selectedPackage, setSelectedPackage] = useState<PacoteTemplateModel | null>(null);

  // Step 1
  const [clients, setClients] = useState<ClienteBusca[]>([]);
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
      } catch (e) {
        falhou(e);
      } finally {
        setLoadingProcedures(false);
      }
    })();
  }, [clinicaAtivaId, t, falhou]);

  // Lista de espera, aniversariantes e retornos já mandam a cliente (e às vezes o serviço).
  const esperaDe = useClienteEscolhida({
    pronto: !loadingProcedures,
    services,
    onService: setSelectedService,
    onClient: setSelectedClient,
    onStep: setStep,
  });

  useEffect(() => {
    if (step !== 'client' || !clinicaAtivaId) return;
    const handle = setTimeout(async () => {
      setLoadingClients(true);
      try {
        const all = await clientsRepo.list(clientSearch.trim() || undefined, clinicaAtivaId);
        setClients(all.slice(0, 30));
      } catch (e) {
        toast.error(humanizeError(e, t('adminNovoAgendamento.loadClientsError')));
      } finally {
        setLoadingClients(false);
      }
    }, 250);
    return () => clearTimeout(handle);
  }, [step, clientSearch, clinicaAtivaId, t]);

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
    // Admin não pré-seleciona profissional: a página de agendamento escolhe.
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
      onCancel={() => navigate('/admin/agendamentos')}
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
      emptyProceduresText={t('adminNovoAgendamento.noActiveProc')}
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
