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

export default function AdminProfessionalWorkingHoursPage() {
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
        const [p, workRows, clinicDays] = await Promise.all([
          professionalsRepo.getById(id),
          professionalsRepo.getWorkingHours(id, clinicaAtivaId),
          professionalsRepo.getClinicAvailabilityDays(clinicaAtivaId),
        ]);
        setProf(p);
        const map = new Map<number, any>();
        (workRows ?? []).forEach((r: any) => map.set(r.dia_semana, r));
        setRows(
          Array.from({ length: 7 }, (_, d) => {
            const r = map.get(d);
            return {
              diaSemana: d,
              inicio: trimSec(r?.hora_inicio ?? '09:00'),
              fim: trimSec(r?.hora_fim ?? '18:00'),
              ligado: !(r?.fechado ?? (d === 0 || d === 6)),
              travado: clinicDays.size > 0 && !clinicDays.has(d) ? t('prof.config.clinicClosed') : null,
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
    if (!id || !clinicaAtivaId) {
      toast.error(t('procf.selectClinic'));
      return;
    }
    const invalido = diaComHorarioInvalido(rows, t);
    if (invalido) {
      toast.error(`${t('prof.config.invalidHourPrefix')} ${invalido}.`);
      return;
    }
    setSaving(true);
    try {
      await professionalsRepo.upsertWorkingHours(
        id,
        clinicaAtivaId,
        rows.map((r) => ({ diaSemana: r.diaSemana, horaInicio: r.inicio, horaFim: r.fim, fechado: !r.ligado || !!r.travado })),
      );
      toast.success(t('prof.config.hoursSaved'));
      navigate(-1);
    } catch (e: any) {
      toast.error(humanizeError(e, t('common.saveError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back={() => navigate(-1)} title={t('profh.title')} subtitle={prof?.nomeCompleto ?? ''} />

      {loading ? (
        <Loading />
      ) : (
        <SecaoHorario eyebrow={t('profh.eyebrow')} titulo={t('profh.weekTitle')}>
          <SemanaHorarios
            linhas={rows}
            rotuloLigado={t('profh.attends')}
            rotuloDesligado={t('prof.config.notWork')}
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
            {t('prof.config.saveHours')}
          </Button>
        </StickyActionBar>
      )}
    </div>
  );
}
