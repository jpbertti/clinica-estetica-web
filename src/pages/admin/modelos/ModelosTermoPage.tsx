import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import toast from 'react-hot-toast';
import { professionalsRepo, termosModeloRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import type { TermoModeloModel } from '@/types/models';
import { ListaModelos } from '@/features/modelos/ListaModelosUI';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

const TermoConsentimento = iconeSistema('termo-consentimento');
const Adicionar = iconeSistema('adicionar');
const VazioTermos = iconeSistema('vazio-termos');

const EMPTY_MODELOS: TermoModeloModel[] = [];
const EMPTY_IDS = new Set<string>();

export default function ModelosTermoPage() {
  const navigate = useNavigate();
  const t = useT();
  const profBack = useProfBack();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const base = isProf ? '/profissional/modelos-termo' : '/admin/modelos-termo';
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const isAdmin = useAuth((s) => s.isAdmin());

  const [busy, setBusy] = useState(false);

  const { data, isLoading: loading, refetch } = useQuery({
    queryKey: ['modelos-termo', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const [lista, admins] = await Promise.all([
        termosModeloRepo.listByClinic(cId),
        professionalsRepo.getAdminIds(cId).catch(() => [] as string[]),
      ]);
      return { modelos: lista, adminIds: new Set(admins) };
    },
  });
  const modelos = data?.modelos ?? EMPTY_MODELOS;
  const adminIds = data?.adminIds ?? EMPTY_IDS;
  const load = async () => { await refetch(); };

  const seed = async () => {
    if (!clinicaAtivaId) return;
    setBusy(true);
    try {
      await termosModeloRepo.seedDefault(clinicaAtivaId);
      toast.success(t('modelos.termo.defaultCreated'));
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('modelos.termo.defaultError')));
    } finally {
      setBusy(false);
    }
  };

  const duplicar = async (m: TermoModeloModel) => {
    if (!clinicaAtivaId) return;
    setBusy(true);
    try {
      await termosModeloRepo.create({
        clinicaId: clinicaAtivaId, nome: `${m.nome}${t('modelos.copySuffix')}`, descricao: m.descricao, conteudo: m.conteudo, ordem: m.ordem + 1,
        compartilhado: isAdmin,
      });
      toast.success(t('modelos.copiedToMine'));
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('modelos.duplicateError')));
    } finally {
      setBusy(false);
    }
  };

  const inativar = async (m: TermoModeloModel) => {
    const ok = await confirmar({
      variant: 'danger',
      title: t('modelos.inactivateTitle'),
      message: t('modelos.inactivateDesc', { nome: m.nome }),
      confirmLabel: t('modelos.inactivate'),
    });
    if (!ok) return;
    setBusy(true);
    try {
      await termosModeloRepo.setAtivo(m.id, false);
      toast.success(t('modelos.inactivated'));
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('modelos.inactivateError')));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;

  const novo = t('modelos.newModel');

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack ?? '/admin/configuracoes'}
        title={t('modelos.termo.title')}
        subtitle={t('modelos.termo.subtitle')}
        actions={
          <>
            <Button leftIcon={<Adicionar />} onClick={() => navigate(`${base}/novo`)} className="sm:hidden" aria-label={novo}>
              <span className="sr-only">{novo}</span>
            </Button>
            <Button leftIcon={<Adicionar />} onClick={() => navigate(`${base}/novo`)} className="hidden sm:inline-flex">
              {novo}
            </Button>
          </>
        }
      />

      {modelos.length === 0 ? (
        <EmptyState
          title={t('modelos.termo.empty.title')}
          description={t('modelos.termo.empty.desc')}
          icon={<VazioTermos />}
          action={
            <Button variant="outline" leftIcon={<Sparkles className="h-4 w-4" />} loading={busy} onClick={seed}>
              {t('modelos.termo.createDefault')}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-8">
          <ListaModelos
            modelos={modelos}
            userId={userId}
            adminIds={adminIds}
            isAdmin={isAdmin}
            icone={<TermoConsentimento />}
            busy={busy}
            onAbrir={(m) => navigate(`${base}/${m.id}`)}
            onCopiar={duplicar}
            onInativar={inativar}
          />
        </div>
      )}
    </div>
  );
}
