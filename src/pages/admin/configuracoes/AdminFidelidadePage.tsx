import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Coins, Gift, Plus, Save, Trash2 } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { fidelidadeRepo } from '@/repositories/fidelidade';
import { servicesRepo } from '@/repositories/services';
import { productsRepo } from '@/repositories/products';
import type {
  FidelidadeConfigModel,
  FidelidadeRecompensaModel,
  FidelidadeRecompensaTipo,
  ProductModel,
  ServiceModel,
} from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

type EditReward = FidelidadeRecompensaModel & { _key: string; _dirty?: boolean; _new?: boolean };

const TIPOS: FidelidadeRecompensaTipo[] = [
  'desconto_percentual',
  'credito_reais',
  'servico_gratis',
  'produto_gratis',
  'brinde',
];

export default function AdminFidelidadePage() {
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<Omit<FidelidadeConfigModel, 'clinicaId'>>({
    ativo: false,
    pontosPorReal: 1,
    pontosPorAtendimento: 0,
    incluiProdutos: false,
    incluiPacotes: false,
  });
  const [rewards, setRewards] = useState<EditReward[]>([]);
  const [pendingDelete, setPendingDelete] = useState<string[]>([]);
  const [services, setServices] = useState<ServiceModel[]>([]);
  const [products, setProducts] = useState<ProductModel[]>([]);

  useEffect(() => {
    if (!clinicaAtivaId) return;
    (async () => {
      setLoading(true);
      try {
        const [cfg, rws, svcs, prods] = await Promise.all([
          fidelidadeRepo.getConfig(clinicaAtivaId),
          fidelidadeRepo.listRewards(clinicaAtivaId),
          servicesRepo.listActive(clinicaAtivaId),
          productsRepo.list(clinicaAtivaId, true),
        ]);
        setConfig({
          ativo: cfg.ativo,
          pontosPorReal: cfg.pontosPorReal,
          pontosPorAtendimento: cfg.pontosPorAtendimento,
          incluiProdutos: cfg.incluiProdutos,
          incluiPacotes: cfg.incluiPacotes,
        });
        setRewards(rws.map((r) => ({ ...r, _key: r.id })));
        setServices(svcs);
        setProducts(prods);
        setPendingDelete([]);
      } catch (e: any) {
        toast.error(e?.message ?? t('common.errorLoading'));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaAtivaId]);

  const addReward = () => {
    setRewards((prev) => [
      ...prev,
      {
        _key: crypto.randomUUID(),
        _new: true,
        _dirty: true,
        id: '',
        titulo: '',
        descricao: '',
        pontosCusto: 100,
        tipo: 'desconto_percentual',
        valor: 10,
        servicoId: null,
        produtoId: null,
        ativo: true,
        ordem: prev.length,
      },
    ]);
  };

  const patchReward = (key: string, patch: Partial<EditReward>) => {
    setRewards((prev) => prev.map((r) => (r._key === key ? { ...r, ...patch, _dirty: true } : r)));
  };

  const deleteReward = (key: string) => {
    setRewards((prev) => {
      const r = prev.find((x) => x._key === key);
      if (r && !r._new && r.id) setPendingDelete((d) => [...d, r.id]);
      return prev.filter((x) => x._key !== key);
    });
  };

  const save = async () => {
    if (!clinicaAtivaId) return;
    // Validação leve
    for (const r of rewards) {
      if (!r.titulo.trim()) {
        toast.error(t('fid.errTitle'));
        return;
      }
    }
    setSaving(true);
    try {
      await fidelidadeRepo.saveConfig(clinicaAtivaId, config);
      for (const id of pendingDelete) await fidelidadeRepo.removeReward(id);
      for (const r of rewards.filter((x) => x._dirty)) {
        await fidelidadeRepo.upsertReward(clinicaAtivaId, {
          id: r._new ? undefined : r.id,
          titulo: r.titulo.trim(),
          descricao: r.descricao,
          pontosCusto: Number(r.pontosCusto) || 0,
          tipo: r.tipo,
          valor: r.tipo === 'desconto_percentual' || r.tipo === 'credito_reais' ? Number(r.valor) || 0 : null,
          servicoId: r.tipo === 'servico_gratis' ? r.servicoId : null,
          produtoId: r.tipo === 'produto_gratis' ? r.produtoId : null,
          ativo: r.ativo,
          ordem: r.ordem,
        });
      }
      toast.success(t('fid.saved'));
      // recarrega ids reais
      const rws = await fidelidadeRepo.listRewards(clinicaAtivaId);
      setRewards(rws.map((r) => ({ ...r, _key: r.id })));
      setPendingDelete([]);
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('fid.title')}
        subtitle={t('fid.subtitle')}
        actions={
          <Button onClick={save} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
            {t('common.salvar')}
          </Button>
        }
      />

      {/* Configuração */}
      <Card>
        <div className="mb-4 flex items-center gap-2">
          <Coins className="h-5 w-5 text-accent" />
          <h2 className="font-display text-lg font-bold text-primary">{t('fid.cfgTitle')}</h2>
        </div>

        <label className="flex items-center justify-between gap-3 border-b border-divider pb-4">
          <span>
            <span className="block font-semibold text-primary">{t('fid.enable')}</span>
            <span className="block text-xs text-ink-muted">{t('fid.enableHint')}</span>
          </span>
          <Switch checked={config.ativo} onChange={(v) => setConfig((c) => ({ ...c, ativo: v }))} />
        </label>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label={t('fid.pointsPerReal')} hint={t('fid.pointsPerRealHint')}>
            <input
              type="number"
              min={0}
              step="0.1"
              value={config.pontosPorReal}
              onChange={(e) => setConfig((c) => ({ ...c, pontosPorReal: Number(e.target.value) }))}
              className="input-field !py-2"
            />
          </Field>
          <Field label={t('fid.pointsPerAppt')} hint={t('fid.pointsPerApptHint')}>
            <input
              type="number"
              min={0}
              value={config.pontosPorAtendimento}
              onChange={(e) => setConfig((c) => ({ ...c, pontosPorAtendimento: Number(e.target.value) }))}
              className="input-field !py-2"
            />
          </Field>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:gap-6">
          <label className="inline-flex items-center gap-2 text-sm">
            <Switch checked={config.incluiProdutos} onChange={(v) => setConfig((c) => ({ ...c, incluiProdutos: v }))} />
            <span className="font-semibold text-primary">{t('fid.includeProducts')}</span>
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            <Switch checked={config.incluiPacotes} onChange={(v) => setConfig((c) => ({ ...c, incluiPacotes: v }))} />
            <span className="font-semibold text-primary">{t('fid.includePackages')}</span>
          </label>
        </div>
      </Card>

      {/* Catálogo de recompensas */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Gift className="h-5 w-5 text-accent" />
          <h2 className="font-display text-lg font-bold text-primary">{t('fid.rewardsTitle')}</h2>
        </div>
        <Button variant="outline" onClick={addReward} leftIcon={<Plus className="h-4 w-4" />}>
          {t('fid.newReward')}
        </Button>
      </div>

      {rewards.length === 0 ? (
        <Card className="text-center text-sm text-ink-muted">{t('fid.noRewards')}</Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rewards.map((r) => (
            <Card key={r._key} className={cn(!r.ativo && 'opacity-60')}>
              <div className="mb-3 flex items-start justify-between gap-2">
                <input
                  value={r.titulo}
                  onChange={(e) => patchReward(r._key, { titulo: e.target.value })}
                  placeholder={t('fid.rewardTitlePh')}
                  className="input-field !py-2 flex-1 font-bold"
                />
                <button
                  onClick={() => deleteReward(r._key)}
                  className="rounded-md p-2 text-status-error hover:bg-status-error-light"
                  aria-label={t('common.excluir')}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <input
                value={r.descricao ?? ''}
                onChange={(e) => patchReward(r._key, { descricao: e.target.value })}
                placeholder={t('fid.rewardDescPh')}
                className="input-field !py-2 mb-3 w-full text-sm"
              />

              <div className="grid grid-cols-2 gap-3">
                <Field label={t('fid.pointsCost')}>
                  <input
                    type="number"
                    min={0}
                    value={r.pontosCusto}
                    onChange={(e) => patchReward(r._key, { pontosCusto: Number(e.target.value) })}
                    className="input-field !py-2"
                  />
                </Field>
                <Field label={t('fid.rewardType')}>
                  <select
                    value={r.tipo}
                    onChange={(e) => patchReward(r._key, { tipo: e.target.value as FidelidadeRecompensaTipo })}
                    className="input-field !py-2"
                  >
                    {TIPOS.map((tp) => (
                      <option key={tp} value={tp}>
                        {t(`fid.type.${tp}`)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {(r.tipo === 'desconto_percentual' || r.tipo === 'credito_reais') && (
                <Field
                  className="mt-3"
                  label={r.tipo === 'desconto_percentual' ? t('fid.valuePercent') : t('fid.valueReais')}
                >
                  <input
                    type="number"
                    min={0}
                    value={r.valor ?? 0}
                    onChange={(e) => patchReward(r._key, { valor: Number(e.target.value) })}
                    className="input-field !py-2"
                  />
                </Field>
              )}

              {r.tipo === 'servico_gratis' && (
                <Field className="mt-3" label={t('fid.linkedService')}>
                  <select
                    value={r.servicoId ?? ''}
                    onChange={(e) => patchReward(r._key, { servicoId: e.target.value || null })}
                    className="input-field !py-2"
                  >
                    <option value="">{t('fid.select')}</option>
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>{s.nome}</option>
                    ))}
                  </select>
                </Field>
              )}

              {r.tipo === 'produto_gratis' && (
                <Field className="mt-3" label={t('fid.linkedProduct')}>
                  <select
                    value={r.produtoId ?? ''}
                    onChange={(e) => patchReward(r._key, { produtoId: e.target.value || null })}
                    className="input-field !py-2"
                  >
                    <option value="">{t('fid.select')}</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.nome}</option>
                    ))}
                  </select>
                </Field>
              )}

              <label className="mt-3 inline-flex items-center gap-2 text-sm">
                <Switch checked={r.ativo} onChange={(v) => patchReward(r._key, { ativo: v })} />
                <span className="font-semibold text-primary">{r.ativo ? t('fid.active') : t('fid.inactive')}</span>
              </label>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-ink-muted">{hint}</span>}
    </label>
  );
}

function Switch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors',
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
