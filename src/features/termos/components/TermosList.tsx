import { useEffect, useState } from 'react';
import { FileSignature, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import type { TermoAssinadoModel, TermoModeloModel } from '@/types/models';
import { termosAssinadosRepo, termosModeloRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/dialogs/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import { dateBR } from '@/utils/format';
import { humanizeError } from '@/lib/errors';

interface Props {
  termos: TermoAssinadoModel[];
  canDelete: boolean;
  /** Abre o seletor de modelo automaticamente (atalho vindo da agenda). */
  autoNew?: boolean;
  onOpen: (termoId: string) => void;
  onNew: (modeloId: string) => void;
  onChanged: () => void;
}

export function TermosList({ termos, canDelete, autoNew, onOpen, onNew, onChanged }: Props) {
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [novaOpen, setNovaOpen] = useState(!!autoNew);
  const [modelos, setModelos] = useState<TermoModeloModel[]>([]);
  const [modelosLoading, setModelosLoading] = useState(false);
  const [toDelete, setToDelete] = useState<TermoAssinadoModel | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!novaOpen || !clinicaAtivaId) return;
    setModelosLoading(true);
    termosModeloRepo
      .listByClinic(clinicaAtivaId)
      .then(setModelos)
      .catch(() => setModelos([]))
      .finally(() => setModelosLoading(false));
  }, [novaOpen, clinicaAtivaId]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await termosAssinadosRepo.remove(toDelete.id);
      toast.success('Termo excluído.');
      setToDelete(null);
      onChanged();
    } catch (e: any) {
      toast.error(humanizeError(e, 'Erro ao excluir.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-ink-muted">{termos.length} {termos.length === 1 ? 'termo assinado' : 'termos assinados'}</p>
        <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setNovaOpen(true)}>
          Novo termo
        </Button>
      </div>

      {termos.length === 0 ? (
        <EmptyState
          title="Nenhum termo assinado."
          description="Colete a assinatura de um termo de consentimento deste cliente."
          icon={<FileSignature className="h-10 w-10" />}
        />
      ) : (
        <div className="space-y-3">
          {termos.map((t) => (
            <Card key={t.id} className="flex items-center gap-3">
              <span className="rounded-full bg-primary/10 p-2 text-primary">
                <FileSignature className="h-5 w-5" />
              </span>
              <button type="button" onClick={() => onOpen(t.id)} className="min-w-0 flex-1 text-left">
                <p className="font-semibold text-primary">{t.titulo}</p>
                <p className="text-xs text-ink-muted">
                  Assinado por {t.assinanteNome} · {dateBR(t.assinadoEm)}
                  {t.servicoNome ? ` · ${t.servicoNome}` : ''}
                </p>
              </button>
              {canDelete && (
                <button type="button"
                  onClick={() => setToDelete(t)}
                  className="rounded-md p-2 text-ink-muted hover:bg-status-error-light hover:text-status-error"
                  title="Excluir"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Modal: escolher o modelo */}
      <Modal open={novaOpen} onClose={() => setNovaOpen(false)} title="Novo termo" subtitle="Escolha o modelo" size="sm">
        {modelosLoading ? (
          <p className="py-4 text-center text-sm text-ink-muted">Carregando modelos…</p>
        ) : modelos.length === 0 ? (
          <p className="py-4 text-center text-sm text-ink-muted">
            Nenhum modelo de termo cadastrado. Crie em <strong>Modelos de Termo</strong>.
          </p>
        ) : (
          <div className="space-y-2">
            {modelos.map((m) => (
              <button type="button"
                key={m.id}
                onClick={() => { setNovaOpen(false); onNew(m.id); }}
                className="flex w-full items-center gap-3 rounded-xl border border-divider p-3 text-left transition-colors hover:border-primary hover:bg-primary-50"
              >
                <FileSignature className="h-5 w-5 text-primary" />
                <div className="min-w-0">
                  <p className="font-semibold text-primary">{m.nome}</p>
                  {m.descricao && <p className="truncate text-xs text-ink-muted">{m.descricao}</p>}
                </div>
              </button>
            ))}
          </div>
        )}
      </Modal>

      {/* Modal: confirmar exclusão */}
      <Modal
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title="Excluir termo?"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" className="text-accent hover:bg-accent/10" onClick={() => setToDelete(null)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={deleting} onClick={confirmDelete}>
              Excluir
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink">Esta ação não pode ser desfeita.</p>
      </Modal>
    </div>
  );
}
