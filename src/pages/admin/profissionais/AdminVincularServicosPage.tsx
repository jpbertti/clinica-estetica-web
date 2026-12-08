import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Sparkles } from 'lucide-react';
import { professionalsRepo } from '@/repositories/professionals';
import { servicesRepo } from '@/repositories/services';
import { adminLogRepo } from '@/repositories/adminLog';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel, ServiceModel } from '@/types/models';
import { VincularLista } from '@/components/common/VincularLista';
import { currency } from '@/utils/format';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { captureError } from '@/lib/monitoring';
import { useEvento } from '@/hooks/useEvento';

interface LocationState {
  professional?: ProfessionalModel;
}

export default function AdminVincularServicosPage() {
  const navigate = useNavigate();
  const t = useT();
  const { id: routeId = '' } = useParams<{ id: string }>();
  const { state } = useLocation() as { state: LocationState | null };
  const { userId, clinicaAtivaId } = useAuth();

  const [prof, setProf] = useState<ProfessionalModel | null>(state?.professional ?? null);
  const [services, setServices] = useState<ServiceModel[]>([]);
  const [linkedIds, setLinkedIds] = useState<Set<string>>(new Set());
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
          toast.error(t('proff.notFound'));
          navigate('/admin/profissionais');
          return;
        }
        if (!clinicaAtivaId) return;
        const [all, linked] = await Promise.all([
          servicesRepo.listActive(clinicaAtivaId),
          professionalsRepo.getLinkedServiceIds(atual.id),
        ]);
        setServices(all);
        setLinkedIds(new Set(linked));
      } catch (e) {
        toast.error(humanizeError(e, t('vinc.loadServicesError')));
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
      await professionalsRepo.linkServices(prof.id, Array.from(linkedIds));
      if (userId) {
        try {
          await adminLogRepo.log(userId, 'Vincular Serviços', `${prof.nomeCompleto}: ${linkedIds.size} ${linkedIds.size === 1 ? 'serviço vinculado' : 'serviços vinculados'}.`);
        } catch (e) { /* não bloqueia: segue, mas fica registrado */ captureError(e, { onde: 'adminLog.vincularServicos' }); }
      }
      toast.success(t('vinc.servicesLinked'));
      navigate(-1);
    } catch (e) {
      toast.error(humanizeError(e, t('common.saveError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <VincularLista
      titulo={t('vinc.servicesTitle')}
      profNome={prof?.nomeCompleto ?? ''}
      loading={loading}
      itens={services.map((s) => ({
        id: s.id,
        nome: s.nome,
        apoio: `${s.duracaoMinutos} min · ${currency(s.preco)}`,
        imagemUrl: s.imagemUrl,
      }))}
      icone={<Sparkles />}
      selecionados={linkedIds}
      onChange={setLinkedIds}
      buscaPlaceholder={t('pacf.searchService')}
      semItens={t('vinc.noServices')}
      semResultado={t('promo.noServiceFound')}
      nomeUm={t('vinc.service1')}
      nomeVarios={t('vinc.serviceN')}
      saving={saving}
      onSave={handleSave}
      onCancel={() => navigate(-1)}
    />
  );
}
