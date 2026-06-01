import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Copy, FileText, Plus, Power, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import { modelosFichaRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import type { ModeloFichaModel } from '@/types/models';

export default function ModelosFichaPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const base = isProf ? '/profissional/modelos-ficha' : '/admin/modelos-ficha';
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const [modelos, setModelos] = useState<ModeloFichaModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!clinicaAtivaId) { setLoading(false); return; }
    setLoading(true);
    try {
      setModelos(await modelosFichaRepo.listByClinic(clinicaAtivaId));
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
      await modelosFichaRepo.seedDefaults(clinicaAtivaId);
      toast.success('Modelos padrão criados.');
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao criar modelos padrão.');
    } finally {
      setBusy(false);
    }
  };

  const duplicar = async (m: ModeloFichaModel) => {
    if (!clinicaAtivaId) return;
    setBusy(true);
    try {
      await modelosFichaRepo.create({
        clinicaId: clinicaAtivaId, nome: `${m.nome} (cópia)`, descricao: m.descricao, schema: m.schema, ordem: m.ordem + 1,
      });
      toast.success('Modelo duplicado.');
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
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Modelos de ficha"
        subtitle="Personalize as fichas de anamnese da sua clínica"
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/novo`)}>
            Novo modelo
          </Button>
        }
      />

      {modelos.length === 0 ? (
        <EmptyState
          title="Nenhum modelo ainda."
          description="Crie modelos do zero ou comece com os modelos padrão (Facial e Corporal)."
          icon={<FileText className="h-10 w-10" />}
          action={
            <Button variant="outline" leftIcon={<Sparkles className="h-4 w-4" />} loading={busy} onClick={seed}>
              Criar modelos padrão
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {modelos.map((m) => (
            <Card key={m.id} className="flex items-center gap-3">
              <span className="rounded-full bg-primary/10 p-2 text-primary">
                <FileText className="h-5 w-5" />
              </span>
              <button onClick={() => navigate(`${base}/${m.id}`)} className="min-w-0 flex-1 text-left">
                <p className="font-semibold text-primary">{m.nome}</p>
                {m.descricao && <p className="truncate text-xs text-ink-muted">{m.descricao}</p>}
              </button>
              <button onClick={() => duplicar(m)} disabled={busy}
                className="rounded-md p-2 text-ink-muted hover:bg-bg hover:text-primary" title="Duplicar">
                <Copy className="h-4 w-4" />
              </button>
              <button onClick={() => inativar(m)} disabled={busy}
                className="rounded-md p-2 text-ink-muted hover:bg-status-error-light hover:text-status-error" title="Inativar">
                <Power className="h-4 w-4" />
              </button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
