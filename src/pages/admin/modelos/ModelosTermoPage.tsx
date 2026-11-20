import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Copy, FileSignature, Plus, Sparkles, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { professionalsRepo, termosModeloRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import type { TermoModeloModel } from '@/types/models';
import { categorizeModelos } from '@/features/modelos/categorize';
import { useT } from '@/i18n';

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
      toast.success(t('mod.termo.defaultCreated'));
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('mod.termo.defaultError'));
    } finally {
      setBusy(false);
    }
  };

  const duplicar = async (m: TermoModeloModel) => {
    if (!clinicaAtivaId) return;
    setBusy(true);
    try {
      await termosModeloRepo.create({
        clinicaId: clinicaAtivaId, nome: `${m.nome}${t('mod.copySuffix')}`, descricao: m.descricao, conteudo: m.conteudo, ordem: m.ordem + 1,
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

  const inativar = async (m: TermoModeloModel) => {
    setBusy(true);
    try {
      await termosModeloRepo.setAtivo(m.id, false);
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
        title={t('mod.termo.title')}
        subtitle={t('mod.termo.subtitle')}
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/novo`)}>
            {t('mod.newModel')}
          </Button>
        }
      />

      {modelos.length === 0 ? (
        <EmptyState
          title={t('mod.termo.empty.title')}
          description={t('mod.termo.empty.desc')}
          icon={<FileSignature className="h-10 w-10" />}
          action={
            <Button variant="outline" leftIcon={<Sparkles className="h-4 w-4" />} loading={busy} onClick={seed}>
              {t('mod.termo.createDefault')}
            </Button>
          }
        />
      ) : (
        (() => {
          const { clinica, meus, outros } = categorizeModelos(modelos, userId, adminIds);

          const renderCard = (m: TermoModeloModel, editavel: boolean) => (
            <Card key={m.id} className="flex items-center gap-3">
              <span className="rounded-full bg-primary/10 p-2 text-primary">
                <FileSignature className="h-5 w-5" />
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
        })()
      )}
    </div>
  );
}
