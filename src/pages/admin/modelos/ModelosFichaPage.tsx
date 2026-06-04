import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Copy, FileText, Plus, Sparkles, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { modelosFichaRepo, professionalsRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import type { ModeloFichaModel } from '@/types/models';
import { MODELOS_SEED, type ModeloSeed } from '@/features/anamnese/schema/seeds';
import { categorizeModelos } from '@/features/modelos/categorize';

export default function ModelosFichaPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const base = isProf ? '/profissional/modelos-ficha' : '/admin/modelos-ficha';
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const isAdmin = useAuth((s) => s.isAdmin());

  const [modelos, setModelos] = useState<ModeloFichaModel[]>([]);
  const [adminIds, setAdminIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!clinicaAtivaId) { setLoading(false); return; }
    setLoading(true);
    try {
      const [lista, admins] = await Promise.all([
        modelosFichaRepo.listByClinic(clinicaAtivaId),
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
      toast.success(`Exemplo "${seed.nome}" copiado. Edite como quiser.`);
      navigate(`${base}/${created.id}`);
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao copiar o exemplo.');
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
        clinicaId: clinicaAtivaId, nome: `${m.nome} (cópia)`, descricao: m.descricao, schema: m.schema, ordem: m.ordem + 1,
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

  const inativar = async (m: ModeloFichaModel) => {
    setBusy(true);
    try {
      await modelosFichaRepo.setAtivo(m.id, false);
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
        title="Modelos de ficha"
        subtitle="Personalize as fichas de anamnese da sua clínica"
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/novo`)}>
            Novo modelo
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

        if (modelos.length === 0) {
          return (
            <EmptyState
              title="Nenhum modelo ainda."
              description="Crie um modelo do zero ou copie um dos exemplos prontos abaixo."
              icon={<FileText className="h-10 w-10" />}
            />
          );
        }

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
      })()}

      {/* Exemplos prontos — sempre disponíveis para copiar/editar */}
      <div className="mt-8">
        <div className="mb-1 flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-accent" />
          <h2 className="font-display text-lg text-primary">Exemplos prontos</h2>
        </div>
        <p className="mb-3 text-sm text-ink-muted">
          Baseados nas fichas de avaliação facial e corporal da clínica. Copie para a sua clínica e edite à vontade.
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
                    Exemplo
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
                Copiar e editar
              </Button>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
