import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useLocation } from 'react-router-dom';
import { CalendarPlus, Clock, Plus, Search, Trash2, UserRound, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { notificationsRepo, professionalsRepo, servicesRepo, waitlistRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel, ProfileModel, ServiceModel, WaitlistModel } from '@/types/models';

const EMPTY_WAITLIST: WaitlistModel[] = [];
const EMPTY_SERVICES: ServiceModel[] = [];
const EMPTY_PROFS: ProfessionalModel[] = [];
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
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
import { useT } from '@/i18n';

/** Dias da semana (0=Dom … 6=Sáb), na ordem natural da semana. */
const DIAS = [0, 1, 2, 3, 4, 5, 6];
const diaKey = (v: number) => `day.short.${v}`;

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
  const t = useT();
  const toggle = (d: number) =>
    onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d]);
  return (
    <div className="flex flex-wrap gap-1.5">
      {DIAS.map((d) => {
        const active = value.includes(d);
        return (
          <button
            key={d}
            type="button"
            onClick={() => toggle(d)}
            className={cn(
              'rounded-full border font-semibold transition',
              size === 'sm' ? 'px-3 py-1 text-[11px]' : 'px-3 py-1.5 text-xs',
              active
                ? 'border-primary bg-primary text-white'
                : 'border-divider bg-white text-ink hover:bg-bg'
            )}
          >
            {t(diaKey(d))}
          </button>
        );
      })}
    </div>
  );
}

export default function AdminListaEsperaPage() {
  const navigate = useNavigate();
  const t = useT();
  const profBack = useProfBack();
  const isProf = useLocation().pathname.startsWith('/profissional');
  const { userId, clinicaAtivaId } = useAuth();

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

  const { data, isLoading: loading, refetch } = useQuery({
    queryKey: ['lista-espera', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const [list, svc, profs] = await Promise.all([
        waitlistRepo.listByClinic(cId, 'aguardando'),
        servicesRepo.listActive(cId).catch(() => [] as ServiceModel[]),
        professionalsRepo.list(cId, false).catch(() => [] as ProfessionalModel[]),
      ]);
      return { itens: list, servicos: svc, profissionais: profs };
    },
  });
  const itens = data?.itens ?? EMPTY_WAITLIST;
  const servicos = data?.servicos ?? EMPTY_SERVICES;
  const profissionais = data?.profissionais ?? EMPTY_PROFS;
  const load = async () => { await refetch(); };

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
    if (!cliente) { toast.error(t('wl.selectClient')); return; }
    if (horaInicio && horaFim && horaFim <= horaInicio) {
      toast.error(t('wl.endAfterStart'));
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
      toast.success(t('wl.added'));
      setAddOpen(false);
      resetForm();
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('wl.addError'));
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
            titulo: t('wl.slotTitle'),
            mensagem: `${t('wl.slotMsgA')}${item.servicoNome ? ` ${t('wl.slotMsgFor')} ${item.servicoNome}` : ''}${t('wl.slotMsgB')}`,
            tipo: 'agendamento',
            metadata: { listaEsperaId: item.id },
          })
          .catch(() => { /* best-effort */ });
      }
      toast.success(t('wl.fitted'));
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
      toast.error(e?.message ?? t('wl.fitError'));
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    if (!toRemove) return;
    setBusy(true);
    try {
      await waitlistRepo.remove(toRemove.id);
      toast.success(t('wl.removed'));
      setToRemove(null);
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('wl.removeError'));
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
    <div className="w-full">
      <PageHeader
        back={profBack}
        title={t('wl.title')}
        subtitle={t('wl.subtitle')}
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>
            {t('common.adicionar')}
          </Button>
        }
      />

      {/* Busca + ordenação */}
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          className="flex-1"
          leftIcon={<Search className="h-4 w-4" />}
          placeholder={t('wl.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input-field sm:w-56"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortBy)}
        >
          <option value="entrada">{t('wl.sortEntrada')}</option>
          <option value="dia">{t('wl.sortDia')}</option>
          <option value="cliente">{t('wl.sortCliente')}</option>
        </select>
      </div>

      {/* Filtros por dia e horário */}
      <Card className="mb-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">{t('wl.filter')}</p>
          {filtrosAtivos && (
            <button
              onClick={() => { setFilterDays([]); setFilterTime(''); }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-status-error hover:underline"
            >
              <X className="h-3 w-3" /> {t('wl.clearFilters')}
            </button>
          )}
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:gap-6">
          <div className="md:flex-1">
            <label className="label">{t('wl.weekDays')}</label>
            <DayChips value={filterDays} onChange={setFilterDays} size="sm" />
          </div>
          <div className="w-full md:w-48 md:shrink-0">
            <Input
              type="time"
              label={t('wl.availableAt')}
              value={filterTime}
              onChange={(e) => setFilterTime(e.target.value)}
            />
          </div>
        </div>
      </Card>

      {visiveis.length === 0 ? (
        <EmptyState
          icon={<Clock className="h-10 w-10" />}
          title={itens.length === 0 ? t('wl.empty') : t('wl.noResults')}
          description={
            itens.length === 0
              ? t('wl.emptyDesc')
              : t('wl.noResultsDesc')
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visiveis.map((i) => (
            <Card key={i.id} className="flex flex-col gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-primary">{i.clienteNome ?? t('common.cliente')}</p>
                <div className="mt-1 space-y-1 text-xs text-ink-muted">
                  {i.clienteTelefone && <p>{i.clienteTelefone}</p>}
                  <p>
                    {i.servicoNome ?? t('wl.anyService')}
                    {i.profissionalNome ? ` · ${t('wl.withProf')} ${i.profissionalNome}` : ''}
                  </p>
                  {(i.diasSemana && i.diasSemana.length > 0) || i.horaInicio ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {[...(i.diasSemana ?? [])].sort((a, b) => a - b).map((d) => (
                        <span
                          key={d}
                          className="rounded-full bg-primary-50 px-2 py-0.5 text-[10px] font-bold text-primary"
                        >
                          {t(diaKey(d))}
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
                  {i.preferencia && <p>{t('wl.preference')}: {i.preferencia}</p>}
                  {i.observacoes && <p>{t('wl.obs')}: {i.observacoes}</p>}
                  <p>{t('wl.inQueueSince')} {dateBR(i.criadoEm)}</p>
                </div>
              </div>
              <div className="mt-auto flex items-center gap-2 border-t border-divider pt-3">
                <Button size="sm" className="flex-1" leftIcon={<CalendarPlus className="h-4 w-4" />} loading={busy} onClick={() => encaixar(i)}>
                  {t('wl.fit')}
                </Button>
                <button
                  onClick={() => setToRemove(i)}
                  className="rounded-md p-2 text-ink-muted hover:bg-status-error-light hover:text-status-error"
                  title={t('common.remover')}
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
        title={t('wl.addTitle')}
        size="md"
        disableBackdropClose
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="text"
              className="text-accent hover:bg-accent/10"
              onClick={() => { setAddOpen(false); resetForm(); }}
            >
              {t('common.cancelar')}
            </Button>
            <Button loading={busy} onClick={handleAdd}>{t('common.adicionar')}</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label">{t('common.cliente')}</label>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="input-field flex items-center gap-2 text-left"
            >
              <UserRound className="h-4 w-4 shrink-0 text-ink-muted" />
              <span className={cliente ? 'text-ink' : 'text-ink-muted'}>
                {cliente?.nomeCompleto ?? t('prod.selectClient')}
              </span>
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label">{t('wl.serviceOptional')}</label>
              <select className="input-field" value={servicoId} onChange={(e) => setServicoId(e.target.value)}>
                <option value="">{t('wl.anyService')}</option>
                {servicos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
            </div>
            <div>
              <label className="label">{t('wl.professionalOptional')}</label>
              <select className="input-field" value={profissionalId} onChange={(e) => setProfissionalId(e.target.value)}>
                <option value="">{t('wl.anyProfessional')}</option>
                {profissionais
                  .filter((p) => p.ativo !== false)
                  .map((p) => <option key={p.id} value={p.id}>{p.nomeCompleto}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">{t('wl.preferredDays')}</label>
            <DayChips value={diasSemana} onChange={setDiasSemana} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input type="time" label={t('wl.timeFrom')} value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
            <Input type="time" label={t('wl.timeTo')} value={horaFim} onChange={(e) => setHoraFim(e.target.value)} />
          </div>
          <Input label={t('wl.otherPrefs')} value={preferencia} onChange={(e) => setPreferencia(e.target.value)} placeholder={t('wl.otherPrefsPlaceholder')} />
          <Textarea label={t('wl.obsOptional')} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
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
        title={t('wl.removeTitle')}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="text" onClick={() => setToRemove(null)}>{t('common.cancelar')}</Button>
            <Button variant="danger" loading={busy} onClick={confirmRemove}>{t('common.remover')}</Button>
          </div>
        }
      >
        <p className="text-sm text-ink">{t('wl.removeConfirmA')} {toRemove?.clienteNome} {t('wl.removeConfirmB')}</p>
      </Modal>
    </div>
  );
}
