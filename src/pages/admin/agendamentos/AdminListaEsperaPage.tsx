import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarPlus, Clock, Plus, Trash2, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { notificationsRepo, professionalsRepo, servicesRepo, waitlistRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel, ProfileModel, ServiceModel, WaitlistModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { ClientPickerModal } from '@/components/dialogs/ClientPickerModal';
import { dateBR } from '@/utils/format';

export default function AdminListaEsperaPage() {
  const navigate = useNavigate();
  const { userId, clinicaAtivaId } = useAuth();

  const [itens, setItens] = useState<WaitlistModel[]>([]);
  const [servicos, setServicos] = useState<ServiceModel[]>([]);
  const [profissionais, setProfissionais] = useState<ProfessionalModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // formulário de adição
  const [addOpen, setAddOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cliente, setCliente] = useState<ProfileModel | null>(null);
  const [servicoId, setServicoId] = useState('');
  const [profissionalId, setProfissionalId] = useState('');
  const [preferencia, setPreferencia] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [toRemove, setToRemove] = useState<WaitlistModel | null>(null);

  const load = async () => {
    if (!clinicaAtivaId) { setLoading(false); return; }
    setLoading(true);
    try {
      const [list, svc, profs] = await Promise.all([
        waitlistRepo.listByClinic(clinicaAtivaId, 'aguardando'),
        servicesRepo.listActive(clinicaAtivaId).catch(() => []),
        professionalsRepo.list(clinicaAtivaId, false).catch(() => []),
      ]);
      setItens(list);
      setServicos(svc);
      setProfissionais(profs);
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao carregar a lista de espera.');
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [clinicaAtivaId]);

  const resetForm = () => {
    setCliente(null);
    setServicoId('');
    setProfissionalId('');
    setPreferencia('');
    setObservacoes('');
  };

  const handleAdd = async () => {
    if (!clinicaAtivaId) return;
    if (!cliente) { toast.error('Selecione o cliente.'); return; }
    setBusy(true);
    try {
      await waitlistRepo.create({
        clinicaId: clinicaAtivaId,
        clienteId: cliente.id,
        servicoId: servicoId || null,
        profissionalId: profissionalId || null,
        preferencia: preferencia.trim() || null,
        observacoes: observacoes.trim() || null,
        criadoPor: userId,
      });
      toast.success('Cliente adicionado à lista de espera.');
      setAddOpen(false);
      resetForm();
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao adicionar.');
    } finally {
      setBusy(false);
    }
  };

  // Encaixar: marca como encaixado, avisa o cliente e leva para criar o agendamento.
  const encaixar = async (item: WaitlistModel) => {
    setBusy(true);
    try {
      await waitlistRepo.updateStatus(item.id, 'encaixado');
      if (clinicaAtivaId) {
        notificationsRepo
          .create({
            userId: item.clienteId,
            clinicaId: clinicaAtivaId,
            titulo: 'Vaga disponível!',
            mensagem: `Abriu uma vaga${item.servicoNome ? ` para ${item.servicoNome}` : ''}. Entre em contato para agendar.`,
            tipo: 'agendamento',
            metadata: { listaEsperaId: item.id },
          })
          .catch(() => { /* best-effort */ });
      }
      toast.success('Cliente encaixado. Conclua o agendamento.');
      navigate('/admin/agendamentos/novo');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao encaixar.');
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    if (!toRemove) return;
    setBusy(true);
    try {
      await waitlistRepo.remove(toRemove.id);
      toast.success('Removido da lista.');
      setToRemove(null);
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao remover.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Lista de espera"
        subtitle="Clientes aguardando vaga"
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>
            Adicionar
          </Button>
        }
      />

      {itens.length === 0 ? (
        <EmptyState
          icon={<Clock className="h-10 w-10" />}
          title="Lista de espera vazia."
          description="Adicione clientes que aguardam uma vaga; ao abrir horário, use Encaixar."
        />
      ) : (
        <div className="space-y-3">
          {itens.map((i) => (
            <Card key={i.id} className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-primary">{i.clienteNome ?? 'Cliente'}</p>
                <div className="mt-1 space-y-0.5 text-xs text-ink-muted">
                  {i.clienteTelefone && <p>{i.clienteTelefone}</p>}
                  <p>
                    {i.servicoNome ?? 'Qualquer serviço'}
                    {i.profissionalNome ? ` · com ${i.profissionalNome}` : ''}
                  </p>
                  {i.preferencia && <p>Preferência: {i.preferencia}</p>}
                  {i.observacoes && <p>Obs.: {i.observacoes}</p>}
                  <p>Na fila desde {dateBR(i.criadoEm)}</p>
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" leftIcon={<CalendarPlus className="h-4 w-4" />} loading={busy} onClick={() => encaixar(i)}>
                  Encaixar
                </Button>
                <button
                  onClick={() => setToRemove(i)}
                  className="rounded-md p-2 text-ink-muted hover:bg-status-error-light hover:text-status-error"
                  title="Remover"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Adicionar à lista */}
      <Modal
        open={addOpen}
        onClose={() => { setAddOpen(false); resetForm(); }}
        title="Adicionar à lista de espera"
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => { setAddOpen(false); resetForm(); }}>Cancelar</Button>
            <Button loading={busy} onClick={handleAdd}>Adicionar</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label">Cliente</label>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="input-field flex items-center gap-2 text-left"
            >
              <UserRound className="h-4 w-4 shrink-0 text-ink-muted" />
              <span className={cliente ? 'text-ink' : 'text-ink-muted'}>
                {cliente?.nomeCompleto ?? 'Selecionar cliente…'}
              </span>
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label">Serviço (opcional)</label>
              <select className="input-field" value={servicoId} onChange={(e) => setServicoId(e.target.value)}>
                <option value="">Qualquer serviço</option>
                {servicos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Profissional (opcional)</label>
              <select className="input-field" value={profissionalId} onChange={(e) => setProfissionalId(e.target.value)}>
                <option value="">Qualquer profissional</option>
                {profissionais.map((p) => <option key={p.id} value={p.id}>{p.nomeCompleto}</option>)}
              </select>
            </div>
          </div>
          <Input label="Preferência (opcional)" value={preferencia} onChange={(e) => setPreferencia(e.target.value)} placeholder="Ex.: manhãs, sextas, qualquer dia" />
          <Textarea label="Observações (opcional)" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
        </div>
      </Modal>

      <ClientPickerModal
        open={pickerOpen}
        clinicaId={clinicaAtivaId}
        selectedId={cliente?.id ?? null}
        allowClear={false}
        onClose={() => setPickerOpen(false)}
        onSelect={(c) => setCliente(c)}
      />

      <Modal
        open={!!toRemove}
        onClose={() => setToRemove(null)}
        title="Remover da lista?"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => setToRemove(null)}>Cancelar</Button>
            <Button variant="danger" loading={busy} onClick={confirmRemove}>Remover</Button>
          </div>
        }
      >
        <p className="text-sm text-ink">Remover {toRemove?.clienteNome} da lista de espera?</p>
      </Modal>
    </div>
  );
}
