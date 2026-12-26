import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { horariosClinicaRepo, type HorarioClinica } from '@/repositories/horariosClinica';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useVoltarPara } from '@/hooks/useVoltarPara';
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
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

interface ClinicHour extends LinhaDia {
  id?: string;
}

export default function AdminHorariosPage() {
  const navigate = useNavigate();
  const voltarPara = useVoltarPara('/admin/configuracoes');
  const t = useT();
  const falhou = useFalhaAoCarregar();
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
      falhou(e);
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
      toast.error(`${t('profissional.config.invalidHourPrefix')} ${invalido}.`);
      return;
    }
    setSavingHours(true);
    try {
      await horariosClinicaRepo.salvarHorarios(
        clinicaId,
        hours.map((h) => ({ id: h.id, diaSemana: h.diaSemana, horaInicio: h.inicio, horaFim: h.fim, fechado: !h.ligado })),
      );
      toast.success(t('horariosClinica.saved'));
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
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
      toast.success(t('profissional.config.blockRemoved'));
    } catch (e) {
      toast.error(humanizeError(e, t('profissional.config.removeError')));
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate(voltarPara)} title={t('horariosClinica.title')} subtitle={t('horariosClinica.subtitle')} />

      {loading ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-8">
          <SecaoHorario eyebrow={t('horariosClinica.eyebrowHours')} titulo={t('horariosClinica.hoursSection')}>
            <SemanaHorarios
              linhas={hours}
              rotuloLigado={t('horariosClinica.open')}
              rotuloDesligado={t('profissional.config.closed')}
              onChange={(d, patch) => setHours((hs) => hs.map((h) => (h.diaSemana === d ? { ...h, ...patch } : h)))}
            />
          </SecaoHorario>

          <SecaoHorario
            eyebrow={t('horariosClinica.eyebrowBlocks')}
            titulo={t('horariosClinica.blocksTitle')}
            acao={<BotaoNovoBloqueio onClick={() => setNewBlockOpen(true)} />}
          >
            <ListaBloqueios bloqueios={blocks} onRemover={setDeleteBlockId} vazio={t('horariosClinica.noBlocks')} vazioDesc={t('horariosClinica.noBlocksDesc')} />
          </SecaoHorario>
        </div>
      )}

      {!loading && (
        <StickyActionBar>
          <Button variant="cancel" onClick={() => navigate(voltarPara)} disabled={savingHours}>
            {t('comum.cancelar')}
          </Button>
          <Button loading={savingHours} onClick={saveHours}>
            {t('profissional.config.saveHours')}
          </Button>
        </StickyActionBar>
      )}

      <NovoBloqueioModal
        open={newBlockOpen}
        titulo={t('horariosClinica.newBlockTitle')}
        motivoPlaceholder={t('horariosClinica.reasonPlaceholder')}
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
          toast.success(t('profissional.config.blockCreated'));
          setNewBlockOpen(false);
          await load();
        }}
      />
      <ConfirmDialog
        open={!!deleteBlockId}
        title={t('profissional.config.removeBlockTitle')}
        message={t('profissional.config.cannotUndo')}
        confirmLabel={t('comum.remover')}
        variant="danger"
        onConfirm={removeBlock}
        onCancel={() => setDeleteBlockId(null)}
      />
    </div>
  );
}
