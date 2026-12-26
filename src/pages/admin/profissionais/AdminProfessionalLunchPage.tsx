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
import { diaComHorarioInvalido, semanaAlmoco, semanaExpediente, diasAbertos, type LinhaDia } from '@/features/horarios/horarioUtils';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

export default function AdminProfessionalLunchPage() {
  const navigate = useNavigate();
  const t = useT();
  const falhou = useFalhaAoCarregar();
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
        const [p, lunchRows, workRows, clinica] = await Promise.all([
          professionalsRepo.getById(id),
          professionalsRepo.getLunchHours(id, clinicaAtivaId),
          professionalsRepo.getWorkingHours(id, clinicaAtivaId),
          professionalsRepo.getClinicHours(clinicaAtivaId),
        ]);
        setProf(p);
        const clinicDays = diasAbertos(clinica);
        // Mesma semana que a agenda usa: expediente sem registro segue a clínica; almoço sem registro não tem pausa.
        const expediente = semanaExpediente(workRows ?? [], clinica);
        setRows(
          semanaAlmoco(lunchRows ?? []).map((l) => ({
            ...l,
            travado:
              clinicDays.size > 0 && !clinicDays.has(l.diaSemana)
                ? t('profissional.config.clinicClosed')
                : !expediente[l.diaSemana].ligado
                  ? t('profissional.config.noExpedient')
                  : null,
          })),
        );
      } catch (e) {
        falhou(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [id, clinicaAtivaId, t, falhou]);

  const handleSave = async () => {
    if (!id) return;
    const invalido = diaComHorarioInvalido(rows, t);
    if (invalido) {
      toast.error(`${t('profissional.config.invalidHourPrefix')} ${invalido}.`);
      return;
    }
    if (!clinicaAtivaId) {
      toast.error(t('procedimentoForm.selectClinic'));
      return;
    }
    setSaving(true);
    try {
      await professionalsRepo.upsertLunchHours(
        id,
        clinicaAtivaId,
        rows.map((r) => ({ diaSemana: r.diaSemana, horaInicio: r.inicio, horaFim: r.fim, ativo: r.ligado && !r.travado })),
      );
      toast.success(t('almoco.saved'));
      navigate(-1);
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate(-1)} title={t('almoco.title')} subtitle={prof?.nomeCompleto ?? ''} />

      {loading ? (
        <Loading />
      ) : (
        <SecaoHorario eyebrow={t('almoco.eyebrow')} titulo={t('almoco.weekTitle')}>
          <SemanaHorarios
            linhas={rows}
            rotuloLigado={t('almoco.withBreak')}
            rotuloDesligado={t('almoco.noBreak')}
            onChange={(d, patch) => setRows((rs) => rs.map((r) => (r.diaSemana === d ? { ...r, ...patch } : r)))}
          />
        </SecaoHorario>
      )}

      {!loading && (
        <StickyActionBar>
          <Button variant="cancel" onClick={() => navigate(-1)} disabled={saving}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {t('almoco.saveBtn')}
          </Button>
        </StickyActionBar>
      )}
    </div>
  );
}
