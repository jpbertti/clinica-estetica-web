import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useLocation } from 'react-router-dom';
import { Clock, Trash2, UserRound } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import toast from 'react-hot-toast';
import { notificationsRepo, professionalsRepo, servicesRepo, waitlistRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel, ProfileModel, ServiceModel, WaitlistModel } from '@/types/models';

const EMPTY_WAITLIST: WaitlistModel[] = [];
const EMPTY_SERVICES: ServiceModel[] = [];
const EMPTY_PROFS: ProfessionalModel[] = [];
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { Avatar } from '@/components/common/Avatar';
import { ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { ClientPickerModal } from '@/components/dialogs/ClientPickerModal';
import { dataBR, mascaraTelefone } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { CampoBusca } from '@/components/ui/CampoBusca';

const CalendarioAgendar = iconeSistema('calendario-agendar');
const Adicionar = iconeSistema('adicionar');
const VazioListaEspera = iconeSistema('vazio-lista-espera');

/** Dias da semana (0=Dom … 6=Sáb), na ordem natural da semana. */
const DIAS = [0, 1, 2, 3, 4, 5, 6];
const diaKey = (v: number) => `dia.short.${v}`;

type SortBy = 'entrada' | 'dia' | 'cliente';

/**
 * Dias da semana (multi-seleção), na largura toda: sete botões iguais. Com
 * `nomesLongos`, o computador mostra "Segunda", "Terça"…; o celular, "Seg", "Ter"….
 */
function DayChips({
  value,
  onChange,
  nomesLongos = false,
}: {
  value: number[];
  onChange: (v: number[]) => void;
  nomesLongos?: boolean;
}) {
  const t = useT();
  const toggle = (d: number) =>
    onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d]);
  return (
    <div className="grid w-full grid-cols-7 gap-2">
      {DIAS.map((d) => {
        const active = value.includes(d);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={active}
            aria-label={t(`dia.full.${d}`)}
            onClick={() => toggle(d)}
            className={cn(
              'press h-10 min-w-0 truncate rounded-full border px-1 text-sm font-semibold transition-colors',
              active ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink hover:bg-bg',
            )}
          >
            {nomesLongos ? (
              <>
                <span className="md:hidden">{t(diaKey(d))}</span>
                <span className="hidden md:inline">{t(`dia.medio.${d}`)}</span>
              </>
            ) : (
              t(diaKey(d))
            )}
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
    if (!cliente) { toast.error(t('listaEspera.selectClient')); return; }
    if (horaInicio && horaFim && horaFim <= horaInicio) {
      toast.error(t('listaEspera.endAfterStart'));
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
      toast.success(t('listaEspera.added'));
      setAddOpen(false);
      resetForm();
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('listaEspera.addError')));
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
            titulo: t('listaEspera.slotTitle'),
            mensagem: `${t('listaEspera.slotMsgA')}${item.servicoNome ? ` ${t('listaEspera.slotMsgFor')} ${item.servicoNome}` : ''}${t('listaEspera.slotMsgB')}`,
            tipo: 'agendamento',
            metadata: { listaEsperaId: item.id },
          })
          .catch(() => { /* best-effort */ });
      }
      toast.success(t('listaEspera.fitted'));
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
    } catch (e) {
      toast.error(humanizeError(e, t('listaEspera.fitError')));
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    if (!toRemove) return;
    setBusy(true);
    try {
      await waitlistRepo.remove(toRemove.id);
      toast.success(t('listaEspera.removed'));
      setToRemove(null);
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('listaEspera.removeError')));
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

  const adicionar = () => setAddOpen(true);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack}
        title={t('listaEspera.title')}
        actions={
          <>
            <Button leftIcon={<Adicionar />} onClick={adicionar} className="sm:hidden" aria-label={t('comum.adicionar')}>
              <span className="sr-only">{t('comum.adicionar')}</span>
            </Button>
            <Button leftIcon={<Adicionar />} onClick={adicionar} className="hidden sm:inline-flex">
              {t('comum.adicionar')}
            </Button>
          </>
        }
      />

      {/* Busca e ordem; dias da semana na largura toda; horário */}
      <div className="mb-8 flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <CampoBusca
            className="sm:flex-1"
            placeholder={t('listaEspera.searchPlaceholder')}
            value={search}
            onChange={setSearch}
            aria-label={t('listaEspera.searchPlaceholder')}
          />
          <div className="concentric bg-bg-card shadow-card [--p:0.375rem] [--r:1rem] sm:w-64 md:[--p:0.5rem]">
            <select
              className="input-field h-11 cursor-pointer border-0 bg-transparent px-2 shadow-none focus:ring-0"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              aria-label={t('listaEspera.sortLabel')}
            >
              <option value="entrada">{t('listaEspera.sortEntrada')}</option>
              <option value="dia">{t('listaEspera.sortDia')}</option>
              <option value="cliente">{t('listaEspera.sortCliente')}</option>
            </select>
          </div>
        </div>
        {/* No computador, dias e horário na mesma linha, com o campo da altura dos dias. */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-3">
          <div className="min-w-0 lg:flex-1">
            <p className="label">{t('listaEspera.weekDays')}</p>
            <DayChips value={filterDays} onChange={setFilterDays} nomesLongos />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-6 lg:shrink-0 lg:gap-3">
            <div className="w-full sm:w-48 md:shrink-0 lg:w-40">
              <Input
                type="time"
                label={t('listaEspera.availableAt')}
                value={filterTime}
                onChange={(e) => setFilterTime(e.target.value)}
                className="lg:h-10"
              />
            </div>
            {filtrosAtivos && (
              <button
                type="button"
                onClick={() => { setFilterDays([]); setFilterTime(''); }}
                className="link-action self-start text-sm sm:mb-3 sm:self-end lg:mb-2 lg:whitespace-nowrap"
              >
                {t('listaEspera.clearFilters')}
              </button>
            )}
          </div>
        </div>
      </div>

      {visiveis.length === 0 ? (
        <EmptyState
          icon={<VazioListaEspera />}
          title={itens.length === 0 ? t('listaEspera.empty') : t('listaEspera.noResults')}
          description={itens.length === 0 ? t('listaEspera.emptyDesc') : t('listaEspera.noResultsDesc')}
          action={
            itens.length === 0 ? (
              <Button leftIcon={<Adicionar />} onClick={adicionar}>
                {t('comum.adicionar')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <section>
          <p className="eyebrow">{t('listaEspera.subtitle')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">
            {visiveis.length === 1 ? t('listaEspera.countOne') : t('listaEspera.countMany', { n: visiveis.length })}
          </h2>
          <ItemGrid>
            {visiveis.map((i) => {
              const dias = [...(i.diasSemana ?? [])].sort((a, b) => a - b);
              return (
                <ItemCard
                  key={i.id}
                  midia={<Avatar name={i.clienteNome ?? t('comum.cliente')} size={56} />}
                  titulo={i.clienteNome ?? t('comum.cliente')}
                  menu={
                    <button
                      type="button"
                      onClick={() => setToRemove(i)}
                      className="icon-btn hover:!bg-status-error-light hover:text-status-error"
                      aria-label={t('comum.remover')}
                      title={t('comum.remover')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  }
                  rodape={
                    <>
                      <ItemDado rotulo={t('listaEspera.inQueueSince')} valor={dataBR(i.criadoEm)} />
                      <Button size="sm" leftIcon={<CalendarioAgendar />} loading={busy} onClick={() => encaixar(i)}>
                        {t('listaEspera.fit')}
                      </Button>
                    </>
                  }
                >
                  {i.clienteTelefone && <p className="num truncate">{mascaraTelefone(i.clienteTelefone)}</p>}
                  <p className="line-clamp-2 text-ink">
                    {i.servicoNome ?? t('listaEspera.anyService')}
                    {i.profissionalNome ? ` ${t('listaEspera.withProf')} ${i.profissionalNome}` : ''}
                  </p>
                  <div className="flex flex-wrap items-center gap-1 pt-1">
                    {dias.length > 0 ? (
                      dias.map((d) => (
                        <span key={d} className="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-bold text-primary">
                          {t(diaKey(d))}
                        </span>
                      ))
                    ) : (
                      <span className="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-bold text-primary">{t('listaEspera.anyDay')}</span>
                    )}
                    <span className="num inline-flex items-center gap-1 rounded-full bg-divider/40 px-2 py-0.5 text-xs font-bold text-ink">
                      <Clock className="h-3 w-3" />
                      {i.horaInicio && i.horaFim ? t('listaEspera.timeRange', { de: i.horaInicio.slice(0, 5), ate: i.horaFim.slice(0, 5) }) : t('listaEspera.anyTime')}
                    </span>
                  </div>
                  {i.preferencia && <p className="line-clamp-2">{t('listaEspera.preference')}: {i.preferencia}</p>}
                  {i.observacoes && <p className="line-clamp-2">{t('listaEspera.obs')}: {i.observacoes}</p>}
                </ItemCard>
              );
            })}
          </ItemGrid>
        </section>
      )}

      {/* Adicionar à lista */}
      <Modal
        open={addOpen}
        onClose={() => { setAddOpen(false); resetForm(); }}
        title={t('listaEspera.addTitle')}
        size="md"
        disableBackdropClose
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="cancel"
              onClick={() => { setAddOpen(false); resetForm(); }}
            >
              {t('comum.cancelar')}
            </Button>
            <Button loading={busy} onClick={handleAdd}>{t('comum.adicionar')}</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="label">{t('comum.cliente')}</label>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="input-field flex items-center gap-2 text-left"
            >
              <UserRound className="h-4 w-4 shrink-0 text-ink-muted" />
              <span className={cliente ? 'text-ink' : 'text-ink-muted'}>
                {cliente?.nomeCompleto ?? t('produtos.selectClient')}
              </span>
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label">{t('listaEspera.serviceOptional')}</label>
              <select className="input-field" value={servicoId} onChange={(e) => setServicoId(e.target.value)}>
                <option value="">{t('listaEspera.anyService')}</option>
                {servicos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
            </div>
            <div>
              <label className="label">{t('listaEspera.professionalOptional')}</label>
              <select className="input-field" value={profissionalId} onChange={(e) => setProfissionalId(e.target.value)}>
                <option value="">{t('listaEspera.anyProfessional')}</option>
                {profissionais
                  .filter((p) => p.ativo !== false)
                  .map((p) => <option key={p.id} value={p.id}>{p.nomeCompleto}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">{t('listaEspera.preferredDays')}</label>
            <DayChips value={diasSemana} onChange={setDiasSemana} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input type="time" label={t('listaEspera.timeFrom')} value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
            <Input type="time" label={t('listaEspera.timeTo')} value={horaFim} onChange={(e) => setHoraFim(e.target.value)} />
          </div>
          <Input label={t('listaEspera.otherPrefs')} value={preferencia} onChange={(e) => setPreferencia(e.target.value)} placeholder={t('listaEspera.otherPrefsPlaceholder')} />
          <Textarea label={t('listaEspera.obsOptional')} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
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
        title={t('listaEspera.removeTitle')}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="cancel" onClick={() => setToRemove(null)}>{t('comum.cancelar')}</Button>
            <Button variant="danger" loading={busy} onClick={confirmRemove}>{t('comum.remover')}</Button>
          </div>
        }
      >
        <p className="text-sm text-ink">{t('listaEspera.removeConfirmA')} {toRemove?.clienteNome} {t('listaEspera.removeConfirmB')}</p>
      </Modal>
    </div>
  );
}
