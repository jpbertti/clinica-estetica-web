import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Clock, Lock, Utensils } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { professionalsRepo } from '@/repositories/professionals';
import { notificationsRepo } from '@/repositories/notifications';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { Tabs } from '@/components/ui/Tabs';
import {
  BotaoNovoBloqueio,
  ListaBloqueios,
  NovoBloqueioModal,
  SecaoHorario,
  SemanaHorarios,
  type BloqueioRow,
} from '@/features/horarios/HorariosUI';
import { DIA_KEYS, diaComHorarioInvalido, diasAbertos, hojeIso, semanaAlmoco, semanaExpediente, type LinhaDia } from '@/features/horarios/horarioUtils';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { captureError } from '@/lib/monitoring';
import { dataBR } from '@/utils/format';

type Tab = 0 | 1 | 2;

export default function ProfissionalConfigAgendaPage() {
  const navigate = useNavigate();
  const tr = useT();
  const [searchParams] = useSearchParams();
  const initialTab = (Number(searchParams.get('tab') ?? '0') || 0) as Tab;
  const { userId, clinicaAtivaId } = useAuth();

  const [tab, setTab] = useState<Tab>(initialTab);
  const [clinicDays, setClinicDays] = useState<Set<number>>(new Set());
  const [working, setWorking] = useState<LinhaDia[]>([]);
  const [lunch, setLunch] = useState<LinhaDia[]>([]);
  const [saving, setSaving] = useState(false);
  const [blocks, setBlocks] = useState<BloqueioRow[]>([]);
  const [newBlockOpen, setNewBlockOpen] = useState(false);
  const [deleteBlockId, setDeleteBlockId] = useState<string | null>(null);

  const { data: cfgData, isLoading: loading } = useQuery({
    queryKey: ['prof', 'config-agenda', userId, clinicaAtivaId],
    enabled: !!userId && !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const uId = userId as string;
      const [clinica, workRows, lunchRows, blockRows] = await Promise.all([
        professionalsRepo.getClinicHours(cId),
        professionalsRepo.getWorkingHours(uId, cId),
        professionalsRepo.getLunchHours(uId, cId),
        professionalsRepo.listAgendaBlocks(cId, uId, hojeIso()),
      ]);
      // Mesma semana que a agenda usa: expediente sem registro segue a clínica; almoço sem registro não tem pausa.
      const days = diasAbertos(clinica);
      const work = semanaExpediente(workRows, clinica);
      const lunchArr = semanaAlmoco(lunchRows);
      return { days, work, lunchArr, blocks: blockRows as BloqueioRow[] };
    },
  });

  // Semeia o estado editável quando os dados chegam (ou mudam de clínica).
  useEffect(() => {
    if (!cfgData) return;
    setClinicDays(cfgData.days);
    setWorking(cfgData.work);
    setLunch(cfgData.lunchArr);
    setBlocks(cfgData.blocks);
  }, [cfgData]);

  const clinicaFechada = (d: number) => clinicDays.size > 0 && !clinicDays.has(d);

  // Dias em que a clínica fecha ficam travados; no almoço, também os dias sem expediente.
  const linhasTrabalho: LinhaDia[] = working.map((w) => ({
    ...w,
    travado: clinicaFechada(w.diaSemana) ? tr('profissional.config.clinicClosed') : null,
  }));
  const linhasAlmoco: LinhaDia[] = lunch.map((l) => {
    const w = working.find((x) => x.diaSemana === l.diaSemana);
    return {
      ...l,
      travado: clinicaFechada(l.diaSemana)
        ? tr('profissional.config.clinicClosed')
        : w && !w.ligado
          ? tr('profissional.config.noExpedient')
          : null,
    };
  });

  const resumoDias = (linhas: LinhaDia[]) =>
    linhas
      .filter((l) => l.ligado && !l.travado)
      .map((l) => tr(DIA_KEYS[l.diaSemana]).slice(0, 3))
      .join(', ');

  const saveWorking = async () => {
    if (!userId || !clinicaAtivaId) return;
    const invalido = diaComHorarioInvalido(linhasTrabalho, tr);
    if (invalido) {
      toast.error(`${tr('profissional.config.invalidHourPrefix')} ${invalido}.`);
      return;
    }
    setSaving(true);
    try {
      // Dia em que a clínica fecha é gravado como fechado (antes travava o salvamento).
      await professionalsRepo.upsertWorkingHours(
        userId,
        clinicaAtivaId,
        linhasTrabalho.map((l) => ({ diaSemana: l.diaSemana, horaInicio: l.inicio, horaFim: l.fim, fechado: !l.ligado || !!l.travado })),
      );
      const ativos = resumoDias(linhasTrabalho);
      try {
        await notificationsRepo.create({
          userId,
          titulo: tr('profissional.config.notifHoursTitle'),
          mensagem: ativos ? `${tr('profissional.config.notifHoursMsgA')} (${ativos}).` : tr('profissional.config.notifHoursAllClosed'),
          tipo: 'logger',
        });
      } catch (e) { /* não bloqueia: segue, mas fica registrado */ captureError(e, { onde: 'aviso.horarios' }); }
      toast.success(tr('profissional.config.hoursSaved'));
    } catch (e) {
      toast.error(humanizeError(e, tr('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  const saveLunch = async () => {
    if (!userId || !clinicaAtivaId) return;
    const invalido = diaComHorarioInvalido(linhasAlmoco, tr);
    if (invalido) {
      toast.error(`${tr('profissional.config.invalidLunchPrefix')} ${invalido}.`);
      return;
    }
    setSaving(true);
    try {
      await professionalsRepo.upsertLunchHours(
        userId,
        clinicaAtivaId,
        linhasAlmoco.map((l) => ({ diaSemana: l.diaSemana, horaInicio: l.inicio, horaFim: l.fim, ativo: l.ligado && !l.travado })),
      );
      const ativos = resumoDias(linhasAlmoco);
      try {
        await notificationsRepo.create({
          userId,
          titulo: tr('profissional.config.notifLunchTitle'),
          mensagem: ativos ? `${tr('profissional.config.notifLunchMsgA')} (${ativos}).` : tr('profissional.config.notifLunchAllRemoved'),
          tipo: 'logger',
        });
      } catch (e) { /* não bloqueia: segue, mas fica registrado */ captureError(e, { onde: 'aviso.almoco' }); }
      toast.success(tr('profissional.config.lunchSaved'));
    } catch (e) {
      toast.error(humanizeError(e, tr('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  const removeBlock = async () => {
    if (!deleteBlockId) return;
    try {
      await professionalsRepo.removeAgendaBlock(deleteBlockId);
      setBlocks((b) => b.filter((x) => x.id !== deleteBlockId));
      setDeleteBlockId(null);
      toast.success(tr('profissional.config.blockRemoved'));
    } catch (e) {
      toast.error(humanizeError(e, tr('profissional.config.removeError')));
    }
  };

  const reloadBlocks = async () => {
    if (!userId || !clinicaAtivaId) return;
    // Antes passava o id do profissional no lugar da clínica e a lista voltava vazia.
    const list = await professionalsRepo.listAgendaBlocks(clinicaAtivaId, userId, hojeIso());
    setBlocks(list as BloqueioRow[]);
  };

  const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 0, label: tr('profissional.perfil.workHours'), icon: <Clock className="h-4 w-4" /> },
    { id: 1, label: tr('profissional.perfil.lunch'), icon: <Utensils className="h-4 w-4" /> },
    { id: 2, label: tr('profissional.perfil.block'), icon: <Lock className="h-4 w-4" /> },
  ];

  const mudar = (setter: typeof setWorking) => (d: number, patch: Partial<LinhaDia>) =>
    setter((rs) => rs.map((r) => (r.diaSemana === d ? { ...r, ...patch } : r)));

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate('/profissional/perfil')} title={tr('profissional.config.title')} subtitle={tr('profissional.config.subtitle')} />

      <Tabs className="mb-8" value={tab} onChange={setTab} items={TABS} />

      {loading ? (
        <Loading />
      ) : tab === 0 ? (
        <SecaoHorario eyebrow={tr('expediente.eyebrow')} titulo={tr('profissional.config.workTitle')}>
          <SemanaHorarios
            linhas={linhasTrabalho}
            rotuloLigado={tr('profissional.config.work')}
            rotuloDesligado={tr('profissional.config.notWork')}
            onChange={mudar(setWorking)}
          />
        </SecaoHorario>
      ) : tab === 1 ? (
        <SecaoHorario eyebrow={tr('almoco.eyebrow')} titulo={tr('profissional.config.lunchTitle')}>
          <SemanaHorarios
            linhas={linhasAlmoco}
            rotuloLigado={tr('profissional.config.withBreak')}
            rotuloDesligado={tr('profissional.config.noBreak')}
            onChange={mudar(setLunch)}
          />
        </SecaoHorario>
      ) : (
        <SecaoHorario
          eyebrow={tr('profissional.config.eyebrowBlocks')}
          titulo={tr('profissional.config.blocksTitle')}
          acao={<BotaoNovoBloqueio onClick={() => setNewBlockOpen(true)} />}
        >
          <ListaBloqueios
            bloqueios={blocks}
            onRemover={setDeleteBlockId}
            vazio={tr('profissional.config.noBlocks')}
            vazioDesc={tr('profissional.config.noBlocksDesc')}
          />
        </SecaoHorario>
      )}

      {!loading && tab !== 2 && (
        <StickyActionBar>
          <Button variant="cancel" onClick={() => navigate('/profissional/perfil')} disabled={saving}>
            {tr('comum.cancelar')}
          </Button>
          <Button loading={saving} onClick={tab === 0 ? saveWorking : saveLunch}>
            {tab === 0 ? tr('profissional.config.saveHours') : tr('profissional.config.saveLunch')}
          </Button>
        </StickyActionBar>
      )}

      <NovoBloqueioModal
        open={newBlockOpen}
        titulo={tr('profissional.config.newBlock')}
        motivoPlaceholder={tr('profissional.config.reasonPlaceholder')}
        onClose={() => setNewBlockOpen(false)}
        onSalvar={async (b) => {
          if (!userId) return;
          if (!clinicaAtivaId) {
            toast.error(tr('profissional.config.selectClinic'));
            return;
          }
          await professionalsRepo.addAgendaBlock({
            clinicaId: clinicaAtivaId,
            profissionalId: userId,
            data: b.data,
            diaTodo: b.diaTodo,
            horaInicio: b.diaTodo ? undefined : b.horaInicio,
            horaFim: b.diaTodo ? undefined : b.horaFim,
            motivo: b.motivo || undefined,
          });
          try {
            await notificationsRepo.create({
              userId,
              titulo: tr('profissional.config.notifBlockTitle'),
              mensagem: b.motivo
                ? `${tr('profissional.config.notifBlockMsg')} ${dataBR(b.data)}: ${b.motivo}.`
                : `${tr('profissional.config.notifBlockMsg')} ${dataBR(b.data)}.`,
              tipo: 'logger',
            });
          } catch (e) { /* não bloqueia: segue, mas fica registrado */ captureError(e, { onde: 'aviso.bloqueio' }); }
          toast.success(tr('profissional.config.blockCreated'));
          setNewBlockOpen(false);
          await reloadBlocks();
        }}
      />
      <ConfirmDialog
        open={!!deleteBlockId}
        title={tr('profissional.config.removeBlockTitle')}
        message={tr('profissional.config.cannotUndo')}
        confirmLabel={tr('comum.remover')}
        variant="danger"
        onConfirm={removeBlock}
        onCancel={() => setDeleteBlockId(null)}
      />
    </div>
  );
}
