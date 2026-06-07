import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Layers, Save, Search } from 'lucide-react';
import { professionalsRepo } from '@/repositories/professionals';
import { packagesRepo } from '@/repositories/packages';
import { adminLogRepo } from '@/repositories/adminLog';
import { useAuth } from '@/stores/auth';
import type { PacoteTemplateModel, ProfessionalModel } from '@/types/models';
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
  professional?: ProfessionalModel;
}

export default function AdminVincularPacotesPage() {
  const navigate = useNavigate();
  const t = useT();
  const { id: routeId = '' } = useParams<{ id: string }>();
  const { state } = useLocation() as { state: LocationState | null };
  const { userId, clinicaAtivaId } = useAuth();

  const [prof, setProf] = useState<ProfessionalModel | null>(state?.professional ?? null);
  const [packages, setPackages] = useState<PacoteTemplateModel[]>([]);
  const [linkedIds, setLinkedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        if (!prof && routeId) {
          const p = await professionalsRepo.getById(routeId);
          if (!p) {
            toast.error(t('proff.notFound'));
            navigate('/admin/profissionais');
            return;
          }
          setProf(p);
        }
        const profId = prof?.id ?? routeId;
        if (!profId) return;
        if (!clinicaAtivaId) return;
        const [all, linked] = await Promise.all([
          packagesRepo.listTemplates(clinicaAtivaId, true),
          professionalsRepo.getLinkedPackageIds(profId),
        ]);
        setPackages(all);
        setLinkedIds(new Set(linked));
      } catch (e: any) {
        toast.error(e?.message ?? t('vinc.loadPackagesError'));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return packages;
    return packages.filter((p) => p.titulo.toLowerCase().includes(q));
  }, [packages, search]);

  const toggle = (id: string) => {
    setLinkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = async () => {
    const profId = prof?.id ?? routeId;
    if (!profId) return;
    setSaving(true);
    try {
      await professionalsRepo.linkPackages(profId, Array.from(linkedIds));
      if (userId) {
        try {
          await adminLogRepo.log(
            userId,
            'Vincular Pacotes',
            `${prof?.nomeCompleto ?? profId}: ${linkedIds.size} pacote(s) vinculado(s).`
          );
        } catch {/* ignora */}
      }
      toast.success(t('vinc.packagesLinked'));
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
        title={t('vinc.packagesTitle')}
        subtitle={prof?.nomeCompleto ?? ''}
        actions={
          <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
            {t('common.voltar')}
          </Button>
        }
      />

      <Card className="mb-4">
        <Input
          leftIcon={<Search className="h-4 w-4" />}
          placeholder={t('srv.searchPkg')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </Card>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Layers className="h-10 w-10" />} title={t('vinc.noPackages')} />
      ) : (
        <Card className="!p-0">
          <ul className="divide-y divide-divider">
            {filtered.map((p) => {
              const linked = linkedIds.has(p.id);
              return (
                <li key={p.id}>
                  <label
                    className={cn(
                      'flex cursor-pointer items-center gap-3 px-5 py-3 transition hover:bg-bg',
                      linked && 'bg-primary/5'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={linked}
                      onChange={() => toggle(p.id)}
                      className="h-5 w-5 accent-primary"
                    />
                    <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-soft-gold">
                      {p.imagemUrl ? (
                        <img src={p.imagemUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-accent">
                          <Layers className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="truncate font-display text-base font-bold text-primary">{p.titulo}</p>
                      <p className="text-xs text-ink-muted">
                        {p.quantidadeSessoes} {t('srv.sessions')} · {currency(p.valorTotal)}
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
          {linkedIds.size} {t('vinc.of')} {packages.length} {packages.length === 1 ? t('vinc.package1') : t('vinc.packageN')} {t('vinc.linkedSuffix')}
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
