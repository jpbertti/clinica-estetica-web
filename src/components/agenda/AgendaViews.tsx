/**
 * Componentes de visualização da agenda compartilhados entre admin e profissional.
 * Mantém um único ponto de verdade pra: lista, grid (timeline), monthly view,
 * action menu e badge de status — ambas as páginas só diferem no carregamento
 * de dados e no escopo de ações.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarCheck,
  CalendarClock,
  CalendarX,
  Clock,
  DollarSign,
  HeartPulse,
  Lock,
  MoreVertical,
  NotebookPen,
  Printer,
  RefreshCcw,
  Utensils,
  XCircle,
} from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import type { AppointmentModel } from '@/types/models';
import { temDevolucaoPendente } from '@/features/agenda/confirmacoes';
import { seloAgendamento } from '@/utils/seloPagamento';
import {
  GRID_START_HOUR,
  GRID_END_HOUR,
  professionalColor,
  placeAppointments,
  computeHourHeight,
  ehCancelado,
  faixaDeHoras,
  lunchSlotOf,
  type LunchTime,
  type AgendaBlock,
  type PlacedCard,
  type ProfTone,
  type ProfColumn,
} from '@/components/agenda/gridLayout';
export type { LunchTime, AgendaBlock } from '@/components/agenda/gridLayout';
import { Card } from '@/components/ui/Card';
import { Avatar } from '@/components/common/Avatar';
import { cn } from '@/lib/cn';
import { capitalizar, moeda, horaMin } from '@/utils/format';
import { getPaymentInfo } from '@/utils/formaPagamento';
import { useT, useI18n } from '@/i18n';
import { useAuth } from '@/stores/auth';
import { CLASSES_TOM, tomStatusAgendamento } from '@/utils/statusAgendamento';
import { situacaoPresenca } from '@/features/confirmacao/confirmacao';
import { posicaoDoMenu, type PosicaoMenu } from './posicaoMenu';

const ReagendarMenu = iconeSistema('calendario-reagendamento', { tamanho: 'menu' });
const TrocarProfissionalMenu = iconeSistema('profissional-troca', { tamanho: 'menu' });
const DinheiroMenu = iconeSistema('dinheiro', { tamanho: 'menu' });
const CopiarLinkMenu = iconeSistema('copiar-link', { tamanho: 'menu' });
const FichaMenu = iconeSistema('ficha-anamnese', { tamanho: 'menu' });
const TermoMenu = iconeSistema('termo-consentimento', { tamanho: 'menu' });
const FotosAntesDepoisMenu = iconeSistema('antes-depois-fotos', { tamanho: 'menu' });
const EvolucaoMenu = iconeSistema('minha-evolucao', { tamanho: 'menu' });
const NfeMenu = iconeSistema('nfe', { tamanho: 'menu' });
const UsuarioMenu = iconeSistema('user', { tamanho: 'menu' });

export const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
export const DIAS_LONG = [
  'Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira',
  'Quinta-feira', 'Sexta-feira', 'Sábado',
];
export const DIAS_SHORT = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

export type ActionId =
  | 'concluido'
  | 'confirmado'
  | 'cancelado'
  | 'no_show'
  | 'pagar'
  | 'pendente'
  | 'alterar'
  | 'trocar_profissional'
  | 'nao_pago'
  | 'registrar_devolucao'
  | 'alterar_status_concluido'
  | 'ver_cliente'
  | 'nova_ficha'
  | 'coletar_termo'
  | 'nova_foto'
  | 'evolucao'
  | 'orientacoes'
  | 'imprimir_recibo'
  | 'link_pagamento'
  | 'nfse';

/** `curto`: na grade o cartão do cancelado é baixo; a devolução vai sem o status, para o nome caber. */
export function StatusBadge({ appt, curto }: { appt: AppointmentModel; curto?: boolean }) {
  const t = useT();
  const pi = getPaymentInfo(appt);
  const statusLabel = t(`status.${appt.status}`);
  const comStatus = (texto: string) => (curto ? texto : `${texto} – ${statusLabel}`);
  const label =
    appt.status === 'no_show'
      ? t('agendaVisao.noShow')
      : appt.reembolsoPendente
        ? comStatus(t('agendaVisao.refundPending'))
      : appt.reembolsadoEm
        ? comStatus(t('agendaVisao.refunded'))
      : pi.isPaid
        ? `${t('agendaVisao.paid')} – ${statusLabel}`
        : pi.isSinal
          ? `${t('agendaVisao.deposit')} – ${statusLabel}`
          : statusLabel;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold',
        appt.reembolsoPendente ? CLASSES_TOM.error : CLASSES_TOM[tomStatusAgendamento(appt.status)]
      )}
      title={appt.reembolsoPendente ? t('agendaVisao.refundPendingHint') : undefined}
    >
      {label}
    </span>
  );
}

/** Concluído sem evolução (item 11.3): aviso, não obrigatório. */
export function SeloEvolucaoPendente({ appt, compacto }: { appt: AppointmentModel; compacto?: boolean }) {
  const t = useT();
  if (!appt.evolucaoPendente) return null;
  const nome = t('agendaVisao.evolucaoPendente');
  // No cartão da grade o texto quebrava em duas linhas e empurrava o nome do serviço para fora.
  return (
    <span
      title={compacto ? nome : undefined}
      className={cn(
        'inline-flex items-center gap-1 rounded-full text-xs font-bold',
        compacto ? 'p-1' : 'px-2 py-0.5',
        CLASSES_TOM.warning
      )}
    >
      <NotebookPen className="h-3 w-3" aria-hidden="true" />
      <span className={compacto ? 'sr-only' : undefined}>{nome}</span>
    </span>
  );
}

/** Cliente com faltas (item 13.2): só o aviso; a regra fica na política. */
export function SeloFaltas({ appt, compacto }: { appt: AppointmentModel; compacto?: boolean }) {
  const t = useT();
  const n = appt.faltasCliente ?? 0;
  if (n <= 0 || ehCancelado(appt)) return null;
  const nome = t(n === 1 ? 'faltas.seloAgendaUma' : 'faltas.seloAgendaN', { n });
  return (
    <span
      title={compacto ? nome : undefined}
      className={cn(
        'inline-flex items-center gap-1 rounded-full text-xs font-bold',
        compacto ? 'px-1.5 py-0.5' : 'px-2 py-0.5',
        CLASSES_TOM.error
      )}
    >
      <CalendarX className="h-3 w-3" aria-hidden="true" />
      {compacto ? (
        <>
          <span aria-hidden="true" className="num">{n}</span>
          <span className="sr-only">{nome}</span>
        </>
      ) : (
        <span>{nome}</span>
      )}
    </span>
  );
}

/**
 * Confirmação inteligente (item 13.6): "Confirmou" quando a presença foi
 * confirmada; "Sem resposta" depois do aviso à clínica.
 */
export function SeloPresenca({ appt, compacto }: { appt: AppointmentModel; compacto?: boolean }) {
  const t = useT();
  const situacao = situacaoPresenca(appt);
  if (!situacao) return null;
  const confirmou = situacao === 'confirmou';
  const nome = t(confirmou ? 'presenca.seloConfirmou' : 'presenca.seloSemResposta');
  const Icone = confirmou ? CalendarCheck : CalendarClock;
  return (
    <span
      title={compacto ? nome : undefined}
      className={cn(
        'inline-flex items-center gap-1 rounded-full text-xs font-bold',
        compacto ? 'p-1' : 'px-2 py-0.5',
        CLASSES_TOM[confirmou ? 'success' : 'warning']
      )}
    >
      <Icone className="h-3 w-3" aria-hidden="true" />
      <span className={compacto ? 'sr-only' : undefined}>{nome}</span>
    </span>
  );
}

export function ActionMenu({
  appt,
  onAction,
  activeCaixaId,
}: {
  appt: AppointmentModel;
  onAction: (a: ActionId) => void;
  activeCaixaId: string | null;
}) {
  const t = useT();
  const podeFinanceiro = useAuth((s) => s.hasPermissao)('financeiro');
  const podeCaixa = useAuth((s) => s.hasPermissao)('caixa');
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<PosicaoMenu | null>(null);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (!r) return;
      setPos(posicaoDoMenu(r, { largura: window.innerWidth, altura: window.innerHeight }));
    };
    update();
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);

  const status = appt.status;
  // Pago online: só o servidor mexe (estorno pelo Asaas); a equipe não edita nem desmarca.
  // Sessão de pacote: o pagamento é do pacote. Sem a permissão Caixa, nada de pagamento (T-10).
  const isEditablePayment =
    podeCaixa &&
    !!appt.caixaId &&
    appt.caixaId === activeCaixaId &&
    !appt.pacoteContratadoId &&
    seloAgendamento(appt)?.tipo !== 'online';

  const handle = (a: ActionId) => {
    setOpen(false);
    onAction(a);
  };

  return (
    <>
      <button type="button"
        ref={btnRef}
        onClick={() => setOpen((v) => !v)}
        className="rounded-full p-1.5 text-ink-muted hover:bg-bg"
        aria-label={t('agendaVisao.actions')}
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {open && pos && createPortal(
        <div
          ref={menuRef}
          style={{ top: pos.top, bottom: pos.bottom, right: pos.right, maxHeight: pos.maxAltura }}
          // Acima de modais, barras e do aviso de cookies (z-[60]); só o guia fica por cima.
          className="fixed z-[65] w-56 overflow-y-auto rounded-lg border border-divider bg-bg-card py-1 shadow-elev"
        >
          {/* Todas as mudanças de status ficam dentro de "Alterar status". Devolvido não volta (T-39). */}
          {!appt.reembolsadoEm && (
            <MenuItem icon={<RefreshCcw className="h-4 w-4 text-accent" />} onClick={() => handle('alterar_status_concluido')}>
              {t('agenda.changeStatus')}
            </MenuItem>
          )}
          {podeCaixa && temDevolucaoPendente(appt) && (
            <MenuItem icon={<DinheiroMenu className="h-4 w-4 text-primary" />} onClick={() => handle('registrar_devolucao')}>
              {t('agenda.devolucaoAcao')}
            </MenuItem>
          )}
          {/* Reagendar/Trocar profissional fora do submenu — bloqueados quando concluído. */}
          {status !== 'concluido' && !appt.reembolsadoEm && (
            <>
              <MenuItem icon={<ReagendarMenu className="h-4 w-4" />} onClick={() => handle('alterar')}>
                {t('agendaVisao.reschedule')}
              </MenuItem>
              <MenuItem icon={<TrocarProfissionalMenu className="h-4 w-4" />} onClick={() => handle('trocar_profissional')}>
                {t('agendaVisao.switchProf')}
              </MenuItem>
            </>
          )}
          {!appt.pago && (podeCaixa || podeFinanceiro) && status !== 'cancelado' && status !== 'no_show' && (
            <>
              <div className="my-1 border-t border-divider" />
              {podeCaixa && (
                <MenuItem icon={<DinheiroMenu className="h-4 w-4 text-primary" />} onClick={() => handle('pagar')}>
                  {t('agendaVisao.addPayment')}
                </MenuItem>
              )}
              {/* Link de pagamento: cobra o que falta pelo Pix ou cartão (14.3); sessão de pacote fica de fora. */}
              {podeFinanceiro && !appt.pacoteContratadoId && (
                <MenuItem icon={<CopiarLinkMenu className="h-4 w-4 text-primary" />} onClick={() => handle('link_pagamento')}>
                  {t('agendaVisao.linkPagamento')}
                </MenuItem>
              )}
            </>
          )}
          {appt.pago && isEditablePayment && (
            <>
              <div className="my-1 border-t border-divider" />
              <MenuItem icon={<DollarSign className="h-4 w-4 text-accent" />} onClick={() => handle('pagar')}>
                {t('agendaVisao.editPayment')}
              </MenuItem>
              <MenuItem icon={<XCircle className="h-4 w-4 text-status-error" />} onClick={() => handle('nao_pago')}>
                {t('agendaVisao.unpaidDelete')}
              </MenuItem>
            </>
          )}
          <div className="my-1 border-t border-divider" />
          <MenuItem icon={<FichaMenu className="h-4 w-4 text-primary" />} onClick={() => handle('nova_ficha')}>
            {t('agendaVisao.newRecord')}
          </MenuItem>
          <MenuItem icon={<TermoMenu className="h-4 w-4 text-primary" />} onClick={() => handle('coletar_termo')}>
            {t('agendaVisao.collectTerm')}
          </MenuItem>
          <MenuItem icon={<FotosAntesDepoisMenu className="h-4 w-4 text-primary" />} onClick={() => handle('nova_foto')}>
            {t('agendaVisao.beforeAfter')}
          </MenuItem>
          {status !== 'cancelado' && status !== 'no_show' && (
            <MenuItem icon={<EvolucaoMenu className="h-4 w-4 text-primary" />} onClick={() => handle('evolucao')}>
              {t('agendaVisao.evolucao')}
            </MenuItem>
          )}
          {status === 'concluido' && (
            <MenuItem icon={<HeartPulse className="h-4 w-4 text-primary" />} onClick={() => handle('orientacoes')}>
              {t('orientacoes.agendaAcao')}
            </MenuItem>
          )}
          {(appt.pago || podeFinanceiro) && <div className="my-1 border-t border-divider" />}
          {appt.pago && (
            <MenuItem icon={<Printer className="h-4 w-4 text-primary" />} onClick={() => handle('imprimir_recibo')}>
              {t('agendaVisao.printReceipt')}
            </MenuItem>
          )}
          {podeFinanceiro && (
            <MenuItem icon={<NfeMenu className="h-4 w-4 text-primary" />} onClick={() => handle('nfse')}>
              {t('agendaVisao.nfse')}
            </MenuItem>
          )}
          <div className="my-1 border-t border-divider" />
          <MenuItem icon={<UsuarioMenu className="h-4 w-4" />} onClick={() => handle('ver_cliente')}>
            {t('agendaVisao.viewClient')}
          </MenuItem>
        </div>,
        document.body,
      )}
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

export function AppointmentRow({
  appt,
  onAction,
  activeCaixaId,
  compact,
  showProfessional,
}: {
  appt: AppointmentModel;
  onAction: (a: ActionId) => void;
  activeCaixaId: string | null;
  compact?: boolean;
  /** Se true, exibe nome do profissional abaixo do cliente (usado no admin). */
  showProfessional?: boolean;
}) {
  const t = useT();
  const date = new Date(appt.dataHora);
  const duration = appt.servicoDuracao ?? 60;
  const endDate = new Date(date.getTime() + duration * 60_000);
  return (
    <div className={cn('flex items-center gap-3 md:gap-4', compact && 'gap-2')}>
      <div className="flex shrink-0 flex-col items-center">
        <span className="num text-base font-semibold text-ink md:text-lg">{horaMin(date)}</span>
        <span className="num text-xs text-ink-muted">{horaMin(endDate)}</span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <StatusBadge appt={appt} />
          <SeloEvolucaoPendente appt={appt} />
          <SeloFaltas appt={appt} />
          <SeloPresenca appt={appt} />
          {appt.pacoteNome && (
            <span className="rounded-md bg-soft-gold px-2 py-0.5 text-xs font-bold text-accent">
              {appt.pacoteNome}
              {appt.sessaoNumero ? ` · ${t('agendaVisao.session')} ${appt.sessaoNumero}` : ''}
            </span>
          )}
        </div>
        <p className="truncate text-base font-semibold text-primary">
          {appt.servicoNome ?? t('comum.servico')}
        </p>
        <p className="truncate text-sm text-ink">{appt.clienteNome ?? t('comum.cliente')}</p>
        {showProfessional && appt.profissionalNome && (
          <p className="truncate text-sm text-ink-muted">
            {t('agendaVisao.with')} {appt.profissionalNome}
          </p>
        )}
        {appt.motivoCancelamento && (
          <p className="text-sm text-ink-muted">{t('agendaVisao.motivoCancelamento', { motivo: appt.motivoCancelamento })}</p>
        )}
        {!compact && appt.valorTotal != null && (
          <p className="num mt-1 text-sm text-ink">{moeda(appt.valorTotal)}</p>
        )}
      </div>
      <ActionMenu appt={appt} onAction={onAction} activeCaixaId={activeCaixaId} />
    </div>
  );
}

export function MonthlyView({
  grouped,
  onAction,
  activeCaixaId,
  showProfessional,
}: {
  grouped: [string, AppointmentModel[]][];
  onAction: (a: ActionId, appt: AppointmentModel) => void;
  activeCaixaId: string | null;
  showProfessional?: boolean;
}) {
  const lang = useI18n((s) => s.lang);
  return (
    <div className="space-y-6">
      {grouped.map(([key, list]) => {
        const [y, m, d] = key.split('-').map((n) => parseInt(n, 10));
        const date = new Date(y, m - 1, d);
        // "Qui, 26 de nov": o mês e o ano já estão no topo da tela.
        const header = capitalizar(
          new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' })
            .format(date)
            .replace(/\./g, ''),
        );
        return (
          <div key={key}>
            <p className="mb-2 text-sm font-semibold text-ink-muted">
              {header} <span className="num font-normal">· {list.length}</span>
            </p>
            <Card className="!p-0">
              <ul className="divide-y divide-divider">
                {list.map((a) => (
                  <li key={a.id} className="px-4 py-3">
                    <AppointmentRow
                      appt={a}
                      onAction={(action) => onAction(action, a)}
                      activeCaixaId={activeCaixaId}
                      showProfessional={showProfessional}
                    />
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        );
      })}
    </div>
  );
}

export function GridCard({
  appt,
  onAction,
  activeCaixaId,
  showProfessional,
  tone,
  nomeEmCima,
  compacto,
}: {
  appt: AppointmentModel;
  onAction: (a: ActionId) => void;
  activeCaixaId: string | null;
  showProfessional?: boolean;
  /** Tela cheia: menos espaço por dentro, as mesmas informações. */
  compacto?: boolean;
  /** Quando definido, colore o card com a cor do profissional. */
  tone?: ProfTone;
  /** O nome da cliente logo abaixo do horário (colunas estreitas), e não no rodapé. */
  nomeEmCima?: boolean;
}) {
  const t = useT();
  const date = new Date(appt.dataHora);
  const duration = appt.servicoDuracao ?? 60;
  const endDate = new Date(date.getTime() + duration * 60_000);
  if (ehCancelado(appt)) {
    return <CartaoCancelado appt={appt} onAction={onAction} activeCaixaId={activeCaixaId} />;
  }
  return (
    <div
      className={cn(
        // `cartao-agenda`: o que cabe depende do tamanho do próprio cartão (index.css).
        'cartao-agenda flex h-full flex-col overflow-hidden rounded-xl shadow-card',
        compacto ? 'px-2 py-1.5' : 'px-3 py-3',
        !tone && 'border border-primary/10 bg-bg-card'
      )}
      style={
        tone
          ? { backgroundColor: tone.bg, borderLeft: `4px solid ${tone.bar}`, borderTop: `1px solid ${tone.border}`, borderRight: `1px solid ${tone.border}`, borderBottom: `1px solid ${tone.border}` }
          : undefined
      }
    >
      <div className="flex items-start justify-between gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
          <span
            className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-primary"
            style={tone ? { color: tone.text } : undefined}
          >
            <Clock className="cartao-agenda-relogio h-3 w-3" />
            <span>
              {horaMin(date)}
              <span className="cartao-agenda-fim">–{horaMin(endDate)}</span>
            </span>
          </span>
          <span className="cartao-agenda-selos contents">
            <StatusBadge appt={appt} />
            <SeloEvolucaoPendente appt={appt} compacto />
            <SeloFaltas appt={appt} compacto />
            <SeloPresenca appt={appt} compacto />
          </span>
        </div>
        <div className={cn('-mr-1.5 shrink-0', compacto && '-my-1')}>
          <ActionMenu appt={appt} onAction={onAction} activeCaixaId={activeCaixaId} />
        </div>
      </div>
      {nomeEmCima && (
        <p
          className={cn('shrink-0 truncate text-sm font-bold leading-tight text-ink', compacto ? 'mt-0.5' : 'mt-1.5')}
          title={appt.clienteNome ?? undefined}
        >
          {appt.clienteNome ?? t('comum.cliente')}
        </p>
      )}
      <p
        className={cn(
          'cartao-agenda-servico line-clamp-2 shrink-0 font-semibold leading-tight text-primary',
          nomeEmCima ? 'mt-0.5 text-xs' : 'text-sm',
          !nomeEmCima && (compacto ? 'mt-0.5' : 'mt-1.5'),
        )}
        style={tone ? { color: tone.text } : undefined}
      >
        {appt.servicoNome ?? t('comum.servico')}
      </p>
      {appt.pacoteNome && (
        <p className={cn('cartao-agenda-pacote truncate text-xs font-bold text-accent', compacto ? 'mt-0.5' : 'mt-1')}>
          {appt.pacoteNome}
          {appt.sessaoNumero ? ` · ${t('agendaVisao.session')} ${appt.sessaoNumero}` : ''}
        </p>
      )}
      {!nomeEmCima && (
        <div className={cn('mt-auto flex items-center gap-2', compacto ? 'pt-0.5' : 'pt-2')}>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-ink">{appt.clienteNome ?? t('comum.cliente')}</p>
            {showProfessional && appt.profissionalNome && (
              <p className="truncate text-xs text-ink-muted">{t('agendaVisao.with')} {appt.profissionalNome}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Cancelado na grade: faixa pequena, cinza e transparente, que não ocupa o horário
 * (ele fica livre para agendar). Mostra o status, o serviço e a cliente; o menu
 * continua para reabrir pelo "Alterar status".
 */
function CartaoCancelado({
  appt,
  onAction,
  activeCaixaId,
}: {
  appt: AppointmentModel;
  onAction: (a: ActionId) => void;
  activeCaixaId: string | null;
}) {
  const t = useT();
  return (
    <div
      data-cancelado
      title={appt.motivoCancelamento ? t('agendaVisao.motivoCancelamento', { motivo: appt.motivoCancelamento }) : undefined}
      className="flex h-full flex-col justify-center overflow-hidden rounded-xl border border-dashed border-ink-muted/40 bg-divider/40 px-2 py-1 opacity-60 transition-opacity hover:opacity-100"
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <StatusBadge appt={appt} curto />
          <span className="num truncate text-xs font-semibold text-ink-muted">{horaMin(new Date(appt.dataHora))}</span>
        </div>
        <div className="-my-1 -mr-1.5 shrink-0">
          <ActionMenu appt={appt} onAction={onAction} activeCaixaId={activeCaixaId} />
        </div>
      </div>
      <p className="truncate text-xs text-ink-muted">
        <span className="font-semibold">{appt.servicoNome ?? t('comum.servico')}</span>
        {' · '}
        {appt.clienteNome ?? t('comum.cliente')}
        {appt.motivoCancelamento && ` · ${t('agendaVisao.motivoCancelamento', { motivo: appt.motivoCancelamento })}`}
      </p>
    </div>
  );
}

export function GridView({
  appointments,
  lunch,
  blocks,
  onAction,
  activeCaixaId,
  showProfessional,
}: {
  appointments: AppointmentModel[];
  lunch: LunchTime | null;
  blocks: AgendaBlock[];
  onAction: (a: ActionId, appt: AppointmentModel) => void;
  activeCaixaId: string | null;
  showProfessional?: boolean;
}) {
  const t = useT();
  const hourHeight = useMemo(() => computeHourHeight(appointments), [appointments]);

  const totalHours = GRID_END_HOUR - GRID_START_HOUR;

  const placedCards = useMemo<PlacedCard[]>(
    () => placeAppointments(appointments, hourHeight),
    [appointments, hourHeight]
  );

  const lunchSlot = useMemo(() => {
    if (!lunch) return null;
    const startMinutes = (lunch.inicio.h - GRID_START_HOUR) * 60 + lunch.inicio.m;
    const endMinutes = (lunch.fim.h - GRID_START_HOUR) * 60 + lunch.fim.m;
    if (startMinutes < 0 || endMinutes <= startMinutes) return null;
    return {
      top: (startMinutes / 60) * hourHeight,
      height: ((endMinutes - startMinutes) / 60) * hourHeight,
    };
  }, [lunch, hourHeight]);

  return (
    <Card className="!p-0 overflow-hidden">
      <div className="flex">
        <div className="w-12 flex-shrink-0 border-r border-divider md:w-16">
          {Array.from({ length: totalHours + 1 }, (_, i) => (
            <div
              key={i}
              style={{ height: hourHeight }}
              className="px-1.5 pt-1 text-right text-xs font-bold text-primary md:px-2"
            >
              {String(GRID_START_HOUR + i).padStart(2, '0')}:00
            </div>
          ))}
        </div>
        <div
          className="relative min-w-0 flex-1"
          style={{ height: (totalHours + 1) * hourHeight }}
        >
          {Array.from({ length: totalHours + 1 }, (_, i) => (
            <div
              key={i}
              className="absolute left-0 right-0 border-t border-divider/60"
              style={{ top: i * hourHeight }}
            />
          ))}

          {lunchSlot && (
            <div
              className="absolute inset-x-2 flex items-center justify-center gap-2 rounded-xl bg-divider/40 text-ink-muted"
              style={{ top: lunchSlot.top, height: lunchSlot.height }}
            >
              <Utensils className="h-4 w-4" />
              <span className="text-xs font-semibold">{t('agendaVisao.lunch')}</span>
            </div>
          )}

          {blocks.map((b, i) => {
            let top = 0;
            let height = totalHours * hourHeight;
            if (!b.dia_todo && b.hora_inicio && b.hora_fim) {
              const [sh, sm] = b.hora_inicio.split(':').map((n) => parseInt(n, 10));
              const [eh, em] = b.hora_fim.split(':').map((n) => parseInt(n, 10));
              const s = (sh - GRID_START_HOUR) * 60 + sm;
              const e = (eh - GRID_START_HOUR) * 60 + em;
              if (e <= s) return null;
              top = (s / 60) * hourHeight;
              height = ((e - s) / 60) * hourHeight;
            }
            return (
              <div
                key={i}
                className="absolute inset-x-2 flex flex-col items-center justify-center gap-1 rounded-xl border border-status-error/30 bg-status-error-light text-status-error"
                style={{ top, height }}
              >
                <Lock className="h-4 w-4" />
                <span className="text-xs font-semibold">{t('agendaVisao.closed')}</span>
                {b.motivo && <span className="px-3 text-center text-xs">{b.motivo}</span>}
              </div>
            );
          })}

          {placedCards.map(({ appt, top, height, leftPct, widthPct }) => (
            <div
              key={appt.id}
              className="absolute p-1"
              style={{ top, height, left: `${leftPct}%`, width: `${widthPct}%` }}
            >
              <GridCard
                appt={appt}
                onAction={(a) => onAction(a, appt)}
                activeCaixaId={activeCaixaId}
                showProfessional={showProfessional}
              />
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

/**
 * Grid de dia com TODOS os profissionais em colunas (eixo X = profissionais,
 * eixo Y = horas). Coluna de horário fixa à esquerda; colunas dos profissionais
 * com rolagem horizontal (swipe no mobile). Cor por profissional.
 */
export function MultiProfGridView({
  professionals,
  appointments,
  lunchByProf,
  blocksByProf,
  onAction,
  activeCaixaId,
  openHour,
  closeHour,
}: {
  professionals: ProfColumn[];
  appointments: AppointmentModel[];
  lunchByProf: Record<string, LunchTime | null>;
  blocksByProf: Record<string, AgendaBlock[]>;
  onAction: (a: ActionId, appt: AppointmentModel) => void;
  activeCaixaId: string | null;
  /** Horário de funcionamento da clínica no dia (h). Default 8–21. */
  openHour?: number | null;
  closeHour?: number | null;
}) {
  const t = useT();
  const hourHeight = useMemo(() => computeHourHeight(appointments), [appointments]);

  // Faixa de horas = funcionamento da clínica no dia, sem cortar atendimento.
  const { startHour, endHour } = useMemo(
    () => faixaDeHoras(openHour, closeHour, appointments),
    [openHour, closeHour, appointments],
  );

  const totalHours = endHour - startHour;
  const gridHeight = (totalHours + 1) * hourHeight;

  // Colunas = profissionais informados + qualquer prof presente nos
  // agendamentos que não esteja na lista (não perder agendamentos).
  const columns = useMemo<ProfColumn[]>(() => {
    const cols: ProfColumn[] = professionals.map((p) => ({
      id: p.id,
      nome: p.nome,
      avatarUrl: p.avatarUrl ?? null,
    }));
    const known = new Set(cols.map((c) => c.id));
    for (const a of appointments) {
      if (a.profissionalId && !known.has(a.profissionalId)) {
        known.add(a.profissionalId);
        cols.push({
          id: a.profissionalId,
          nome: a.profissionalNome ?? t('agendaVisao.professional'),
          avatarUrl: a.profissionalAvatar ?? null,
        });
      }
    }
    return cols;
  }, [professionals, appointments, t]);

  const byProf = useMemo(() => {
    const map = new Map<string, AppointmentModel[]>();
    for (const a of appointments) {
      const k = a.profissionalId ?? '';
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(a);
    }
    return map;
  }, [appointments]);

  return (
    <Card className="!p-0 overflow-hidden">
      <div className="table-scroll overflow-x-auto" style={{ scrollbarWidth: 'thin' }}>
        <div className="flex">
          {/* Coluna de horário — fixa à esquerda no swipe */}
          <div className="sticky left-0 z-10 w-12 flex-shrink-0 border-r border-divider bg-bg-card md:w-16">
            <div className="h-14 border-b border-divider" />
            {Array.from({ length: totalHours + 1 }, (_, i) => (
              <div
                key={i}
                style={{ height: hourHeight }}
                className="px-1.5 pt-1 text-right text-xs font-bold text-primary md:px-2"
              >
                {String(startHour + i).padStart(2, '0')}:00
              </div>
            ))}
          </div>

          {/* Uma coluna por profissional */}
          {columns.map((col, idx) => {
            const tone = professionalColor(idx);
            const appts = byProf.get(col.id) ?? [];
            const placed = placeAppointments(appts, hourHeight, startHour);
            const lunchSlot = lunchSlotOf(lunchByProf[col.id] ?? null, hourHeight, startHour);
            const blocks = blocksByProf[col.id] ?? [];
            return (
              <div key={col.id} data-coluna-prof className="min-w-[150px] flex-1 basis-0 border-r border-divider/60 md:min-w-[185px]">
                {/* Cabeçalho do profissional */}
                <div
                  className="flex h-14 items-center gap-2 border-b border-divider px-2"
                  style={{ backgroundColor: tone.bg, borderTop: `3px solid ${tone.bar}` }}
                >
                  <Avatar src={col.avatarUrl} name={col.nome} size={28} />
                  <span className="truncate text-xs font-bold" style={{ color: tone.text }}>
                    {col.nome.split(' ')[0]}
                  </span>
                </div>

                {/* Corpo da coluna (timeline) */}
                <div className="relative" style={{ height: gridHeight }}>
                  {Array.from({ length: totalHours + 1 }, (_, i) => (
                    <div
                      key={i}
                      className="absolute left-0 right-0 border-t border-divider/60"
                      style={{ top: i * hourHeight }}
                    />
                  ))}

                  {lunchSlot && (
                    <div
                      className="absolute inset-x-1 flex items-center justify-center gap-1 rounded-lg bg-divider/40 text-ink-muted"
                      style={{ top: lunchSlot.top, height: lunchSlot.height }}
                    >
                      <Utensils className="h-3.5 w-3.5" />
                      <span className="text-xs font-semibold">{t('agendaVisao.lunch')}</span>
                    </div>
                  )}

                  {blocks.map((b, i) => {
                    let top = 0;
                    let height = totalHours * hourHeight;
                    if (!b.dia_todo && b.hora_inicio && b.hora_fim) {
                      const [sh, sm] = b.hora_inicio.split(':').map((n) => parseInt(n, 10));
                      const [eh, em] = b.hora_fim.split(':').map((n) => parseInt(n, 10));
                      const s = (sh - startHour) * 60 + sm;
                      const e = (eh - startHour) * 60 + em;
                      if (e <= s) return null;
                      top = (s / 60) * hourHeight;
                      height = ((e - s) / 60) * hourHeight;
                    }
                    return (
                      <div
                        key={i}
                        className="absolute inset-x-1 flex flex-col items-center justify-center gap-1 rounded-lg border border-status-error/30 bg-status-error-light text-status-error"
                        style={{ top, height }}
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span className="text-xs font-semibold">{t('agendaVisao.closed')}</span>
                      </div>
                    );
                  })}

                  {placed.map(({ appt, top, height, leftPct, widthPct }) => (
                    <div
                      key={appt.id}
                      className="absolute p-0.5"
                      style={{ top, height, left: `${leftPct}%`, width: `${widthPct}%` }}
                    >
                      <GridCard
                        appt={appt}
                        onAction={(a) => onAction(a, appt)}
                        activeCaixaId={activeCaixaId}
                        tone={tone}
                        nomeEmCima
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

/** Agrupa lista de agendamentos por dia (`yyyy-mm-dd`) já ordenada por data. */
export function groupByDay(appointments: AppointmentModel[]): [string, AppointmentModel[]][] {
  const map = new Map<string, AppointmentModel[]>();
  for (const a of appointments) {
    const d = new Date(a.dataHora);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(a);
  }
  return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
}
