import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { CalendarPlus, Clock, Plus, Search, Trash2, UserRound, X } from 'lucide-react';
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
import { cn } from '@/lib/cn';

/** Dias da semana (0=Dom … 6=Sáb), na ordem natural da semana. */
const DIAS = [
  { v: 0, label: 'Dom' },
  { v: 1, label: 'Seg' },
  { v: 2, label: 'Ter' },
  { v: 3, label: 'Qua' },
  { v: 4, label: 'Qui' },
  { v: 5, label: 'Sex' },
  { v: 6, label: 'Sáb' },
];
const diaLabel = (v: number) => DIAS.find((d) => d.v === v)?.label ?? '';

type SortBy = 'entrada' | 'dia' | 'cliente';

/** Seletor de dias da semana em "chips" (multi-seleção). */
function DayChips({
  value,
  onChange,
  size = 'md',
}: {
  value: number[];
  onChange: (v: number[]) => void;
  size?: 'sm' | 'md';
}) {
  const toggle = (d: number) =>
    onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d]);
  return (
    <div className="flex flex-wrap gap-1.5">
      {DIAS.map((d) => {
        const active = value.includes(d.v);
        return (
          <button
            key={d.v}
            type="button"
            onClick={() => toggle(d.v)}
            className={cn(
              'rounded-full border font-semibold transition',
              size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs',
              active
                ? 'border-primary bg-primary text-white'
                : 'border-divider bg-white text-ink hover:bg-bg'
            )}
          >
            {d.label}
          </button>
        );
      })}
    </div>
  );
}

export default function AdminListaEsperaPage() {
  const navigate = useNavigate();
  const isProf = useLocation().pathname.startsWith('/profissional');
  const { userId, clinicaAtivaId } = useAuth();

  const [itens, setItens] = useState<WaitlistModel[]>([]);
  const [servicos, setServicos] = useState<ServiceModel[]>([]);
  const [profissionais, setProfissionais] = useState<ProfessionalModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // busca / filtro / ordenação
  const [search, setSearch] = useState('');
  const [filterDays, setFilterDays] = useState<number[]>([]);
  const [filterTime, setFilterTime] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('entrada');

  // formulário de adição
  const [addOpen, setAddOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cliente, setCliente] = useState<ProfileModel | null>(null);
  const [servicoId, setServicoId] = useState('');
  const [profissionalId, setProfissionalId] = useState('');
  const [diasSemana, setDiasSemana] = useState<number[]>([]);
  const [horaInicio, setHoraInicio] = useState('');
  const [horaFim, setHoraFim] = useState('');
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
    setDiasSemana([]);
    setHoraInicio('');
    setHoraFim('');
    setPreferencia('');
    setObservacoes('');
  };

  const handleAdd = async () => {
    if (!clinicaAtivaId) return;
    if (!cliente) { toast.error('Selecione o cliente.'); return; }
    if (horaInicio && horaFim && horaFim <= horaInicio) {
      toast.error('O horário final deve ser maior que o inicial.');
      return;
    }
    setBusy(true);
    try {
      await waitlistRepo.create({
        clinicaId: clinicaAtivaId,
        clienteId: cliente.id,
        servicoId: servicoId || null,
        profissionalId: profissionalId || null,
        diasSemana,
        horaInicio: horaInicio || null,
        horaFim: horaFim || null,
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

  // Encaixar: marca como encaixado, avisa o cliente e leva para criar o
  // agendamento já com cliente/serviço/profissional pré-selecionados.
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
      navigate(isProf ? '/profissional/novo-agendamento' : '/admin/agendamentos/novo', {
        state: {
          waitlist: {
            clienteId: item.clienteId,
            clienteNome: item.clienteNome,
            servicoId: item.servicoId,
            profissionalId: item.profissionalId,
          },
        },
      });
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

  // Aplica busca + filtros + ordenação.
  const visiveis = useMemo(() => {
    const q = search.trim().toLowerCase();
    let arr = itens.filter((i) => {
      if (q) {
        const hay = `${i.clienteNome ?? ''} ${i.clienteTelefone ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filterDays.length > 0) {
        const dias = i.diasSemana ?? [];
        // Sem dias marcados = disponível qualquer dia → casa com qualquer filtro.
        if (dias.length > 0 && !dias.some((d) => filterDays.includes(d))) return false;
      }
      if (filterTime) {
        // Sem intervalo = qualquer horário. Com intervalo, precisa conter o horário.
        if (i.horaInicio && i.horaFim) {
          if (filterTime < i.horaInicio || filterTime > i.horaFim) return false;
        }
      }
      return true;
    });

    arr = [...arr];
    if (sortBy === 'cliente') {
      arr.sort((a, b) => (a.clienteNome ?? '').localeCompare(b.clienteNome ?? '', 'pt-BR'));
    } else if (sortBy === 'dia') {
      const minDay = (i: WaitlistModel) =>
        (i.diasSemana && i.diasSemana.length > 0) ? Math.min(...i.diasSemana) : 99;
      arr.sort((a, b) => minDay(a) - minDay(b));
    } else {
      arr.sort((a, b) => (a.criadoEm ?? '').localeCompare(b.criadoEm ?? ''));
    }
    return arr;
  }, [itens, search, filterDays, filterTime, sortBy]);

  const filtrosAtivos = filterDays.length > 0 || !!filterTime;

  if (loading) return <Loading />;

  return (
    <div className={cn('mx-auto', isProf ? 'max-w-6xl' : 'max-w-3xl')}>
      <PageHeader
        title="Lista de espera"
        subtitle="Clientes aguardando vaga"
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>
            Adicionar
          </Button>
        }
      />

      {/* Busca + ordenação */}
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          className="flex-1"
          leftIcon={<Search className="h-4 w-4" />}
          placeholder="Buscar por nome ou telefone…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input-field sm:w-56"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortBy)}
        >
          <option value="entrada">Ordenar: entrada na fila</option>
          <option value="dia">Ordenar: dia da semana</option>
          <option value="cliente">Ordenar: cliente (A–Z)</option>
        </select>
      </div>

      {/* Filtros por dia e horário */}
      <Card className="mb-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">Filtrar</p>
          {filtrosAtivos && (
            <button
              onClick={() => { setFilterDays([]); setFilterTime(''); }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-status-error hover:underline"
            >
              <X className="h-3 w-3" /> Limpar filtros
            </button>
          )}
        </div>
        <div>
          <label className="label">Dias da semana</label>
          <DayChips value={filterDays} onChange={setFilterDays} size="sm" />
        </div>
        <div className="max-w-[200px]">
          <Input
            type="time"
            label="Disponível no horário"
            value={filterTime}
            onChange={(e) => setFilterTime(e.target.value)}
          />
        </div>
      </Card>

      {visiveis.length === 0 ? (
        <EmptyState
          icon={<Clock className="h-10 w-10" />}
          title={itens.length === 0 ? 'Lista de espera vazia.' : 'Nenhum resultado para os filtros.'}
          description={
            itens.length === 0
              ? 'Adicione clientes que aguardam uma vaga; ao abrir horário, use Encaixar.'
              : 'Ajuste a busca ou os filtros de dia/horário.'
          }
        />
      ) : (
        <div className="space-y-3">
          {visiveis.map((i) => (
            <Card key={i.id} className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-primary">{i.clienteNome ?? 'Cliente'}</p>
                <div className="mt-1 space-y-1 text-xs text-ink-muted">
                  {i.clienteTelefone && <p>{i.clienteTelefone}</p>}
                  <p>
                    {i.servicoNome ?? 'Qualquer serviço'}
                    {i.profissionalNome ? ` · com ${i.profissionalNome}` : ''}
                  </p>
                  {(i.diasSemana && i.diasSemana.length > 0) || i.horaInicio ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {[...(i.diasSemana ?? [])].sort((a, b) => a - b).map((d) => (
                        <span
                          key={d}
                          className="rounded-full bg-primary-50 px-2 py-0.5 text-[10px] font-bold text-primary"
                        >
                          {diaLabel(d)}
                        </span>
                      ))}
                      {i.horaInicio && i.horaFim && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent">
                          <Clock className="h-3 w-3" />
                          {i.horaInicio}–{i.horaFim}
                        </span>
                      )}
                    </div>
                  ) : null}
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
        disableBackdropClose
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
          <div>
            <label className="label">Dias da semana de preferência</label>
            <DayChips value={diasSemana} onChange={setDiasSemana} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input type="time" label="Horário de (opcional)" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
            <Input type="time" label="Horário até (opcional)" value={horaFim} onChange={(e) => setHoraFim(e.target.value)} />
          </div>
          <Input label="Outras preferências (opcional)" value={preferencia} onChange={(e) => setPreferencia(e.target.value)} placeholder="Ex.: prefere início da manhã" />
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
