import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Copy, FileText, Plus, Sparkles, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { modelosFichaRepo, professionalsRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import type { ModeloFichaModel } from '@/types/models';
import { MODELOS_SEED, type ModeloSeed } from '@/features/anamnese/schema/seeds';
import { categorizeModelos } from '@/features/modelos/categorize';
import { useT } from '@/i18n';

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
      toast.success(`${t('mod.ficha.copiedPrefix')}"${seed.nome}"${t('mod.ficha.copiedSuffix')}`);
      navigate(`${base}/${created.id}`);
    } catch (e: any) {
      toast.error(e?.message ?? t('mod.ficha.copyExampleError'));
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
        clinicaId: clinicaAtivaId, nome: `${m.nome}${t('mod.copySuffix')}`, descricao: m.descricao, schema: m.schema, ordem: m.ordem + 1,
        compartilhado: isAdmin,
      });
      toast.success(t('mod.copiedToMine'));
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('mod.duplicateError'));
    } finally {
      setBusy(false);
    }
  };

  const inativar = async (m: ModeloFichaModel) => {
    setBusy(true);
    try {
      await modelosFichaRepo.setAtivo(m.id, false);
      toast.success(t('mod.inactivated'));
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('mod.inactivateError'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className={isProf ? 'mx-auto max-w-6xl' : 'mx-auto max-w-3xl'}>
      <PageHeader
        back={profBack}
        title={t('mod.ficha.title')}
        subtitle={t('mod.ficha.subtitle')}
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/novo`)}>
            {t('mod.newModel')}
          </Button>
        }
      />

      {(() => {
        const { clinica, meus, outros } = categorizeModelos(modelos, userId, adminIds);

        const renderCard = (m: ModeloFichaModel, editavel: boolean) => (
          <Card key={m.id} className="flex items-center gap-3">
            <span className="rounded-full bg-primary/10 p-2 text-primary">
              <FileText className="h-5 w-5" />
            </span>
            {editavel ? (
              <button onClick={() => navigate(`${base}/${m.id}`)} className="min-w-0 flex-1 text-left">
                <p className="font-semibold text-primary">{m.nome}</p>
                {m.descricao && <p className="truncate text-xs text-ink-muted">{m.descricao}</p>}
              </button>
            ) : (
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-primary">{m.nome}</p>
                {m.descricao && <p className="truncate text-xs text-ink-muted">{m.descricao}</p>}
              </div>
            )}
            <button onClick={() => duplicar(m)} disabled={busy}
              className="rounded-md p-2 text-ink-muted hover:bg-bg hover:text-primary" title={t('mod.copyToMine')}>
              <Copy className="h-4 w-4" />
            </button>
            {editavel && (
              <button onClick={() => inativar(m)} disabled={busy}
                className="rounded-md p-2 text-ink-muted hover:bg-status-error-light hover:text-status-error" title={t('mod.inactivate')}>
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </Card>
        );

        if (modelos.length === 0) {
          return (
            <EmptyState
              title={t('mod.ficha.empty.title')}
              description={t('mod.ficha.empty.desc')}
              icon={<FileText className="h-10 w-10" />}
            />
          );
        }

        return (
          <div className="space-y-6">
            {clinica.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">{t('mod.section.clinica')}</h2>
                <div className="space-y-3">{clinica.map((m) => renderCard(m, isAdmin))}</div>
              </section>
            )}
            {meus.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">{t('mod.section.meus')}</h2>
                <div className="space-y-3">{meus.map((m) => renderCard(m, true))}</div>
              </section>
            )}
            {outros.map((g) => (
              <section key={g.criadorId}>
                <h2 className="mb-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                  {t('mod.section.outrosPrefix')}{g.criadorNome}
                </h2>
                <div className="space-y-3">{g.modelos.map((m) => renderCard(m, false))}</div>
              </section>
            ))}
          </div>
        );
      })()}

      {/* Exemplos prontos — sempre disponíveis para copiar/editar */}
      <div className="mt-8">
        <div className="mb-1 flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-accent" />
          <h2 className="font-display text-lg text-primary">{t('mod.examples.title')}</h2>
        </div>
        <p className="mb-3 text-sm text-ink-muted">
          {t('mod.examples.desc')}
        </p>
        <div className="space-y-3">
          {MODELOS_SEED.map((seed) => (
            <Card key={seed.nome} className="flex items-center gap-3">
              <span className="rounded-full bg-accent/10 p-2 text-accent">
                <FileText className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-semibold text-primary">
                  {seed.nome}
                  <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent">
                    {t('mod.examples.badge')}
                  </span>
                </p>
                <p className="truncate text-xs text-ink-muted">{seed.descricao}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Copy className="h-4 w-4" />}
                loading={busy}
                onClick={() => copiarExemplo(seed)}
              >
                {t('mod.examples.copyEdit')}
              </Button>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
