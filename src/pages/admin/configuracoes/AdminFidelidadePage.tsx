import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Trash2 } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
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
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { SecaoForm } from '@/components/common/SecaoForm';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { LinhaValor } from '@/components/common/LinhaValor';
import { EmptyState } from '@/components/common/EmptyState';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Loading } from '@/components/common/Loading';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const Fidelidade = iconeSistema('vazio-fidelidade');
const Movimentos = iconeSistema('vazio-movimentos');
const CalendarioConfirmado = iconeSistema('calendario-confirmado');
const Produtos = iconeSistema('produtos');
const Pacotes = iconeSistema('vazio-pacotes');
const Adicionar = iconeSistema('adicionar');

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
  const falhou = useFalhaAoCarregar();
  const navigate = useNavigate();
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
      } catch (e) {
        falhou(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [clinicaAtivaId, t, falhou]);

  const setCfg = <K extends keyof typeof config>(key: K, value: (typeof config)[K]) =>
    setConfig((c) => ({ ...c, [key]: value }));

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
    for (const r of rewards) {
      if (!r.titulo.trim()) {
        toast.error(t('fidelidade.errTitle'));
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
      toast.success(t('fidelidade.saved'));
      const rws = await fidelidadeRepo.listRewards(clinicaAtivaId);
      setRewards(rws.map((r) => ({ ...r, _key: r.id })));
      setPendingDelete([]);
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading variant="formulario" linhas={4} />;

  const novaLabel = t('fidelidade.newReward');
  const lista = 'divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card';

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back="/admin/configuracoes" title={t('fidelidade.title')} subtitle={t('fidelidade.subtitle')} />

      <div className="flex flex-col gap-8">
        <SecaoForm eyebrow={t('fidelidade.eyebrowProgram')} titulo={t('fidelidade.earnTitle')}>
          <ul className={lista}>
            <li>
              <LinhaInterruptor
                icone={<Fidelidade />}
                titulo={t('fidelidade.enable')}
                descricao={config.ativo ? t('fidelidade.enableOn') : t('fidelidade.enableOff')}
                ligado={config.ativo}
                onToggle={() => setCfg('ativo', !config.ativo)}
              />
            </li>
            <li>
              <LinhaValor
                icone={<Movimentos />}
                titulo={t('fidelidade.pointsPerReal')}
                apoio={t('fidelidade.pointsPerRealHint')}
                sufixo="pts"
                step={0.1}
                value={config.pontosPorReal}
                onChange={(v) => setCfg('pontosPorReal', v)}
              />
            </li>
            <li>
              <LinhaValor
                icone={<CalendarioConfirmado />}
                titulo={t('fidelidade.pointsPerAppt')}
                apoio={t('fidelidade.pointsPerApptHint')}
                sufixo="pts"
                value={config.pontosPorAtendimento}
                onChange={(v) => setCfg('pontosPorAtendimento', v)}
              />
            </li>
            <li>
              <LinhaInterruptor
                icone={<Produtos />}
                titulo={t('fidelidade.includeProducts')}
                descricao={t('fidelidade.includeProductsHint')}
                ligado={config.incluiProdutos}
                onToggle={() => setCfg('incluiProdutos', !config.incluiProdutos)}
              />
            </li>
            <li>
              <LinhaInterruptor
                icone={<Pacotes />}
                titulo={t('fidelidade.includePackages')}
                descricao={t('fidelidade.includePackagesHint')}
                ligado={config.incluiPacotes}
                onToggle={() => setCfg('incluiPacotes', !config.incluiPacotes)}
              />
            </li>
          </ul>
        </SecaoForm>

        <SecaoForm
          eyebrow={t('fidelidade.eyebrowRewards')}
          titulo={t('fidelidade.rewardsTitle')}
          apoio={t('fidelidade.rewardsHint')}
          acao={
            <>
              <Button size="sm" leftIcon={<Adicionar />} onClick={addReward} className="sm:hidden" aria-label={novaLabel}>
                <span className="sr-only">{novaLabel}</span>
              </Button>
              <Button size="sm" leftIcon={<Adicionar />} onClick={addReward} className="hidden sm:inline-flex">
                {novaLabel}
              </Button>
            </>
          }
        >
          {rewards.length === 0 ? (
            <EmptyState icon={<Fidelidade />} title={t('fidelidade.noRewards')} />
          ) : (
            <div className="flex flex-col gap-4">
              {rewards.map((r, i) => (
                <RecompensaCard
                  key={r._key}
                  r={r}
                  index={i}
                  services={services}
                  products={products}
                  onPatch={(patch) => patchReward(r._key, patch)}
                  onRemove={() => deleteReward(r._key)}
                />
              ))}
            </div>
          )}
        </SecaoForm>
      </div>

      <StickyActionBar>
        <Button variant="cancel" onClick={() => navigate('/admin/configuracoes')} disabled={saving}>
          {t('comum.cancelar')}
        </Button>
        <Button onClick={save} loading={saving}>
          {t('comum.salvar')}
        </Button>
      </StickyActionBar>
    </div>
  );
}

function RecompensaCard({
  r,
  index,
  services,
  products,
  onPatch,
  onRemove,
}: {
  r: EditReward;
  index: number;
  services: ServiceModel[];
  products: ProductModel[];
  onPatch: (patch: Partial<EditReward>) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const id = r._key;
  return (
    <article className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
      <div className={cn('flex flex-col gap-4 p-4', !r.ativo && 'opacity-50')}>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="eyebrow-sm">{t('fidelidade.rewardN', { n: index + 1 })}</p>
            <h3 className="truncate font-display text-lg font-bold leading-snug text-primary">
              {r.titulo.trim() || t('fidelidade.newReward')}
            </h3>
          </div>
          {!r.ativo && <Badge className="self-center">{t('fidelidade.hidden')}</Badge>}
          <button
            type="button"
            onClick={onRemove}
            className="icon-btn text-status-error hover:text-status-error"
            aria-label={t('comum.remover')}
            title={t('comum.remover')}
          >
            <Trash2 className="h-5 w-5" />
          </button>
        </div>

        <Input
          label={t('fidelidade.rewardTitleLabel')}
          value={r.titulo}
          onChange={(e) => onPatch({ titulo: e.target.value })}
          placeholder={t('fidelidade.rewardTitlePh')}
        />
        <Input
          label={t('fidelidade.rewardDescLabel')}
          value={r.descricao ?? ''}
          onChange={(e) => onPatch({ descricao: e.target.value })}
          placeholder={t('fidelidade.rewardDescPh')}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label={t('fidelidade.pointsCost')}
            type="number"
            min={0}
            inputMode="numeric"
            value={r.pontosCusto}
            onChange={(e) => onPatch({ pontosCusto: Number(e.target.value) || 0 })}
            rightIcon={<span className="text-sm">pts</span>}
          />
          <div>
            <label className="label" htmlFor={`${id}-tipo`}>{t('fidelidade.rewardType')}</label>
            <select
              id={`${id}-tipo`}
              value={r.tipo}
              onChange={(e) => onPatch({ tipo: e.target.value as FidelidadeRecompensaTipo })}
              className="input-field"
            >
              {TIPOS.map((tp) => (
                <option key={tp} value={tp}>
                  {t(`fidelidade.type.${tp}`)}
                </option>
              ))}
            </select>
          </div>

          {r.tipo === 'desconto_percentual' && (
            <Input
              label={t('fidelidade.valuePercent')}
              type="number"
              min={0}
              max={100}
              inputMode="numeric"
              value={r.valor ?? 0}
              onChange={(e) => onPatch({ valor: Number(e.target.value) || 0 })}
              rightIcon={<span className="text-sm">%</span>}
            />
          )}
          {r.tipo === 'credito_reais' && (
            <div>
              <span className="label">{t('fidelidade.valueReais')}</span>
              <MoneyInput value={r.valor} onChange={(v) => onPatch({ valor: v ?? 0 })} />
            </div>
          )}
          {r.tipo === 'servico_gratis' && (
            <div className="sm:col-span-2">
              <label className="label" htmlFor={`${id}-svc`}>{t('fidelidade.linkedService')}</label>
              <select
                id={`${id}-svc`}
                value={r.servicoId ?? ''}
                onChange={(e) => onPatch({ servicoId: e.target.value || null })}
                className="input-field"
              >
                <option value="">{t('fidelidade.select')}</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>{s.nome}</option>
                ))}
              </select>
            </div>
          )}
          {r.tipo === 'produto_gratis' && (
            <div className="sm:col-span-2">
              <label className="label" htmlFor={`${id}-prod`}>{t('fidelidade.linkedProduct')}</label>
              <select
                id={`${id}-prod`}
                value={r.produtoId ?? ''}
                onChange={(e) => onPatch({ produtoId: e.target.value || null })}
                className="input-field"
              >
                <option value="">{t('fidelidade.select')}</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.nome}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-divider">
        <LinhaInterruptor
          titulo={t('fidelidade.availableTitle')}
          descricao={r.ativo ? t('fidelidade.availableOn') : t('fidelidade.availableOff')}
          ligado={r.ativo}
          onToggle={() => onPatch({ ativo: !r.ativo })}
        />
      </div>
    </article>
  );
}
