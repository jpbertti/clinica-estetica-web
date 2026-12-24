import { useEffect, useRef, useState } from 'react';
import { Check, UserX } from 'lucide-react';
import { clientsRepo } from '@/repositories';
import type { ProfileModel } from '@/types/models';
import { Modal } from '@/components/dialogs/Modal';
import { Avatar } from '@/components/common/Avatar';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { EmptyState } from '@/components/common/EmptyState';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioClientes = iconeSistema('vazio-clientes');

interface Props {
  open: boolean;
  clinicaId: string | null;
  /** Id do cliente atualmente selecionado (para destacar). */
  selectedId?: string | null;
  /** Mostra a opção "Sem cliente" para limpar a seleção. */
  allowClear?: boolean;
  onClose: () => void;
  onSelect: (client: ProfileModel | null) => void;
}

/** Modal de seleção de cliente com busca por nome, telefone ou e-mail. */
export function ClientPickerModal({ open, clinicaId, selectedId, allowClear = true, onClose, onSelect }: Props) {
  const t = useT();
  const [search, setSearch] = useState('');
  const [clients, setClients] = useState<ProfileModel[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !clinicaId) return;
    let cancel = false;
    setLoading(true);
    const handle = setTimeout(() => {
      clientsRepo
        .list(search.trim() || undefined, clinicaId)
        .then((list) => { if (!cancel) setClients(list); })
        .catch(() => { if (!cancel) setClients([]); })
        .finally(() => { if (!cancel) setLoading(false); });
    }, 250);
    return () => { cancel = true; clearTimeout(handle); };
  }, [open, search, clinicaId]);

  // Limpa a busca ao reabrir.
  const prevOpen = useRef(false);
  useEffect(() => {
    if (open && !prevOpen.current) setSearch('');
    prevOpen.current = open;
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} title={t('seletorCliente.title')} subtitle={t('seletorCliente.subtitle')} size="lg">
      <div className="space-y-3">
        <CampoBusca
          placeholder={t('seletorCliente.placeholder')}
          value={search}
          onChange={setSearch}
          autoFocus
        />

        {allowClear && (
          <button type="button"
            onClick={() => { onSelect(null); onClose(); }}
            className={cn(
              'flex w-full items-center gap-3 rounded-2xl border bg-bg-card px-4 py-3 text-left transition',
              !selectedId ? 'border-accent bg-accent/5' : 'border-transparent hover:bg-bg'
            )}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-bg text-ink-muted">
              <UserX className="h-5 w-5" />
            </span>
            <span className="flex-1 font-semibold text-ink">{t('seletorCliente.noClient')}</span>
            {!selectedId && <Check className="h-5 w-5 text-status-success" />}
          </button>
        )}

        <div className="fade-y max-h-[50dvh] space-y-2 overflow-y-auto">
          {loading ? (
            <p className="py-8 text-center text-sm text-ink-muted">{t('seletorCliente.loading')}</p>
          ) : clients.length === 0 ? (
            <EmptyState variant="compact" icon={<VazioClientes />} title={t('seletorCliente.empty')} />
          ) : (
            clients.map((c) => (
              <button type="button"
                key={c.id}
                onClick={() => { onSelect(c); onClose(); }}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl border bg-bg-card px-4 py-3 text-left transition',
                  selectedId === c.id ? 'border-accent bg-accent/5' : 'border-transparent hover:bg-bg'
                )}
              >
                <Avatar src={c.avatarUrl} name={c.nomeCompleto} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-base font-bold text-primary">{c.nomeCompleto}</p>
                  <p className="truncate text-xs text-ink-muted">
                    {[c.telefone, c.email].filter(Boolean).join(' · ') || t('comum.semContato')}
                  </p>
                </div>
                {selectedId === c.id && <Check className="h-5 w-5 shrink-0 text-status-success" />}
              </button>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
