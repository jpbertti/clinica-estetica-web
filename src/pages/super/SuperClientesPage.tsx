import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { ChevronRight, Mail, Phone } from 'lucide-react';
import { superAdminRepo } from '@/repositories/superAdmin';
import type { SuperAdminClienteRow } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/common/Avatar';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { linkWhatsApp } from '@/features/mensalidades/mensalidades';
import { moeda, dataBR, mascaraTelefone, mascaraCpf } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioClientes = iconeSistema('vazio-clientes');

type Filtro = 'todos' | 'ativos' | 'inativos';

export default function SuperClientesPage() {
  const t = useT();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [aberto, setAberto] = useState<SuperAdminClienteRow | null>(null);

  const { data: list = [], isLoading, isError, refetch } = useQuery({
    ...DE_APOIO,
    queryKey: ['super', 'clientes'],
    queryFn: () => superAdminRepo.listClientes(),
  });

  const ativos = list.filter((c) => c.ativo).length;
  const contagem: Record<Filtro, number> = { todos: list.length, ativos, inativos: list.length - ativos };

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const digitos = q.replace(/\D/g, '');
    return list
      .filter((c) => (filtro === 'ativos' ? c.ativo : filtro === 'inativos' ? !c.ativo : true))
      .filter((c) => {
        if (!q) return true;
        if ([c.nome, c.email].some((v) => (v ?? '').toLowerCase().includes(q))) return true;
        return !!digitos && [c.telefone, c.cpf].some((v) => (v ?? '').replace(/\D/g, '').includes(digitos));
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [list, busca, filtro]);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title={t('superClientes.title')} subtitle={t(list.length === 1 ? 'superClientes.subtitleOne' : 'superClientes.subtitle', { count: list.length })} />

      {isLoading ? (
        <Loading variant="lista" />
      ) : isError ? (
        <EmptyState
          title={t('superClinicas.loadError')}
          action={<button type="button" className="btn-outline" onClick={() => refetch()}>{t('comum.tryAgain')}</button>}
        />
      ) : list.length === 0 ? (
        <EmptyState icon={<VazioClientes />} title={t('superClientes.empty')} />
      ) : (
        <>
          <div className="mb-6 flex flex-col gap-4">
            <CampoBusca
              placeholder={t('superClientes.search')}
              aria-label={t('superClientes.search')}
              value={busca}
              onChange={setBusca}
            />
            <GrupoDeslizante valor={filtro} role="radiogroup" aria-label={t('superClientes.filterLabel')} className="flex flex-wrap gap-2">
              {(['todos', 'ativos', 'inativos'] as const).map((f) => (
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
                  <span className="relative">{t(`superClientes.f.${f}`)} <span className="num">{contagem[f]}</span></span>
                </button>
              ))}
            </GrupoDeslizante>
          </div>

          {visiveis.length === 0 ? (
            <EmptyState icon={<VazioClientes />} variant="compact" title={t('superClientes.noResults')} />
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {visiveis.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setAberto(c)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg"
                  >
                    <span className={cn('shrink-0', !c.ativo && 'opacity-60')}>
                      <Avatar src={c.avatarUrl} name={c.nome} size={44} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={cn('font-display text-lg font-bold leading-snug text-primary', !c.ativo && 'opacity-60')}>{c.nome}</span>
                        {!c.ativo && <Badge tone="neutral">{t('superClientes.inactive')}</Badge>}
                      </span>
                      <span className="block truncate text-sm text-ink-muted">{c.email}</span>
                      <span className="block truncate text-sm text-ink-muted">
                        {t(c.totalAgendamentos === 1 ? 'superClientes.rowUsageOne' : 'superClientes.rowUsage', { n: c.totalAgendamentos })}
                        {c.ultimoAgendamento ? ` · ${t('superClientes.rowLast', { data: dataBR(c.ultimoAgendamento) })}` : ''}
                      </span>
                    </span>
                    {c.totalGasto > 0 && <span className="num shrink-0 font-semibold text-ink">{moeda(c.totalGasto)}</span>}
                    <ChevronRight className="h-5 w-5 shrink-0 text-accent" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <ClienteModal cliente={aberto} onClose={() => setAberto(null)} />
    </div>
  );
}

function ClienteModal({ cliente: c, onClose }: { cliente: SuperAdminClienteRow | null; onClose: () => void }) {
  const t = useT();
  if (!c) return null;
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={c.nome}
      subtitle={c.ativo ? t('superClientes.since', { data: dataBR(c.criadoEm) }) : t('superClientes.inactive')}
      footer={
        <div className="grid grid-cols-1">
          <Button variant="cancel" onClick={onClose}>{t('comum.fechar')}</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <section>
          <p className="eyebrow">{t('superClientes.eyebrowContact')}</p>
          <h3 className="mb-3 font-display text-lg font-bold text-primary">{t('superClientes.contactTitle')}</h3>
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl border border-divider">
            <Linha icone={<Phone className="h-5 w-5" />} rotulo={t('superClientes.phone')} valor={c.telefone ? mascaraTelefone(c.telefone) : t('superClientes.none')}>
              {c.telefone && (
                <>
                  <Acao href={linkWhatsApp(c.telefone)} externo rotulo={t('mensalidades.d.openWa')} icone={<WhatsAppIcon className="h-5 w-5" />} />
                  <Acao href={`tel:${c.telefone.replace(/\D/g, '')}`} rotulo={t('mensalidades.d.call')} icone={<Phone className="h-5 w-5" />} />
                </>
              )}
            </Linha>
            <Linha icone={<Mail className="h-5 w-5" />} rotulo={t('superClientes.email')} valor={c.email} umaLinha>
              <Acao href={`mailto:${c.email}`} rotulo={t('mensalidades.d.send')} icone={<Mail className="h-5 w-5" />} />
            </Linha>
          </ul>
        </section>

        <section>
          <p className="eyebrow">{t('superClientes.eyebrowAccount')}</p>
          <h3 className="mb-3 font-display text-lg font-bold text-primary">{t('superClientes.accountTitle')}</h3>
          <dl className="grid grid-cols-2 gap-4 rounded-2xl border border-divider p-4">
            <Info label={t('superClientes.cpf')} value={c.cpf ? mascaraCpf(c.cpf) : t('superClientes.none')} />
            <Info label={t('superClientes.registered')} value={dataBR(c.criadoEm)} />
            <Info label={t('superClientes.lastLogin')} value={c.ultimoLogin ? dataBR(c.ultimoLogin) : t('superClientes.never')} />
          </dl>
        </section>

        <section>
          <p className="eyebrow">{t('superClientes.eyebrowUsage')}</p>
          <h3 className="mb-3 font-display text-lg font-bold text-primary">{t('superClientes.usageTitle')}</h3>
          <dl className="grid grid-cols-2 gap-4 rounded-2xl border border-divider p-4">
            <Info label={t('superClientes.appointments')} value={String(c.totalAgendamentos)} num />
            <Info label={t('superClientes.clinics')} value={String(c.clinicasDistintas)} num />
            <Info label={t('superClientes.totalSpent')} value={moeda(c.totalGasto)} num />
            <Info label={t('superClientes.lastAppointment')} value={c.ultimoAgendamento ? dataBR(c.ultimoAgendamento) : t('superClientes.none')} />
          </dl>
        </section>
      </div>
    </Modal>
  );
}

function Info({ label, value, num }: { label: string; value: string; num?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className={cn('break-words text-ink', num && 'num font-semibold')}>{value}</dd>
    </div>
  );
}

function Linha({ icone, rotulo, valor, umaLinha, children }: { icone: ReactNode; rotulo: string; valor: string; umaLinha?: boolean; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-soft-green text-primary" aria-hidden>{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink-muted">{rotulo}</span>
        <span className={cn('block text-ink', umaLinha ? 'truncate' : 'break-words')} title={umaLinha ? valor : undefined}>{valor}</span>
      </span>
      {children && <span className="flex shrink-0 items-center gap-1">{children}</span>}
    </li>
  );
}

function Acao({ href, rotulo, icone, externo }: { href: string; rotulo: string; icone: ReactNode; externo?: boolean }) {
  return (
    <a href={href} className="icon-btn text-accent" aria-label={rotulo} title={rotulo} {...(externo ? { target: '_blank', rel: 'noreferrer' } : {})}>
      {icone}
    </a>
  );
}
