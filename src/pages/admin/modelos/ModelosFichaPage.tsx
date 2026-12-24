import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import toast from 'react-hot-toast';
import { modelosFichaRepo, professionalsRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { SecaoForm } from '@/components/common/SecaoForm';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import type { ModeloFichaModel } from '@/types/models';
import { MODELOS_SEED, type ModeloSeed } from '@/features/anamnese/schema/seeds';
import { ListaModelos } from '@/features/modelos/ListaModelosUI';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

const Copiar = iconeSistema('copiar');

const FichaAnamnese = iconeSistema('ficha-anamnese');
const Adicionar = iconeSistema('adicionar');
const VazioFichasAdmin = iconeSistema('vazio-fichas-admin');

const EMPTY_MODELOS: ModeloFichaModel[] = [];
const EMPTY_IDS = new Set<string>();

export default function ModelosFichaPage() {
  const navigate = useNavigate();
  const t = useT();
  const profBack = useProfBack();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const base = isProf ? '/profissional/modelos-ficha' : '/admin/modelos-ficha';
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const isAdmin = useAuth((s) => s.isAdmin());

  const [busy, setBusy] = useState(false);

  const { data, isLoading: loading, refetch } = useQuery({
    queryKey: ['modelos-ficha', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const [lista, admins] = await Promise.all([
        modelosFichaRepo.listByClinic(cId),
        professionalsRepo.getAdminIds(cId).catch(() => [] as string[]),
      ]);
      return { modelos: lista, adminIds: new Set(admins) };
    },
  });
  const modelos = data?.modelos ?? EMPTY_MODELOS;
  const adminIds = data?.adminIds ?? EMPTY_IDS;
  const load = async () => { await refetch(); };

  /** Copia um exemplo (Facial/Corporal) como um modelo editável da clínica e abre o editor. */
  const copiarExemplo = async (seed: ModeloSeed) => {
    if (!clinicaAtivaId) return;
    setBusy(true);
    try {
      const created = await modelosFichaRepo.create({
        clinicaId: clinicaAtivaId,
        nome: seed.nome,
        descricao: seed.descricao,
        schema: seed.schema,
        ordem: modelos.length,
        compartilhado: isAdmin,
      });
      toast.success(`${t('modelos.ficha.copiedPrefix')}"${seed.nome}"${t('modelos.ficha.copiedSuffix')}`);
      navigate(`${base}/${created.id}`);
    } catch (e) {
      toast.error(humanizeError(e, t('modelos.ficha.copyExampleError')));
    } finally {
      setBusy(false);
    }
  };

  const duplicar = async (m: ModeloFichaModel) => {
    if (!clinicaAtivaId) return;
    setBusy(true);
    try {
      // Cópia vira modelo do usuário atual. Profissional → privado; admin → da clínica.
      await modelosFichaRepo.create({
        clinicaId: clinicaAtivaId, nome: `${m.nome}${t('modelos.copySuffix')}`, descricao: m.descricao, schema: m.schema, ordem: m.ordem + 1,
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

  const inativar = async (m: ModeloFichaModel) => {
    const ok = await confirmar({
      variant: 'danger',
      title: t('modelos.inactivateTitle'),
      message: t('modelos.inactivateDesc', { nome: m.nome }),
      confirmLabel: t('modelos.inactivate'),
    });
    if (!ok) return;
    setBusy(true);
    try {
      await modelosFichaRepo.setAtivo(m.id, false);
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
        title={t('modelos.ficha.title')}
        subtitle={t('modelos.ficha.subtitle')}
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

      <div className="flex flex-col gap-8">
        {modelos.length === 0 ? (
          <EmptyState title={t('modelos.ficha.empty.title')} description={t('modelos.ficha.empty.desc')} icon={<VazioFichasAdmin />} />
        ) : (
          <ListaModelos
            modelos={modelos}
            userId={userId}
            adminIds={adminIds}
            isAdmin={isAdmin}
            icone={<FichaAnamnese />}
            busy={busy}
            onAbrir={(m) => navigate(`${base}/${m.id}`)}
            onCopiar={duplicar}
            onInativar={inativar}
          />
        )}

        {/* Exemplos prontos, sempre disponíveis para copiar e editar */}
        <SecaoForm eyebrow={t('modelos.examples.eyebrow')} titulo={t('modelos.examples.title')} apoio={t('modelos.examples.desc')}>
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {MODELOS_SEED.map((seed) => (
              <li key={seed.nome} className="flex items-center gap-3 px-4 py-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft-gold text-accent">
                  <FileText className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-lg font-bold text-primary">{seed.nome}</span>
                  <span className="block truncate text-sm text-ink-muted">{seed.descricao}</span>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  leftIcon={<Copiar />}
                  disabled={busy}
                  onClick={() => copiarExemplo(seed)}
                  aria-label={`${t('modelos.examples.copyEdit')}: ${seed.nome}`}
                >
                  {t('modelos.examples.copy')}
                </Button>
              </li>
            ))}
          </ul>
        </SecaoForm>
      </div>
    </div>
  );
}
