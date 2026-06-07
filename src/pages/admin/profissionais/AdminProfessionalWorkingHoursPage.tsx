import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, CalendarClock, Save } from 'lucide-react';
import { professionalsRepo } from '@/repositories/professionals';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

const DIA_KEYS = [
  'day.full.0', 'day.full.1', 'day.full.2', 'day.full.3',
  'day.full.4', 'day.full.5', 'day.full.6',
];

interface WorkHour {
  diaSemana: number;
  horaInicio: string;
  horaFim: string;
  fechado: boolean;
}

export default function AdminProfessionalWorkingHoursPage() {
  const navigate = useNavigate();
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { id = '' } = useParams<{ id: string }>();
  const [prof, setProf] = useState<ProfessionalModel | null>(null);
  const [rows, setRows] = useState<WorkHour[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id || !clinicaAtivaId) return;
    (async () => {
      setLoading(true);
      try {
        const [p, workRows] = await Promise.all([
          professionalsRepo.getById(id),
          professionalsRepo.getWorkingHours(id, clinicaAtivaId),
        ]);
        setProf(p);
        const map = new Map<number, any>();
        (workRows ?? []).forEach((r: any) => map.set(r.dia_semana, r));
        setRows(
          Array.from({ length: 7 }, (_, d) => {
            const r = map.get(d);
            return {
              diaSemana: d,
              horaInicio: trimSeconds(r?.hora_inicio ?? '09:00'),
              horaFim: trimSeconds(r?.hora_fim ?? '18:00'),
              fechado: r?.fechado ?? (d === 0 || d === 6),
            };
          })
        );
      } catch (e: any) {
        toast.error(e?.message ?? t('pacf.loadError'));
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
    for (const r of rows) {
      if (!r.fechado && timeToMin(r.horaFim) <= timeToMin(r.horaInicio)) {
        toast.error(`${t('prof.config.invalidHourPrefix')} ${t(DIA_KEYS[r.diaSemana])}.`);
        return;
      }
    }
    setSaving(true);
    try {
      for (const r of rows) {
        await professionalsRepo.upsertWorkingHour(
          id,
          clinicaAtivaId,
          r.diaSemana,
          r.horaInicio,
          r.horaFim,
          r.fechado
        );
      }
      toast.success(t('prof.config.hoursSaved'));
      navigate(-1);
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={t('profh.title')}
        subtitle={prof?.nomeCompleto ?? ''}
        actions={
          <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
            {t('common.voltar')}
          </Button>
        }
      />

      {loading ? (
        <Loading />
      ) : (
        <Card>
          <p className="mb-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-accent">
            <CalendarClock className="h-4 w-4" /> {t('profh.hint')}
          </p>
          <ul className="divide-y divide-divider">
            {rows.map((r) => (
              <li key={r.diaSemana} className="flex flex-wrap items-center gap-3 py-3">
                <div className="w-32 shrink-0">
                  <p className="font-semibold text-primary">{t(DIA_KEYS[r.diaSemana])}</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={r.horaInicio}
                    disabled={r.fechado}
                    onChange={(e) =>
                      setRows(
                        rows.map((x) =>
                          x.diaSemana === r.diaSemana ? { ...x, horaInicio: e.target.value } : x
                        )
                      )
                    }
                    className="input-field !py-2"
                  />
                  <span className="text-ink-muted">{t('common.to')}</span>
                  <input
                    type="time"
                    value={r.horaFim}
                    disabled={r.fechado}
                    onChange={(e) =>
                      setRows(
                        rows.map((x) =>
                          x.diaSemana === r.diaSemana ? { ...x, horaFim: e.target.value } : x
                        )
                      )
                    }
                    className="input-field !py-2"
                  />
                </div>
                <label className="ml-auto inline-flex items-center gap-2 text-sm">
                  <Switch
                    checked={!r.fechado}
                    onChange={(v) =>
                      setRows(
                        rows.map((x) =>
                          x.diaSemana === r.diaSemana ? { ...x, fechado: !v } : x
                        )
                      )
                    }
                  />
                  <span className={cn('font-semibold', !r.fechado ? 'text-primary' : 'text-ink-muted')}>
                    {!r.fechado ? t('profh.attends') : t('prof.config.closed')}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end">
            <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
              {t('prof.config.saveHours')}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

function Switch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 items-center rounded-full transition-colors',
        checked ? 'bg-primary' : 'bg-divider'
      )}
      aria-pressed={checked}
    >
      <span
        className={cn(
          'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
          checked ? 'translate-x-4' : 'translate-x-1'
        )}
      />
    </button>
  );
}

function trimSeconds(t: string) {
  return (t ?? '').slice(0, 5);
}
function timeToMin(t: string) {
  if (!t) return 0;
  const [h, m] = t.split(':').map((x) => parseInt(x, 10));
  return h * 60 + m;
}
