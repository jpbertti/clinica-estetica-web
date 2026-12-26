import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { Check, CheckCircle2, Clock, MoreVertical, User, UserX, XCircle, ChevronRight } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import type { AppointmentModel, AppointmentStatus } from '@/types/models';
import { Modal } from '@/components/dialogs/Modal';
import { dataHoraBR } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { EmptyState } from '@/components/common/EmptyState';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { DialogosAgenda } from '@/features/agenda/DialogosAgenda';
import { useAcoesAgenda } from '@/features/agenda/useAcoesAgenda';
import { ehDiaFuturo } from '@/features/agenda/diaFuturo';
import { consultaPendentes } from '@/features/painel/consultas';

const VazioAgenda = iconeSistema('vazio-agenda');
const CalendarioHorario = iconeSistema('calendario-horario');
const Calendario = iconeSistema('calendario');

const EMPTY: AppointmentModel[] = [];
const MENU_WIDTH = 208; // w-52

type MenuState = { id: string; top: number; left: number; up: boolean } | null;

/**
 * Card do Dashboard com os agendamentos pendentes — no mesmo estilo dos demais
 * cards de estatística. Ao clicar, abre um modal com a lista e um menu (kebab)
 * para trocar o status de cada um (espelha o menu da tela de Agendamentos).
 */
export function PendingAppointmentsCard({
  profissionalId,
  agendaPath = '/admin/agendamentos',
  variant = 'tile',
}: {
  /** `row`: aviso em linha que só aparece quando há pendentes. */
  variant?: 'tile' | 'row';
  /** Quando informado, lista só os pendentes deste profissional. */
  profissionalId?: string;
  /** Rota da agenda usada no item "abrir agenda". */
  agendaPath?: string;
} = {}) {
  const t = useT();
  const navigate = useNavigate();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const userTipo = useAuth((s) => s.userTipo);

  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<MenuState>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: pendentes = EMPTY, refetch } = useQuery({ ...DE_APOIO, ...consultaPendentes(clinicaAtivaId ?? '', profissionalId), enabled: !!clinicaAtivaId });

  const total = pendentes.length;
  // Quando há pendentes, o card inteiro fica em cor de destaque (âmbar) para
  // chamar a atenção do admin; sem pendentes, fica igual aos demais cards.
  const alert = total > 0;

  const toggleMenu = (id: string, e: React.MouseEvent<HTMLButtonElement>) => {
    if (menu?.id === id) {
      setMenu(null);
      return;
    }
    // Posiciona o menu via fixed (portal) para não ser cortado pelo scroll do modal.
    const r = e.currentTarget.getBoundingClientRect();
    const up = r.top > window.innerHeight - r.bottom; // abre para cima se houver mais espaço acima
    setMenu({
      id,
      left: Math.max(8, r.right - MENU_WIDTH),
      top: up ? r.top : r.bottom,
      up,
    });
  };

  // As mesmas ações da agenda: pagamento ao concluir, aviso da cliente e a regra do dia (T-27).
  const escopo = profissionalId ? 'profissional' : 'admin';
  const recarregar = async () => {
    await refetch();
  };
  const acoes = useAcoesAgenda({ escopo, clinicaId: clinicaAtivaId, userId, userTipo, recarregar });
  const change = async (appt: AppointmentModel, status: AppointmentStatus) => {
    setBusyId(appt.id);
    setMenu(null);
    try {
      await acoes.mudarStatus(appt, status);
    } finally {
      setBusyId(null);
    }
  };
  const doMenu = menu ? pendentes.find((a) => a.id === menu.id) : undefined;

  return (
    <>
      {variant === 'row' ? (
        // Aviso em linha (Painel do admin): só aparece quando há pendentes.
        alert && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="anim-pop flex w-full items-center gap-3 rounded-2xl bg-status-warning-light p-4 text-left shadow-card ring-1 ring-status-warning/30 transition hover:brightness-[.98]"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-status-warning/10 text-status-warning">
              <CalendarioHorario className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-status-warning">
                {t(total === 1 ? 'painel.pending.rowOne' : 'painel.pending.rowMany', { n: total })}
              </span>
              <span className="block text-xs text-ink-muted">{t('painel.pending.rowHint')}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-status-warning" />
          </button>
        )
      ) : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'rounded-2xl p-4 text-left shadow-card transition',
          alert
            ? 'bg-status-warning-light ring-1 ring-status-warning/30 hover:brightness-[.98]'
            : 'bg-bg-card hover:bg-bg'
        )}
      >
        <div className="mb-2 flex items-center justify-between">
          <span
            className={cn(
              'text-xs font-semibold',
              alert ? 'text-status-warning' : 'text-ink-muted'
            )}
          >
            {t('painel.pending.title')}
          </span>
          <span className={cn('shrink-0', alert ? 'text-status-warning' : 'text-primary')}>
            <CalendarioHorario className="h-5 w-5" />
          </span>
        </div>
        <p
          className={cn(
            'num text-2xl font-bold leading-tight',
            alert ? 'text-status-warning' : 'text-primary'
          )}
        >
          {total}
        </p>
      </button>
      )}

      <Modal
        open={open}
        onClose={() => { setOpen(false); setMenu(null); }}
        title={t('painel.pending.title')}
        subtitle={t('painel.pending.subtitle')}
        icon={<CalendarioHorario />}
        size="lg"
        disableBackdropClose
      >
        {total === 0 ? (
          <EmptyState variant="compact" icon={<VazioAgenda />} title={t('painel.pending.empty')} />
        ) : (
          <ul className="max-h-[60dvh] space-y-2 overflow-y-auto">
            {pendentes.map((a) => (
              <li
                key={a.id}
                className="flex items-start gap-3 rounded-xl border border-divider p-3"
              >
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-soft-green text-primary">
                  <Calendario className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-primary">
                    {a.clienteNome ?? t('comum.cliente')}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {a.servicoNome ?? t('comum.servico')}
                    {a.profissionalNome ? ` · ${a.profissionalNome}` : ''}
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-accent">
                    <Clock className="h-3 w-3" />
                    {dataHoraBR(a.dataHora)}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busyId === a.id}
                  onClick={(e) => toggleMenu(a.id, e)}
                  className="shrink-0 rounded-full p-1.5 text-ink-muted hover:bg-bg disabled:opacity-50"
                  aria-label={t('comum.acoes')}
                >
                  <MoreVertical className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* Menu de ações — portal acima do modal (z-[60]) e nunca cortado pelo scroll */}
      {menu && doMenu && createPortal(
        <>
          <div role="presentation" className="fixed inset-0 z-[55]" onClick={() => setMenu(null)} />
          <div
            className="fixed z-[60] w-52 overflow-hidden rounded-lg border border-divider bg-bg-card py-1 shadow-elev"
            style={{
              left: menu.left,
              top: menu.top,
              ...(menu.up ? { transform: 'translateY(-100%)' } : null),
            }}
          >
            <MenuItem icon={<CheckCircle2 className="h-4 w-4 text-status-success" />} onClick={() => change(doMenu, 'confirmado')}>
              {t('painel.pending.confirm')}
            </MenuItem>
            {!ehDiaFuturo(doMenu.dataHora) && (
              <>
                <MenuItem icon={<Check className="h-4 w-4 text-primary" />} onClick={() => change(doMenu, 'concluido')}>
                  {t('painel.pending.complete')}
                </MenuItem>
                <MenuItem icon={<UserX className="h-4 w-4 text-status-warning" />} onClick={() => change(doMenu, 'no_show')}>
                  {t('painel.pending.noShow')}
                </MenuItem>
              </>
            )}
            <MenuItem icon={<XCircle className="h-4 w-4 text-status-error" />} onClick={() => change(doMenu, 'cancelado')}>
              {t('comum.cancelar')}
            </MenuItem>
            <div className="my-1 border-t border-divider" />
            <MenuItem
              icon={<User className="h-4 w-4 text-accent" />}
              onClick={() => { setMenu(null); setOpen(false); navigate(agendaPath); }}
            >
              {t('painel.pending.openAgenda')}
            </MenuItem>
          </div>
        </>,
        document.body,
      )}
      <DialogosAgenda escopo={escopo} userId={userId} acoes={acoes} recarregar={recarregar} />
    </>
  );
}

function MenuItem({
  icon,
  children,
  onClick,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-bg"
    >
      {icon}
      {children}
    </button>
  );
}
