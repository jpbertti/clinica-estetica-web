import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Save, Search, Sparkles } from 'lucide-react';
import { professionalsRepo } from '@/repositories/professionals';
import { servicesRepo } from '@/repositories/services';
import { adminLogRepo } from '@/repositories/adminLog';
import { useAuth } from '@/stores/auth';
import type { ProfessionalModel, ServiceModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

interface LocationState {
  professional: ProfessionalModel;
}

export default function AdminVincularServicosPage() {
  const navigate = useNavigate();
  const t = useT();
  const { state } = useLocation() as { state: LocationState | null };
  const { userId, clinicaAtivaId } = useAuth();
  const prof = state?.professional ?? null;

  const [services, setServices] = useState<ServiceModel[]>([]);
  const [linkedIds, setLinkedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!prof) {
      toast.error(t('proff.notFound'));
      navigate('/admin/profissionais');
      return;
    }
    if (!clinicaAtivaId) return;
    (async () => {
      try {
        const [all, linked] = await Promise.all([
          servicesRepo.listActive(clinicaAtivaId),
          professionalsRepo.getLinkedServiceIds(prof.id),
        ]);
        setServices(all);
        setLinkedIds(new Set(linked));
      } catch (e: any) {
        toast.error(e?.message ?? t('vinc.loadServicesError'));
      } finally {
        setLoading(false);
      }
    })();
  }, [prof?.id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return services;
    return services.filter((s) => s.nome.toLowerCase().includes(q));
  }, [services, search]);

  const toggle = (id: string) => {
    setLinkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = async () => {
    if (!prof) return;
    setSaving(true);
    try {
      await professionalsRepo.linkServices(prof.id, Array.from(linkedIds));
      if (userId) {
        try {
          await adminLogRepo.log(
            userId,
            'Vincular Serviços',
            `${prof.nomeCompleto}: ${linkedIds.size} serviço(s) vinculado(s).`
          );
        } catch {/* ignora */}
      }
      toast.success(t('vinc.servicesLinked'));
      navigate(-1);
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (!prof) return null;

  return (
    <div>
      <PageHeader
        title={t('vinc.servicesTitle')}
        subtitle={prof.nomeCompleto}
        actions={
          <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
            {t('common.voltar')}
          </Button>
        }
      />

      <Card className="mb-4">
        <Input
          leftIcon={<Search className="h-4 w-4" />}
          placeholder={t('pacf.searchService')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </Card>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Sparkles className="h-10 w-10" />} title={t('vinc.noServices')} />
      ) : (
        <Card className="!p-0">
          <ul className="divide-y divide-divider">
            {filtered.map((s) => {
              const linked = linkedIds.has(s.id);
              return (
                <li key={s.id}>
                  <label
                    className={cn(
                      'flex cursor-pointer items-center gap-3 px-5 py-3 transition hover:bg-bg',
                      linked && 'bg-primary/5'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={linked}
                      onChange={() => toggle(s.id)}
                      className="h-5 w-5 accent-primary"
                    />
                    <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-soft-green">
                      {s.imagemUrl ? (
                        <img src={s.imagemUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-primary">
                          <Sparkles className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="truncate font-display text-base font-bold text-primary">{s.nome}</p>
                      <p className="text-xs text-ink-muted">
                        {s.duracaoMinutos} min · {currency(s.preco)}
                      </p>
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <div className="mt-6 flex items-center justify-between gap-3">
        <p className="text-xs text-ink-muted">
          {linkedIds.size} {t('vinc.of')} {services.length} {services.length === 1 ? t('vinc.service1') : t('vinc.serviceN')} {t('vinc.linkedSuffix')}
        </p>
        <div className="flex gap-2">
          <Button variant="text" onClick={() => navigate(-1)} disabled={saving}>
            {t('common.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
            {t('vinc.saveLinks')}
          </Button>
        </div>
      </div>
    </div>
  );
}
