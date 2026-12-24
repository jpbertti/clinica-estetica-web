import { useEffect, useState } from 'react';
import { FileText, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import type { FichaAnamneseModel, ModeloFichaModel } from '@/types/models';
import { anamneseRepo, modelosFichaRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/dialogs/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import { dataBR } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const VazioFichasAdmin = iconeSistema('vazio-fichas-admin');

interface Props {
  fichas: FichaAnamneseModel[];
  /** Base de URL conforme o papel: /admin/clientes/:id ou /profissional/clientes/:id */
  basePath: string;
  canDelete: boolean;
  /** Abre o seletor de modelo automaticamente (atalho vindo da agenda). */
  autoNew?: boolean;
  onOpen: (fichaId: string) => void;
  /** Cria uma ficha nova a partir de um modelo da clínica. */
  onNew: (modeloId: string) => void;
  onChanged: () => void;
}

export function ProntuarioList({ fichas, canDelete, autoNew, onOpen, onNew, onChanged }: Props) {
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [novaOpen, setNovaOpen] = useState(!!autoNew);
  const [modelos, setModelos] = useState<ModeloFichaModel[]>([]);
  const [modelosLoading, setModelosLoading] = useState(false);
  const [toDelete, setToDelete] = useState<FichaAnamneseModel | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!novaOpen || !clinicaAtivaId) return;
    setModelosLoading(true);
    modelosFichaRepo
      .listByClinic(clinicaAtivaId)
      .then(setModelos)
      .catch(() => setModelos([]))
      .finally(() => setModelosLoading(false));
  }, [novaOpen, clinicaAtivaId]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await anamneseRepo.remove(toDelete.id);
      toast.success('Ficha excluída.');
      setToDelete(null);
      onChanged();
    } catch (e) {
      toast.error(humanizeError(e, 'Erro ao excluir.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-ink-muted">{fichas.length} {fichas.length === 1 ? 'ficha registrada' : 'fichas registradas'}</p>
        <Button leftIcon={<Adicionar />} onClick={() => setNovaOpen(true)}>
          Nova ficha
        </Button>
      </div>

      {fichas.length === 0 ? (
        <EmptyState title="Nenhuma ficha registrada." description="Crie a primeira ficha de anamnese deste cliente." icon={<VazioFichasAdmin />} />
      ) : (
        <div className="space-y-3">
          {fichas.map((f) => (
            <Card key={f.id} className="flex items-center gap-3">
              <span className="rounded-full bg-primary/10 p-2 text-primary">
                <FileText className="h-5 w-5" />
              </span>
              <button type="button" onClick={() => onOpen(f.id)} className="min-w-0 flex-1 text-left">
                <p className="font-semibold text-primary">
                  Ficha {f.modeloNome ?? f.tipo}
                </p>
                <p className="text-xs text-ink-muted">
                  {dataBR(f.criadoEm)}
                  {f.servicoNome ? ` · ${f.servicoNome}` : ''}
                  {f.profissionalNome ? ` · ${f.profissionalNome}` : ''}
                </p>
              </button>
              {canDelete && (
                <button type="button"
                  onClick={() => setToDelete(f)}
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
      <Modal open={novaOpen} onClose={() => setNovaOpen(false)} title="Nova ficha" subtitle="Escolha o modelo" size="sm">
        {modelosLoading ? (
          <p className="py-4 text-center text-sm text-ink-muted">Carregando modelos…</p>
        ) : modelos.length === 0 ? (
          <p className="py-4 text-center text-sm text-ink-muted">
            Nenhum modelo cadastrado. Crie modelos em <strong>Modelos de Ficha</strong>.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {modelos.map((m) => (
              <TipoCard
                key={m.id}
                icon={<FileText className="h-6 w-6" />}
                label={m.nome}
                onClick={() => { setNovaOpen(false); onNew(m.id); }}
              />
            ))}
          </div>
        )}
      </Modal>

      {/* Modal: confirmar exclusão */}
      <Modal
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title="Excluir ficha?"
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

function TipoCard({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-2 rounded-xl border border-divider p-5 text-primary transition-colors hover:border-primary hover:bg-primary-50"
    >
      {icon}
      <span className="font-semibold">{label}</span>
    </button>
  );
}
