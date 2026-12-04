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
import { DIA_KEYS, dataBR, diaComHorarioInvalido, hojeIso, trimSec, type LinhaDia } from '@/features/horarios/horarioUtils';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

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
      const [days, workRows, lunchRows, blockRows] = await Promise.all([
        professionalsRepo.getClinicAvailabilityDays(cId),
        professionalsRepo.getWorkingHours(uId, cId),
        professionalsRepo.getLunchHours(uId, cId),
        professionalsRepo.listAgendaBlocks(cId, uId, hojeIso()),
      ]);
      const workMap = new Map<number, any>();
      workRows.forEach((r: any) => workMap.set(r.dia_semana, r));
      const lunchMap = new Map<number, any>();
      lunchRows.forEach((r: any) => lunchMap.set(r.dia_semana, r));
      const work: LinhaDia[] = Array.from({ length: 7 }, (_, d) => {
        const r = workMap.get(d);
        return {
          diaSemana: d,
          inicio: trimSec(r?.hora_inicio ?? '08:00'),
          fim: trimSec(r?.hora_fim ?? '18:00'),
          ligado: !(r?.fechado ?? false),
        };
      });
      const lunchArr: LinhaDia[] = Array.from({ length: 7 }, (_, d) => {
        const r = lunchMap.get(d);
        return {
          diaSemana: d,
          inicio: trimSec(r?.hora_inicio ?? '12:00'),
          fim: trimSec(r?.hora_fim ?? '13:00'),
          ligado: r?.ativo ?? d !== 0,
        };
      });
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
    travado: clinicaFechada(w.diaSemana) ? tr('prof.config.clinicClosed') : null,
  }));
  const linhasAlmoco: LinhaDia[] = lunch.map((l) => {
    const w = working.find((x) => x.diaSemana === l.diaSemana);
    return {
      ...l,
      travado: clinicaFechada(l.diaSemana)
        ? tr('prof.config.clinicClosed')
        : w && !w.ligado
          ? tr('prof.config.noExpedient')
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
      toast.error(`${tr('prof.config.invalidHourPrefix')} ${invalido}.`);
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
          titulo: tr('prof.config.notifHoursTitle'),
          mensagem: ativos ? `${tr('prof.config.notifHoursMsgA')} (${ativos}).` : tr('prof.config.notifHoursAllClosed'),
          tipo: 'logger',
        });
      } catch {/* não bloqueia */}
      toast.success(tr('prof.config.hoursSaved'));
    } catch (e: any) {
      toast.error(humanizeError(e, tr('common.saveError')));
    } finally {
      setSaving(false);
    }
  };

  const saveLunch = async () => {
    if (!userId || !clinicaAtivaId) return;
    const invalido = diaComHorarioInvalido(linhasAlmoco, tr);
    if (invalido) {
      toast.error(`${tr('prof.config.invalidLunchPrefix')} ${invalido}.`);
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
          titulo: tr('prof.config.notifLunchTitle'),
          mensagem: ativos ? `${tr('prof.config.notifLunchMsgA')} (${ativos}).` : tr('prof.config.notifLunchAllRemoved'),
          tipo: 'logger',
        });
      } catch {/* não bloqueia */}
      toast.success(tr('prof.config.lunchSaved'));
    } catch (e: any) {
      toast.error(humanizeError(e, tr('common.saveError')));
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
      toast.success(tr('prof.config.blockRemoved'));
    } catch (e: any) {
      toast.error(humanizeError(e, tr('prof.config.removeError')));
    }
  };

  const reloadBlocks = async () => {
    if (!userId || !clinicaAtivaId) return;
    // Antes passava o id do profissional no lugar da clínica e a lista voltava vazia.
    const list = await professionalsRepo.listAgendaBlocks(clinicaAtivaId, userId, hojeIso());
    setBlocks(list as BloqueioRow[]);
  };

  const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 0, label: tr('prof.perfil.workHours'), icon: <Clock className="h-4 w-4" /> },
    { id: 1, label: tr('prof.perfil.lunch'), icon: <Utensils className="h-4 w-4" /> },
    { id: 2, label: tr('prof.perfil.block'), icon: <Lock className="h-4 w-4" /> },
  ];

  const mudar = (setter: typeof setWorking) => (d: number, patch: Partial<LinhaDia>) =>
    setter((rs) => rs.map((r) => (r.diaSemana === d ? { ...r, ...patch } : r)));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={() => navigate('/profissional/perfil')} title={tr('prof.config.title')} subtitle={tr('prof.config.subtitle')} />

      <Tabs className="mb-8" value={tab} onChange={setTab} items={TABS} />

      {loading ? (
        <Loading />
      ) : tab === 0 ? (
        <SecaoHorario eyebrow={tr('profh.eyebrow')} titulo={tr('prof.config.workTitle')}>
          <SemanaHorarios
            linhas={linhasTrabalho}
            rotuloLigado={tr('prof.config.work')}
            rotuloDesligado={tr('prof.config.notWork')}
            onChange={mudar(setWorking)}
          />
        </SecaoHorario>
      ) : tab === 1 ? (
        <SecaoHorario eyebrow={tr('profl.eyebrow')} titulo={tr('prof.config.lunchTitle')}>
          <SemanaHorarios
            linhas={linhasAlmoco}
            rotuloLigado={tr('prof.config.withBreak')}
            rotuloDesligado={tr('prof.config.noBreak')}
            onChange={mudar(setLunch)}
          />
        </SecaoHorario>
      ) : (
        <SecaoHorario
          eyebrow={tr('prof.config.eyebrowBlocks')}
          titulo={tr('prof.config.blocksTitle')}
          acao={<BotaoNovoBloqueio onClick={() => setNewBlockOpen(true)} />}
        >
          <ListaBloqueios
            bloqueios={blocks}
            onRemover={setDeleteBlockId}
            vazio={tr('prof.config.noBlocks')}
            vazioDesc={tr('prof.config.noBlocksDesc')}
          />
        </SecaoHorario>
      )}

      {!loading && tab !== 2 && (
        <StickyActionBar>
          <Button variant="cancel" onClick={() => navigate('/profissional/perfil')} disabled={saving}>
            {tr('common.cancelar')}
          </Button>
          <Button loading={saving} onClick={tab === 0 ? saveWorking : saveLunch}>
            {tab === 0 ? tr('prof.config.saveHours') : tr('prof.config.saveLunch')}
          </Button>
        </StickyActionBar>
      )}

      <NovoBloqueioModal
        open={newBlockOpen}
        titulo={tr('prof.config.newBlock')}
        motivoPlaceholder={tr('prof.config.reasonPlaceholder')}
        onClose={() => setNewBlockOpen(false)}
        onSalvar={async (b) => {
          if (!userId) return;
          if (!clinicaAtivaId) {
            toast.error(tr('prof.config.selectClinic'));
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
              titulo: tr('prof.config.notifBlockTitle'),
              mensagem: b.motivo
                ? `${tr('prof.config.notifBlockMsg')} ${dataBR(b.data)}: ${b.motivo}.`
                : `${tr('prof.config.notifBlockMsg')} ${dataBR(b.data)}.`,
              tipo: 'logger',
            });
          } catch {/* não bloqueia */}
          toast.success(tr('prof.config.blockCreated'));
          setNewBlockOpen(false);
          await reloadBlocks();
        }}
      />
      <ConfirmDialog
        open={!!deleteBlockId}
        title={tr('prof.config.removeBlockTitle')}
        message={tr('prof.config.cannotUndo')}
        confirmLabel={tr('common.remover')}
        variant="danger"
        onConfirm={removeBlock}
        onCancel={() => setDeleteBlockId(null)}
      />
    </div>
  );
}
