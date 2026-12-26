import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Layers } from 'lucide-react';
import { professionalsRepo } from '@/repositories/professionals';
import { packagesRepo } from '@/repositories/packages';
import { adminLogRepo } from '@/repositories/adminLog';
import { useAuth } from '@/stores/auth';
import type { PacoteTemplateModel, ProfessionalModel } from '@/types/models';
import { VincularLista } from '@/components/common/VincularLista';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { captureError } from '@/lib/monitoring';
import { useEvento } from '@/hooks/useEvento';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

interface LocationState {
  professional?: ProfessionalModel;
}

export default function AdminVincularPacotesPage() {
  const navigate = useNavigate();
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const { id: routeId = '' } = useParams<{ id: string }>();
  const { state } = useLocation() as { state: LocationState | null };
  const { userId, clinicaAtivaId } = useAuth();

  const [prof, setProf] = useState<ProfessionalModel | null>(state?.professional ?? null);
  const [packages, setPackages] = useState<PacoteTemplateModel[]>([]);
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
          packagesRepo.listTemplates(clinicaAtivaId, true),
          professionalsRepo.getLinkedPackageIds(atual.id),
        ]);
        setPackages(all);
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
      await professionalsRepo.linkPackages(prof.id, salvos, linkedIds);
      if (userId) {
        try {
          await adminLogRepo.log(userId, 'Vincular Pacotes', `${prof.nomeCompleto}: ${linkedIds.size} ${linkedIds.size === 1 ? 'pacote vinculado' : 'pacotes vinculados'}.`);
        } catch (e) { /* não bloqueia: segue, mas fica registrado */ captureError(e, { onde: 'adminLog.vincularPacotes' }); }
      }
      toast.success(t('vincular.packagesLinked'));
      navigate(-1);
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <VincularLista
      titulo={t('vincular.packagesTitle')}
      profNome={prof?.nomeCompleto ?? ''}
      loading={loading}
      itens={packages.map((p) => ({
        id: p.id,
        nome: p.titulo,
        apoio: `${p.quantidadeSessoes} ${t('servicos.sessions')} · ${moeda(p.valorTotal)}`,
        imagemUrl: p.imagemUrl,
      }))}
      icone={<Layers />}
      selecionados={linkedIds}
      onChange={setLinkedIds}
      buscaPlaceholder={t('servicos.searchPkg')}
      semItens={t('vincular.noPackages')}
      semResultado={t('promocoes.noPackageFound')}
      nomeUm={t('vincular.package1')}
      nomeVarios={t('vincular.packageN')}
      saving={saving}
      onSave={handleSave}
      onCancel={() => navigate(-1)}
    />
  );
}
