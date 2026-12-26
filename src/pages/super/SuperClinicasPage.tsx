import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import toast from 'react-hot-toast';
import { Building2, ChevronRight, Power } from 'lucide-react';
import { clinicasRepo } from '@/repositories/clinicas';
import type { ClinicaModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import { listarMensalidades } from '@/features/mensalidades/mensalidades';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const Clinicas = iconeSistema('clinicas');

type Filtro = 'todas' | 'ativas' | 'inativas';
type Tom = 'success' | 'warning' | 'error' | 'info' | 'neutral';

const STATUS_TOM: Record<string, Tom> = {
  ativa: 'success',
  trial: 'info',
  inadimplente: 'error',
  cancelada: 'error',
  expirada: 'warning',
};

export default function SuperClinicasPage() {
  const navigate = useNavigate();
  const t = useT();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todas');

  const { data: list = [], isLoading, isError, refetch } = useQuery({
    ...DE_APOIO,
    queryKey: ['super', 'clinicas'],
    queryFn: () => clinicasRepo.listAll(),
  });
  // Plano e status da assinatura (mesma consulta do painel e das mensalidades).
  const { data: mens } = useQuery({ ...DE_APOIO, queryKey: ['super', 'mensalidades'], queryFn: listarMensalidades, staleTime: 60 * 1000 });
  const assinatura = useMemo(() => new Map((mens ?? []).map((m) => [m.id, m])), [mens]);

  const ativas = list.filter((c) => c.ativo).length;
  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return list
      .filter((c) => (filtro === 'ativas' ? c.ativo : filtro === 'inativas' ? !c.ativo : true))
      .filter((c) => !q || [c.nomeComercial, c.slug, c.cidade, c.uf].some((v) => (v ?? '').toLowerCase().includes(q)))
      .sort((a, b) => a.nomeComercial.localeCompare(b.nomeComercial, 'pt-BR'));
  }, [list, busca, filtro]);

  const toggleAtivo = async (c: ClinicaModel) => {
    if (c.ativo) {
      const ok = await confirmar({
        variant: 'danger',
        title: t('superClinicas.deactivateTitle'),
        message: t('superClinicas.deactivateDesc', { nome: c.nomeComercial }),
        confirmLabel: t('superClinicas.deactivate'),
      });
      if (!ok) return;
    }
    try {
      await clinicasRepo.update(c.id, { ativo: !c.ativo });
      toast.success(c.ativo ? t('superClinicas.deactivated') : t('superClinicas.activated'));
      await refetch();
    } catch (e) {
      toast.error(humanizeError(e, t('superClinicas.statusError')));
    }
  };

  const novaClinica = () => navigate('/super/clinicas/novo');
  const contagem: Record<Filtro, number> = { todas: list.length, ativas, inativas: list.length - ativas };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        title={t('superClinicas.title')}
        subtitle={`${list.length} ${list.length === 1 ? t('superClinicas.registeredSingular') : t('superClinicas.registeredPlural')}`}
        actions={
          <>
            <Button leftIcon={<Adicionar />} onClick={novaClinica} className="sm:hidden" aria-label={t('superClinicas.newClinic')}>
              <span className="sr-only">{t('superClinicas.newClinic')}</span>
            </Button>
            <Button leftIcon={<Adicionar />} onClick={novaClinica} className="hidden sm:inline-flex">
              {t('superClinicas.newClinic')}
            </Button>
          </>
        }
      />

      {isLoading ? (
        <Loading variant="lista" />
      ) : isError ? (
        <EmptyState
          title={t('superClinicas.loadError')}
          action={<button type="button" className="btn-outline" onClick={() => refetch()}>{t('comum.tryAgain')}</button>}
        />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<Clinicas />}
          title={t('superClinicas.empty')}
          action={<Button onClick={novaClinica}>{t('superClinicas.registerFirst')}</Button>}
        />
      ) : (
        <>
          <div className="mb-6 flex flex-col gap-4">
            <CampoBusca
              placeholder={t('superClinicas.searchPlaceholder')}
              aria-label={t('superClinicas.searchPlaceholder')}
              value={busca}
              onChange={setBusca}
            />
            <GrupoDeslizante valor={filtro} role="radiogroup" aria-label={t('superClinicas.filterLabel')} className="flex flex-wrap gap-2">
              {(['todas', 'ativas', 'inativas'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={filtro === f}
                  onClick={() => setFiltro(f)}
                  className={cn(
                    'press h-9 rounded-full border px-4 text-sm font-semibold',
                    filtro === f ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink-muted hover:text-primary',
                  )}
                >
                  <span className="relative">{t(`superClinicas.f.${f}`)} <span className="num">{contagem[f]}</span></span>
                </button>
              ))}
            </GrupoDeslizante>
          </div>

          {visiveis.length === 0 ? (
            <EmptyState icon={<Clinicas />} variant="compact" title={t('superClinicas.noResults')} />
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {visiveis.map((c) => {
                const a = assinatura.get(c.id);
                const local = [c.cidade, c.uf].filter(Boolean).join(', ');
                return (
                  <li key={c.id} className="flex items-center gap-1 pr-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/super/clinicas/${c.id}`)}
                      className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg"
                    >
                      <span
                        className={cn(
                          'flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-soft-green text-primary',
                          !c.ativo && 'opacity-60',
                        )}
                        aria-hidden
                      >
                        {c.logoUrl ? (
                          <img loading="lazy" decoding="async" src={c.logoUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Building2 className="h-5 w-5" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className={cn('font-display text-lg font-bold text-primary', !c.ativo && 'opacity-60')}>{c.nomeComercial}</span>
                          {!c.ativo && <Badge tone="neutral">{t('superClinicas.inactive')}</Badge>}
                          {a?.statusAssinatura && (
                            <Badge tone={STATUS_TOM[a.statusAssinatura] ?? 'neutral'}>{t(`superPainel.status.${a.statusAssinatura}`)}</Badge>
                          )}
                        </span>
                        <span className="block truncate text-sm text-ink-muted">
                          {local}
                          <span className={cn('hidden sm:inline', !local && 'sm:inline')}>{local ? ' · ' : ''}/c/{c.slug}</span>
                        </span>
                        {a?.plano && <span className="block truncate text-sm text-ink-muted">{t('superClinicas.planRow', { plano: a.plano })}</span>}
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-accent" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAtivo(c)}
                      className={cn('icon-btn shrink-0', c.ativo ? 'text-status-error hover:text-status-error' : 'text-status-success hover:text-status-success')}
                      aria-label={`${c.ativo ? t('superClinicas.deactivate') : t('superClinicas.activate')} ${c.nomeComercial}`}
                      title={c.ativo ? t('superClinicas.deactivate') : t('superClinicas.activate')}
                    >
                      <Power className="h-5 w-5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
