import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, BellOff, ChevronDown, LogOut } from 'lucide-react';
import { Avatar } from '@/components/common/Avatar';
import { useAuth } from '@/stores/auth';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import type { NavItem } from './types';
import { VIDRO_CELULAR } from './vidro';

/**
 * Foto (ou as iniciais) do usuário no canto do topo, numa pílula cinza com a
 * setinha, sem o nome (DESIGN.md › Navegação). Abre um menu curto com
 * os atalhos da conta e "Sair", igual para todos os perfis. É o jeito de sair no
 * celular, onde não há menu lateral. Onde o aparelho aceita push, tem a chave
 * dos avisos deste aparelho (escopo do push, 22/12/2026).
 */
export function AccountMenu({ items, onSair }: { items: NavItem[]; onSair: () => void }) {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { userNome, userEmail, userAvatarUrl } = useAuth();
  const [aberto, setAberto] = useState(false);
  const push = usePushNotifications();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setAberto(false), [pathname]);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  return (
    <div className="relative" ref={ref}>
      <button type="button"
        onClick={() => setAberto((v) => !v)}
        className={cn('flex h-9 items-center gap-1 rounded-full bg-bg pl-1 pr-2 transition-colors hover:bg-divider max-md:h-10 max-md:pl-1.5', VIDRO_CELULAR)}
        aria-haspopup="menu"
        aria-expanded={aberto}
      >
        <span className="sr-only">{t('navegacao.contaMenu')}</span>
        <span aria-hidden className="inline-flex">
          <Avatar src={userAvatarUrl} name={userNome} size={28} duasLetras className="bg-ink-muted text-white" />
        </span>
        <ChevronDown className={cn('h-4 w-4 text-ink-muted transition-transform duration-fast', aberto && 'rotate-180')} />
      </button>

      {aberto && (
        <div role="menu" className="anim-fade absolute right-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-xl border border-divider bg-bg-card py-1 shadow-elev">
          <div className="border-b border-divider px-4 py-3">
            <div className="truncate text-sm font-semibold text-ink">{userNome}</div>
            {userEmail && <div className="truncate text-xs text-ink-muted">{userEmail}</div>}
          </div>
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <button type="button"
                key={it.to}
                role="menuitem"
                onClick={() => navigate(it.to)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-ink transition-colors hover:bg-bg"
              >
                <Icon className="h-4 w-4 text-ink-muted" />
                {t(it.label)}
              </button>
            );
          })}
          {push.available && (
            <button type="button"
              role="menuitem"
              onClick={() => void push.toggle()}
              disabled={push.busy}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-ink transition-colors hover:bg-bg disabled:opacity-60"
            >
              {push.enabled ? <BellOff className="h-4 w-4 text-ink-muted" /> : <Bell className="h-4 w-4 text-ink-muted" />}
              {t(push.enabled ? 'avisosCelular.menuDesligar' : 'avisosCelular.menuLigar')}
            </button>
          )}
          <div className="my-1 border-t border-divider" />
          <button type="button"
            role="menuitem"
            onClick={() => { setAberto(false); onSair(); }}
            className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-status-error transition-colors hover:bg-status-error-light"
          >
            <LogOut className="h-4 w-4" />
            {t('comum.sair')}
          </button>
        </div>
      )}
    </div>
  );
}
