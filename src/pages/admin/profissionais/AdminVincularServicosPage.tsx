import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { professionalsRepo } from '@/repositories/professionals';
import { servicesRepo } from '@/repositories/services';
import { adminLogRepo } from '@/repositories/adminLog';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel, ServiceModel } from '@/types/models';
import { VincularLista } from '@/components/common/VincularLista';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { captureError } from '@/lib/monitoring';
import { useEvento } from '@/hooks/useEvento';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const Brilho = iconeSistema('brilho');

interface LocationState {
  professional?: ProfessionalModel;
}

export default function AdminVincularServicosPage() {
  const navigate = useNavigate();
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const { id: routeId = '' } = useParams<{ id: string }>();
  const { state } = useLocation() as { state: LocationState | null };
  const { userId, clinicaAtivaId } = useAuth();

  const [prof, setProf] = useState<ProfessionalModel | null>(state?.professional ?? null);
  const [services, setServices] = useState<ServiceModel[]>([]);
  const [linkedIds, setLinkedIds] = useState<Set<string>>(new Set());
  const [salvos, setSalvos] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const carregar = useEvento(() => {
    (async () => {
      try {
        let atual = prof;
        if (!atual && routeId) {
          atual = await professionalsRepo.getById(routeId);
          if (atual) setProf(atual);
        }
        if (!atual) {
          toast.error(t('profissionalForm.notFound'));
          navigate('/admin/profissionais');
          return;
        }
        if (!clinicaAtivaId) return;
        const [all, linked] = await Promise.all([
          servicesRepo.listActive(clinicaAtivaId),
          professionalsRepo.getLinkedServiceIds(atual.id),
        ]);
        setServices(all);
        setSalvos(linked);
        setLinkedIds(new Set(linked));
      } catch (e) {
        falhou(e);
      } finally {
        setLoading(false);
      }
    })();
  });
  useEffect(() => carregar(), [routeId, clinicaAtivaId, carregar]);

  const handleSave = async () => {
    if (!prof) return;
    setSaving(true);
    try {
      await professionalsRepo.linkServices(prof.id, salvos, linkedIds);
      if (userId) {
        try {
          await adminLogRepo.log(userId, 'Vincular Serviços', `${prof.nomeCompleto}: ${linkedIds.size} ${linkedIds.size === 1 ? 'serviço vinculado' : 'serviços vinculados'}.`);
        } catch (e) { /* não bloqueia: segue, mas fica registrado */ captureError(e, { onde: 'adminLog.vincularServicos' }); }
      }
      toast.success(t('vincular.servicesLinked'));
      navigate(-1);
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <VincularLista
      titulo={t('vincular.servicesTitle')}
      profNome={prof?.nomeCompleto ?? ''}
      loading={loading}
      itens={services.map((s) => ({
        id: s.id,
        nome: s.nome,
        apoio: `${s.duracaoMinutos} min · ${moeda(s.preco)}`,
        imagemUrl: s.imagemUrl,
      }))}
      icone={<Brilho />}
      selecionados={linkedIds}
      onChange={setLinkedIds}
      buscaPlaceholder={t('pacoteForm.searchService')}
      semItens={t('vincular.noServices')}
      semResultado={t('promocoes.noServiceFound')}
      nomeUm={t('vincular.service1')}
      nomeVarios={t('vincular.serviceN')}
      saving={saving}
      onSave={handleSave}
      onCancel={() => navigate(-1)}
    />
  );
}
