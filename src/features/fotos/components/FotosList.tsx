import { useEffect, useRef, useState } from 'react';
import { Columns2, Images, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import type { FotoSessaoModel } from '@/types/models';
import { fotosAntesDepoisRepo } from '@/repositories';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/dialogs/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import { dataBR } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';
import { fotosComparaveis } from '@/features/linhaTempo/linhaTempo';
import { CompararFotos } from './CompararFotos';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const VazioFotos = iconeSistema('vazio-fotos');

interface Props {
  fotos: FotoSessaoModel[];
  canDelete: boolean;
  /** Atalho vindo da agenda: abre a criação de uma nova sessão automaticamente. */
  autoNew?: boolean;
  onOpen: (sessaoId: string) => void;
  onNew: () => void;
  onChanged: () => void;
}

export function FotosList({ fotos, canDelete, autoNew, onOpen, onNew, onChanged }: Props) {
  const autoFired = useRef(false);
  const [toDelete, setToDelete] = useState<FotoSessaoModel | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [comparar, setComparar] = useState(false);
  const t = useT();
  // Comparar pede pelo menos duas fotos, de qualquer sessão.
  const podeComparar = fotosComparaveis(fotos).length >= 2;

  useEffect(() => {
    if (autoNew && !autoFired.current) {
      autoFired.current = true;
      onNew();
    }
  }, [autoNew, onNew]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await fotosAntesDepoisRepo.removeSessao(toDelete);
      toast.success('Sessão de fotos excluída.');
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">{fotos.length} {fotos.length === 1 ? 'sessão de fotos' : 'sessões de fotos'}</p>
        <div className="flex gap-2">
          {podeComparar && (
            <Button variant="outline" leftIcon={<Columns2 className="h-4 w-4" />} onClick={() => setComparar(true)}>
              {t('foto.comparar')}
            </Button>
          )}
          <Button leftIcon={<Adicionar />} onClick={onNew}>
            Nova sessão
          </Button>
        </div>
      </div>
      <CompararFotos sessoes={fotos} open={comparar} onClose={() => setComparar(false)} />

      {fotos.length === 0 ? (
        <EmptyState
          title="Nenhuma foto registrada."
          description="Registre fotos antes/depois para acompanhar a evolução do cliente."
          icon={<VazioFotos />}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {fotos.map((s) => {
            const arquivos = s.arquivos ?? [];
            const capa = arquivos.find((a) => a.url)?.url ?? null;
            const nAntes = arquivos.filter((a) => a.momento === 'antes').length;
            const nDepois = arquivos.filter((a) => a.momento === 'depois').length;
            return (
              <Card key={s.id} className="flex items-center gap-3">
                <button type="button" onClick={() => onOpen(s.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-soft-green">
                    {capa ? (
                      <img loading="lazy" decoding="async" src={capa} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Images className="h-6 w-6 text-primary" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <p className="truncate font-semibold text-primary">{s.titulo}</p>
                    <p className="text-xs text-ink-muted">
                      {s.regiao ? `${s.regiao} · ` : ''}
                      {nAntes} antes · {nDepois} depois
                    </p>
                    <p className="text-xs text-ink-muted">{dataBR(s.dataSessao ?? s.criadoEm)}</p>
                  </span>
                </button>
                {canDelete && (
                  <button type="button"
                    onClick={() => setToDelete(s)}
                    className="rounded-md p-2 text-ink-muted hover:bg-status-error-light hover:text-status-error"
                    title="Excluir"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title="Excluir sessão de fotos?"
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
        <p className="text-sm text-ink">Todas as fotos desta sessão serão removidas. Esta ação não pode ser desfeita.</p>
      </Modal>
    </div>
  );
}
