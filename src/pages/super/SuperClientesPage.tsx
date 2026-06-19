import { useEffect, useMemo, useState, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { Building2, Calendar, Search, Users, Wallet } from 'lucide-react';
import { superAdminRepo } from '@/repositories/superAdmin';
import type { SuperAdminClienteRow } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Avatar } from '@/components/common/Avatar';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { currency, dateBR, phoneMask, cpfMask } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';

export default function SuperClientesPage() {
  const t = useT();
  const [list, setList] = useState<SuperAdminClienteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        setList(await superAdminRepo.listClientes());
      } catch (e: any) {
        toast.error(e?.message ?? t('sup.loadError'));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) =>
      [c.nome, c.email, c.telefone ?? '', c.cpf ?? ''].some((v) =>
        v.toLowerCase().includes(q),
      ),
    );
  }, [list, busca]);

  return (
    <div>
      <PageHeader title={t('sac.title')} subtitle={t('sac.subtitle', { count: list.length })} />

      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder={t('sac.search')}
          className="w-full rounded-lg border border-divider bg-white py-2.5 pl-9 pr-3 text-sm text-ink outline-none focus:border-primary"
        />
      </div>

      {loading ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState icon={<Users className="h-10 w-10" />} title={t('sac.empty')} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Search className="h-10 w-10" />} title={t('sac.noResults')} />
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filtered.map((c) => (
            <Card key={c.id} className={cn(!c.ativo && 'opacity-60')}>
              <div className="flex items-start gap-3">
                <Avatar src={c.avatarUrl} name={c.nome} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-display text-base font-bold text-primary">
                      {c.nome}
                    </p>
                    {!c.ativo && <Badge tone="error">{t('sac.inactive')}</Badge>}
                  </div>
                  <p className="truncate text-sm text-ink-muted">{c.email}</p>
                </div>
              </div>

              {/* Dados de cadastro */}
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                <Info label={t('sac.phone')} value={c.telefone ? phoneMask(c.telefone) : t('sac.none')} />
                <Info label={t('sac.cpf')} value={c.cpf ? cpfMask(c.cpf) : t('sac.none')} />
                <Info label={t('sac.registered')} value={dateBR(c.criadoEm)} />
                <Info
                  label={t('sac.lastLogin')}
                  value={c.ultimoLogin ? dateBR(c.ultimoLogin) : t('sac.never')}
                />
              </dl>

              {/* Uso na plataforma */}
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-divider pt-3 sm:grid-cols-4">
                <Stat
                  icon={<Calendar className="h-4 w-4" />}
                  label={t('sac.appointments')}
                  value={String(c.totalAgendamentos)}
                />
                <Stat
                  icon={<Building2 className="h-4 w-4" />}
                  label={t('sac.clinics')}
                  value={String(c.clinicasDistintas)}
                />
                <Stat
                  icon={<Wallet className="h-4 w-4" />}
                  label={t('sac.totalSpent')}
                  value={currency(c.totalGasto)}
                />
                <Stat
                  icon={<Calendar className="h-4 w-4" />}
                  label={t('sac.lastAppointment')}
                  value={c.ultimoAgendamento ? dateBR(c.ultimoAgendamento) : t('sac.none')}
                />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className="truncate font-medium text-ink">{value}</dd>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="shrink-0 text-primary">{icon}</span>
      <div className="min-w-0">
        <p className="truncate text-sm font-bold text-ink">{value}</p>
        <p className="truncate text-[10px] text-ink-muted">{label}</p>
      </div>
    </div>
  );
}
