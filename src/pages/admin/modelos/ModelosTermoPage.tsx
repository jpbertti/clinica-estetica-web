import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Copy, FileSignature, Plus, Sparkles, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { professionalsRepo, termosModeloRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import type { TermoModeloModel } from '@/types/models';
import { categorizeModelos } from '@/features/modelos/categorize';

export default function ModelosTermoPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const base = isProf ? '/profissional/modelos-termo' : '/admin/modelos-termo';
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const isAdmin = useAuth((s) => s.isAdmin());

  const [modelos, setModelos] = useState<TermoModeloModel[]>([]);
  const [adminIds, setAdminIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!clinicaAtivaId) { setLoading(false); return; }
    setLoading(true);
    try {
      const [lista, admins] = await Promise.all([
        termosModeloRepo.listByClinic(clinicaAtivaId),
        professionalsRepo.getAdminIds(clinicaAtivaId).catch(() => [] as string[]),
      ]);
      setModelos(lista);
      setAdminIds(new Set(admins));
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao carregar modelos.');
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [clinicaAtivaId]);

  const seed = async () => {
    if (!clinicaAtivaId) return;
    setBusy(true);
    try {
      await termosModeloRepo.seedDefault(clinicaAtivaId);
      toast.success('Modelo padrão criado.');
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao criar modelo padrão.');
    } finally {
      setBusy(false);
    }
  };

  const duplicar = async (m: TermoModeloModel) => {
    if (!clinicaAtivaId) return;
    setBusy(true);
    try {
      await termosModeloRepo.create({
        clinicaId: clinicaAtivaId, nome: `${m.nome} (cópia)`, descricao: m.descricao, conteudo: m.conteudo, ordem: m.ordem + 1,
        compartilhado: isAdmin,
      });
      toast.success('Modelo copiado para os seus modelos.');
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao duplicar.');
    } finally {
      setBusy(false);
    }
  };

  const inativar = async (m: TermoModeloModel) => {
    setBusy(true);
    try {
      await termosModeloRepo.setAtivo(m.id, false);
      toast.success('Modelo inativado.');
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao inativar.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className={isProf ? 'mx-auto max-w-6xl' : 'mx-auto max-w-3xl'}>
      <PageHeader
        title="Modelos de Termo"
        subtitle="Termos de consentimento da sua clínica"
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/novo`)}>
            Novo modelo
          </Button>
        }
      />

      {modelos.length === 0 ? (
        <EmptyState
          title="Nenhum modelo de termo ainda."
          description="Crie do zero ou comece com um modelo padrão de consentimento."
          icon={<FileSignature className="h-10 w-10" />}
          action={
            <Button variant="outline" leftIcon={<Sparkles className="h-4 w-4" />} loading={busy} onClick={seed}>
              Criar modelo padrão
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
                className="rounded-md p-2 text-ink-muted hover:bg-bg hover:text-primary" title="Copiar para os meus">
                <Copy className="h-4 w-4" />
              </button>
              {editavel && (
                <button onClick={() => inativar(m)} disabled={busy}
                  className="rounded-md p-2 text-ink-muted hover:bg-status-error-light hover:text-status-error" title="Inativar">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </Card>
          );

          return (
            <div className="space-y-6">
              {clinica.length > 0 && (
                <section>
                  <h2 className="mb-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">Clínica</h2>
                  <div className="space-y-3">{clinica.map((m) => renderCard(m, isAdmin))}</div>
                </section>
              )}
              {meus.length > 0 && (
                <section>
                  <h2 className="mb-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">Meus modelos</h2>
                  <div className="space-y-3">{meus.map((m) => renderCard(m, true))}</div>
                </section>
              )}
              {outros.map((g) => (
                <section key={g.criadorId}>
                  <h2 className="mb-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                    Modelos de {g.criadorNome}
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
