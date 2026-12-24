import { useEffect, useState, useCallback } from 'react';
import { Ban, FileSignature } from 'lucide-react';
import toast from 'react-hot-toast';
import type { TermoAssinadoModel, TermoModeloModel } from '@/types/models';
import { termosAssinadosRepo, termosModeloRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/dialogs/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { EmptyState } from '@/components/common/EmptyState';
import { dataBR } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const VazioTermos = iconeSistema('vazio-termos');

interface Props {
  termos: TermoAssinadoModel[];
  /** Admin: invalida um termo (com motivo). Termo assinado não é apagado. */
  canInvalidate: boolean;
  /** Abre o seletor de modelo automaticamente (atalho vindo da agenda). */
  autoNew?: boolean;
  onOpen: (termoId: string) => void;
  onNew: (modeloId: string) => void;
  onChanged: () => void;
}

export function TermosList({ termos, canInvalidate, autoNew, onOpen, onNew, onChanged }: Props) {
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [novaOpen, setNovaOpen] = useState(!!autoNew);
  const [modelos, setModelos] = useState<TermoModeloModel[]>([]);
  const [modelosLoading, setModelosLoading] = useState(false);
  const [aInvalidar, setAInvalidar] = useState<TermoAssinadoModel | null>(null);
  const [motivo, setMotivo] = useState('');
  const [invalidando, setInvalidando] = useState(false);

  useEffect(() => {
    if (!novaOpen || !clinicaAtivaId) return;
    setModelosLoading(true);
    termosModeloRepo
      .listByClinic(clinicaAtivaId)
      .then(setModelos)
      .catch(() => setModelos([]))
      .finally(() => setModelosLoading(false));
  }, [novaOpen, clinicaAtivaId]);

  // Estável: o Modal refaz o foco quando onClose muda.
  const fecharInvalidar = useCallback(() => {
    setAInvalidar(null);
    setMotivo('');
  }, []);

  const confirmarInvalidar = async () => {
    if (!aInvalidar || !motivo.trim()) return;
    setInvalidando(true);
    try {
      await termosAssinadosRepo.invalidar(aInvalidar.id, motivo.trim());
      toast.success('Termo invalidado.');
      fecharInvalidar();
      onChanged();
    } catch (e) {
      toast.error(humanizeError(e, 'Erro ao invalidar o termo.'));
    } finally {
      setInvalidando(false);
    }
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-ink-muted">{termos.length} {termos.length === 1 ? 'termo assinado' : 'termos assinados'}</p>
        <Button leftIcon={<Adicionar />} onClick={() => setNovaOpen(true)}>
          Novo termo
        </Button>
      </div>

      {termos.length === 0 ? (
        <EmptyState
          title="Nenhum termo assinado."
          description="Colete a assinatura de um termo de consentimento deste cliente."
          icon={<VazioTermos />}
        />
      ) : (
        <div className="space-y-3">
          {termos.map((t) => (
            <Card key={t.id} className="flex items-center gap-3">
              <span className={t.invalidadoEm ? 'rounded-full bg-divider p-2 text-ink-muted' : 'rounded-full bg-primary/10 p-2 text-primary'}>
                <FileSignature className="h-5 w-5" />
              </span>
              <button type="button" onClick={() => onOpen(t.id)} className="min-w-0 flex-1 text-left">
                <p className={t.invalidadoEm ? 'font-semibold text-ink-muted line-through' : 'font-semibold text-primary'}>{t.titulo}</p>
                <p className="text-xs text-ink-muted">
                  Assinado por {t.assinanteNome} · {dataBR(t.assinadoEm)}
                  {t.servicoNome ? ` · ${t.servicoNome}` : ''}
                </p>
                {t.invalidadoEm && (
                  <p className="mt-1 text-xs font-semibold text-status-error">
                    Invalidado em {dataBR(t.invalidadoEm)}
                    {t.motivoInvalidacao ? ` · ${t.motivoInvalidacao}` : ''}
                  </p>
                )}
              </button>
              {canInvalidate && !t.invalidadoEm && (
                <button type="button"
                  onClick={() => setAInvalidar(t)}
                  className="rounded-md p-2 text-ink-muted hover:bg-status-error-light hover:text-status-error"
                  title="Invalidar"
                  aria-label={`Invalidar ${t.titulo.toLowerCase()}`}
                >
                  <Ban className="h-4 w-4" />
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

      {/* Modal: invalidar (o termo fica na ficha, marcado) */}
      <Modal
        open={!!aInvalidar}
        onClose={fecharInvalidar}
        title="Invalidar termo?"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" className="text-accent hover:bg-accent/10" onClick={fecharInvalidar}>
              Cancelar
            </Button>
            <Button variant="danger" loading={invalidando} disabled={!motivo.trim()} onClick={confirmarInvalidar}>
              Invalidar
            </Button>
          </div>
        }
      >
        <p className="mb-3 text-sm text-ink">
          O termo continua guardado na ficha, marcado como invalidado, com a data e o motivo. Não dá para desfazer.
        </p>
        <Textarea
          id="motivo-invalidacao"
          label="Motivo"
          value={motivo}
          maxLength={500}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Ex.: assinado na ficha da cliente errada"
        />
      </Modal>
    </div>
  );
}
