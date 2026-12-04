import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { clientsRepo, type ClienteBusca } from '@/repositories/clients';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { useAuth } from '@/stores/auth';
import type { PacoteTemplateModel, ProfileModel, ServiceModel } from '@/types/models';
import { NovoAgendamentoForm, type NovoAgendamentoStep } from '@/components/agenda/NovoAgendamentoForm';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

type Step = NovoAgendamentoStep;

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
      } catch (e: any) {
        toast.error(humanizeError(e, t('anovoag.loadProcError')));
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
        toast.error(humanizeError(e, t('anovoag.loadClientsError')));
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
      emptyProceduresText={t('anovoag.noActiveProc')}
      loadingClients={loadingClients}
      clientSearch={clientSearch}
      onClientSearch={setClientSearch}
      clients={clients}
      selectedClient={selectedClient}
      onPickClient={setSelectedClient}
      onRequestLink={async (c) => {
        try {
          await clientsRepo.solicitarVinculo(clinicaAtivaId as string, c.id);
          toast.success(t('novoag.requestSentToast'));
        } catch (e: any) {
          toast.error(humanizeError(e, t('novoag.requestError')));
          throw e;
        }
      }}
    />
  );
}
