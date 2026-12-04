import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { professionalsRepo } from '@/repositories/professionals';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { SecaoHorario, SemanaHorarios } from '@/features/horarios/HorariosUI';
import { diaComHorarioInvalido, trimSec, type LinhaDia } from '@/features/horarios/horarioUtils';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

export default function AdminProfessionalLunchPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { id = '' } = useParams<{ id: string }>();
  const [prof, setProf] = useState<ProfessionalModel | null>(null);
  const [rows, setRows] = useState<LinhaDia[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id || !clinicaAtivaId) return;
    (async () => {
      setLoading(true);
      try {
        const [p, lunchRows, workRows, clinicDays] = await Promise.all([
          professionalsRepo.getById(id),
          professionalsRepo.getLunchHours(id, clinicaAtivaId),
          professionalsRepo.getWorkingHours(id, clinicaAtivaId),
          professionalsRepo.getClinicAvailabilityDays(clinicaAtivaId),
        ]);
        setProf(p);
        const lunchMap = new Map<number, any>();
        (lunchRows ?? []).forEach((r: any) => lunchMap.set(r.dia_semana, r));
        const workMap = new Map<number, any>();
        (workRows ?? []).forEach((r: any) => workMap.set(r.dia_semana, r));
        setRows(
          Array.from({ length: 7 }, (_, d) => {
            const r = lunchMap.get(d);
            const w = workMap.get(d);
            const clinicaFechada = clinicDays.size > 0 && !clinicDays.has(d);
            const semExpediente = !!w?.fechado;
            return {
              diaSemana: d,
              inicio: trimSec(r?.hora_inicio ?? '12:00'),
              fim: trimSec(r?.hora_fim ?? '13:00'),
              ligado: r?.ativo ?? d !== 0,
              travado: clinicaFechada
                ? t('prof.config.clinicClosed')
                : semExpediente
                  ? t('prof.config.noExpedient')
                  : null,
            };
          }),
        );
      } catch (e: any) {
        toast.error(humanizeError(e, t('pacf.loadError')));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, clinicaAtivaId]);

  const handleSave = async () => {
    if (!id) return;
    const invalido = diaComHorarioInvalido(rows, t);
    if (invalido) {
      toast.error(`${t('prof.config.invalidHourPrefix')} ${invalido}.`);
      return;
    }
    if (!clinicaAtivaId) {
      toast.error(t('procf.selectClinic'));
      return;
    }
    setSaving(true);
    try {
      await professionalsRepo.upsertLunchHours(
        id,
        clinicaAtivaId,
        rows.map((r) => ({ diaSemana: r.diaSemana, horaInicio: r.inicio, horaFim: r.fim, ativo: r.ligado && !r.travado })),
      );
      toast.success(t('profl.saved'));
      navigate(-1);
    } catch (e: any) {
      toast.error(humanizeError(e, t('common.saveError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={() => navigate(-1)} title={t('profl.title')} subtitle={prof?.nomeCompleto ?? ''} />

      {loading ? (
        <Loading />
      ) : (
        <SecaoHorario eyebrow={t('profl.eyebrow')} titulo={t('profl.weekTitle')}>
          <SemanaHorarios
            linhas={rows}
            rotuloLigado={t('profl.withBreak')}
            rotuloDesligado={t('profl.noBreak')}
            onChange={(d, patch) => setRows((rs) => rs.map((r) => (r.diaSemana === d ? { ...r, ...patch } : r)))}
          />
        </SecaoHorario>
      )}

      {!loading && (
        <StickyActionBar>
          <Button variant="cancel" onClick={() => navigate(-1)} disabled={saving}>
            {t('common.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {t('profl.saveBtn')}
          </Button>
        </StickyActionBar>
      )}
    </div>
  );
}
