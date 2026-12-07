import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { horariosClinicaRepo, type HorarioClinica } from '@/repositories/horariosClinica';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import {
  BotaoNovoBloqueio,
  ListaBloqueios,
  NovoBloqueioModal,
  SecaoHorario,
  SemanaHorarios,
  type BloqueioRow,
} from '@/features/horarios/HorariosUI';
import { diaComHorarioInvalido, hojeIso, trimSec, type LinhaDia } from '@/features/horarios/horarioUtils';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';

interface ClinicHour extends LinhaDia {
  id?: string;
}

export default function AdminHorariosPage() {
  const navigate = useNavigate();
  const t = useT();
  const { userId } = useAuth();
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const [loading, setLoading] = useState(true);
  const [hours, setHours] = useState<ClinicHour[]>([]);
  const [blocks, setBlocks] = useState<BloqueioRow[]>([]);
  const [savingHours, setSavingHours] = useState(false);
  const [newBlockOpen, setNewBlockOpen] = useState(false);
  const [deleteBlockId, setDeleteBlockId] = useState<string | null>(null);

  const load = useEvento(async () => {
    if (!clinicaId) return;
    setLoading(true);
    try {
      const [horarios, bloqueios] = await Promise.all([
        horariosClinicaRepo.listarHorarios(clinicaId),
        horariosClinicaRepo.listarBloqueiosFuturos(clinicaId, hojeIso()),
      ]);

      const map = new Map<number, HorarioClinica>();
      (horarios ?? []).forEach((r) => map.set(r.dia_semana, r));
      setHours(
        Array.from({ length: 7 }, (_, d) => {
          const r = map.get(d);
          return {
            id: r?.id,
            diaSemana: d,
            inicio: trimSec(r?.hora_inicio ?? '08:00'),
            fim: trimSec(r?.hora_fim ?? '18:00'),
            ligado: !(r?.fechado ?? d === 0),
          };
        }),
      );
      setBlocks(bloqueios as BloqueioRow[]);
    } catch (e) {
      toast.error(humanizeError(e, t('chr.loadError')));
    } finally {
      setLoading(false);
    }
  });

  useEffect(() => {
    load();
  }, [clinicaId, load]);

  const saveHours = async () => {
    if (!clinicaId) return;
    const invalido = diaComHorarioInvalido(hours, t);
    if (invalido) {
      toast.error(`${t('prof.config.invalidHourPrefix')} ${invalido}.`);
      return;
    }
    setSavingHours(true);
    try {
      await horariosClinicaRepo.salvarHorarios(
        clinicaId,
        hours.map((h) => ({ id: h.id, diaSemana: h.diaSemana, horaInicio: h.inicio, horaFim: h.fim, fechado: !h.ligado })),
      );
      toast.success(t('chr.saved'));
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('common.saveError')));
    } finally {
      setSavingHours(false);
    }
  };

  const removeBlock = async () => {
    if (!deleteBlockId) return;
    try {
      await horariosClinicaRepo.removerBloqueio(deleteBlockId);
      setBlocks((b) => b.filter((x) => x.id !== deleteBlockId));
      setDeleteBlockId(null);
      toast.success(t('prof.config.blockRemoved'));
    } catch (e) {
      toast.error(humanizeError(e, t('prof.config.removeError')));
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={() => navigate('/admin/configuracoes')} title={t('chr.title')} subtitle={t('chr.subtitle')} />

      {loading ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-8">
          <SecaoHorario eyebrow={t('chr.eyebrowHours')} titulo={t('chr.hoursSection')}>
            <SemanaHorarios
              linhas={hours}
              rotuloLigado={t('chr.open')}
              rotuloDesligado={t('prof.config.closed')}
              onChange={(d, patch) => setHours((hs) => hs.map((h) => (h.diaSemana === d ? { ...h, ...patch } : h)))}
            />
          </SecaoHorario>

          <SecaoHorario
            eyebrow={t('chr.eyebrowBlocks')}
            titulo={t('chr.blocksTitle')}
            acao={<BotaoNovoBloqueio onClick={() => setNewBlockOpen(true)} />}
          >
            <ListaBloqueios bloqueios={blocks} onRemover={setDeleteBlockId} vazio={t('chr.noBlocks')} vazioDesc={t('chr.noBlocksDesc')} />
          </SecaoHorario>
        </div>
      )}

      {!loading && (
        <StickyActionBar>
          <Button variant="cancel" onClick={() => navigate('/admin/configuracoes')} disabled={savingHours}>
            {t('common.cancelar')}
          </Button>
          <Button loading={savingHours} onClick={saveHours}>
            {t('prof.config.saveHours')}
          </Button>
        </StickyActionBar>
      )}

      <NovoBloqueioModal
        open={newBlockOpen}
        titulo={t('chr.newBlockTitle')}
        motivoPlaceholder={t('chr.reasonPlaceholder')}
        onClose={() => setNewBlockOpen(false)}
        onSalvar={async (b) => {
          if (!clinicaId) return;
          await horariosClinicaRepo.criarBloqueio(clinicaId, {
            data: b.data,
            diaTodo: b.diaTodo,
            horaInicio: b.diaTodo ? null : b.horaInicio,
            horaFim: b.diaTodo ? null : b.horaFim,
            motivo: b.motivo || 'Bloqueio administrativo (Clínica)',
            usuarioId: userId,
          });
          toast.success(t('prof.config.blockCreated'));
          setNewBlockOpen(false);
          await load();
        }}
      />
      <ConfirmDialog
        open={!!deleteBlockId}
        title={t('prof.config.removeBlockTitle')}
        message={t('prof.config.cannotUndo')}
        confirmLabel={t('common.remover')}
        variant="danger"
        onConfirm={removeBlock}
        onCancel={() => setDeleteBlockId(null)}
      />
    </div>
  );
}
