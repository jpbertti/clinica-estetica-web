import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PedidosVinculoCard } from '@/components/common/PedidosVinculoCard';
import {
  ArrowLeft,
  Building2,
  ChevronRight,
  MapPin,
  Phone,
  X,
} from 'lucide-react';
import { notificationsRepo } from '@/repositories/notifications';
import { configuracoesRepo } from '@/repositories/configuracoes';
import { captureError } from '@/lib/monitoring';
import { moeda, dataHoraNumerica, dataLongaSemana, horaMin } from '@/utils/format';
import type { NotificationModel } from '@/types/models';
import { useT, useI18n, type TParams } from '@/i18n';
import { renderNotif } from '@/features/notificacoes/display';
import { IconeNotificacao } from '@/features/notificacoes/IconeNotificacao';
import { useAuth } from '@/stores/auth';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/common/EmptyState';
import { AvisoDeFalha } from '@/components/common/LimiteDaPagina';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { useEvento } from '@/hooks/useEvento';
import { iconeSistema } from '@/components/icons/IconeSistema';
import toast from 'react-hot-toast';
import { confirmacaoRepo } from '@/repositories/confirmacao';
import { agendamentoDaNotificacao } from '@/features/confirmacao/confirmacao';
import { ContatoCliente } from '@/features/confirmacao/ContatoCliente';
import { humanizeError } from '@/lib/errors';

const VazioNotificacoes = iconeSistema('vazio-notificacoes');
const CalendarioConfirmado = iconeSistema('calendario-confirmado');

type TFunc = (key: string, params?: TParams) => string;


/** Avisa o shell (badge do sino) que as notificações mudaram. */
function notifyChanged() {
  window.dispatchEvent(new CustomEvent('notif:changed'));
}

function categoryLabel(tipo: string | null | undefined, t: TFunc) {
  switch (tipo) {
    case 'agendamento': return t('notificacoesUsuario.cat.agendamento');
    case 'cancelamento': return t('notificacoesUsuario.cat.cancelamento');
    case 'reagendamento': return t('notificacoesUsuario.cat.reagendamento');
    case 'confirmado':
    case 'concluido':
    case 'status_change': return t('notificacoesUsuario.cat.atualizacao');
    case 'avaliacao': return t('notificacoesUsuario.cat.avaliacao');
    case 'avaliacao_recebida': return t('notificacoesUsuario.cat.avaliacaoRecebida');
    case 'avaliar': return t('notificacoesUsuario.cat.avaliar');
    case 'avaliacao_baixa': return t('notificacoesUsuario.cat.avaliacaoBaixa');
    case 'boas_vindas': return t('notificacoesUsuario.cat.boasVindas');
    case 'novo_usuario': return t('notificacoesUsuario.cat.novoUsuario');
    case 'novo_procedimento': return t('notificacoesUsuario.cat.novoProcedimento');
    case 'novo_profissional': return t('notificacoesUsuario.cat.novoProfissional');
    case 'pagamento': return t('notificacoesUsuario.cat.pagamento');
    case 'assinatura': return t('notificacoesUsuario.cat.assinatura');
    case 'fidelidade': return t('notificacoesUsuario.cat.fidelidade');
    case 'no_show': return t('notificacoesUsuario.cat.noShow');
    case 'retorno': return t('notificacoesUsuario.cat.retorno');
    case 'orcamento': return t('notificacoesUsuario.cat.orcamento');
    case 'link_pagamento': return t('notificacoesUsuario.cat.linkPagamento');
    case 'aniversario': return t('notificacoesUsuario.cat.aniversario');
    case 'orientacoes': return t('notificacoesUsuario.cat.orientacoes');
    case 'insumos_alerta': return t('notificacoesUsuario.cat.insumos');
    case 'reserva_sem_sinal': return t('notificacoesUsuario.cat.reservaSemSinal');
    case 'sem_confirmacao': return t('notificacoesUsuario.cat.semConfirmacao');
    case 'horario_liberado': return t('notificacoesUsuario.cat.horarioLiberado');
    case 'foto': return t('notificacoesUsuario.cat.foto');
    case 'logger': return t('notificacoesUsuario.cat.logger');
    default: return t('notificacoesUsuario.cat.sistema');
  }
}


function fullDateLabel(iso: string, lang: string, t: TFunc): string {
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yest = new Date(today.getTime() - 86400000);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (day.getTime() === today.getTime()) return t('notificacoesUsuario.today');
  if (day.getTime() === yest.getTime()) return t('notificacoesUsuario.yesterday');
  return dataLongaSemana(d, lang);
}

/**
 * Modal de notificações do usuário (profissional/cliente) — mesma UX do sino do
 * admin: lista (Novas/Anteriores) + tela de detalhes ao tocar. Lê de `notificacoes`.
 */
/**
 * Lista de notificações do usuário. `tabs` aparece logo abaixo do título (central de
 * avisos do admin: Notificações | Atividades); `instant` tira a animação de entrada
 * quando o modal só troca de aba.
 */
export function UserNotificationsModal({
  userId,
  onClose,
  tabs,
  instant,
  inicial,
}: {
  userId: string;
  onClose: () => void;
  tabs?: ReactNode;
  instant?: boolean;
  /** Abre direto o detalhe deste aviso (toque no push sem link). */
  inicial?: string | null;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [items, setItems] = useState<NotificationModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [falha, setFalha] = useState<unknown>(null);
  const [detail, setDetail] = useState<NotificationModel | null>(null);

  const load = useEvento((silent = false) => {
    if (!silent) setLoading(true);
    notificationsRepo
      .listForUser(userId)
      .then((l) => { setItems(l); setFalha(null); })
      .catch((e: unknown) => { if (!silent) setFalha(e); })
      .finally(() => { if (!silent) setLoading(false); });
  });
  const tentarDeNovo = useEvento(() => load());

  useEffect(() => {
    load();
  }, [userId, load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (detail) setDetail(null);
      else onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [detail, onClose]);

  const marcarComoLida = (id: string) => {
    setItems((arr) => arr.map((n) => (n.id === id ? { ...n, isLida: true } : n)));
    notificationsRepo.markRead(id).then(notifyChanged).catch(() => {});
  };
  const marcarTodas = () => {
    setItems((arr) => arr.map((n) => ({ ...n, isLida: true })));
    notificationsRepo.markAllRead(userId).then(notifyChanged).catch(() => {});
  };

  const novas = useMemo(() => items.filter((n) => !n.isLida), [items]);
  const anteriores = useMemo(() => items.filter((n) => n.isLida), [items]);
  const grupos = useMemo(() => {
    const m = new Map<string, NotificationModel[]>();
    for (const n of anteriores) {
      const k = fullDateLabel(n.dataCriacao, lang, t);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(n);
    }
    return Array.from(m.entries());
  }, [anteriores, lang, t]);

  const onTap = useEvento((n: NotificationModel) => {
    if (!n.isLida) marcarComoLida(n.id);
    setDetail({ ...n, isLida: true });
  });

  // Toque no push: depois de carregar, abre o aviso pedido (uma vez só).
  const [abriuInicial, setAbriuInicial] = useState(false);
  useEffect(() => {
    if (!inicial || abriuInicial || loading) return;
    setAbriuInicial(true);
    const n = items.find((x) => x.id === inicial);
    if (n) onTap(n);
  }, [inicial, abriuInicial, loading, items, onTap]);

  return (
    <div className={cn('modal-overlay', instant && '!animate-none')}>
      <div role="dialog" aria-modal="true" aria-label={t('comum.notificacoes')} className={cn('modal-panel max-w-lg bg-bg', instant && '!animate-none')}>
        {/* Header */}
        <div className="px-4 pt-4">
          <div className="flex items-center justify-between">
            <button type="button" onClick={onClose} className="icon-btn" aria-label={t('comum.fechar')} title={t('comum.fechar')}>
              <X className="h-5 w-5" />
            </button>
            <h2 className="font-display text-2xl font-bold text-primary">{t('comum.notificacoes')}</h2>
            <span className="w-10" />
          </div>
          {tabs && <div className="mt-3">{tabs}</div>}
        </div>

        {/* Lista */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex justify-center py-20">
              <Spinner size="md" />
            </div>
          ) : falha ? (
            <AvisoDeFalha erro={falha} onTentar={tentarDeNovo} variant="compact" />
          ) : items.length === 0 ? (
            <EmptyState className="pt-16" icon={<VazioNotificacoes />} title={t('notificacoesUsuario.empty')} />
          ) : (
            <div className="flex flex-col gap-6">
              {novas.length > 0 && (
                <GrupoAvisos
                  titulo={t('notificacoesUsuario.new')}
                  acao={
                    <button type="button" onClick={marcarTodas} className="link-action shrink-0 whitespace-nowrap text-sm">
                      {t('notificacoesUsuario.markAllRead')}
                    </button>
                  }
                >
                  {novas.map((n) => <NotifRow key={n.id} n={n} onTap={() => onTap(n)} />)}
                </GrupoAvisos>
              )}
              {grupos.map(([label, list]) => (
                <GrupoAvisos key={label} titulo={label}>
                  {list.map((n) => <NotifRow key={n.id} n={n} onTap={() => onTap(n)} />)}
                </GrupoAvisos>
              ))}
            </div>
          )}
        </div>
      </div>

      {detail && <DetalheNotificacao n={detail} onClose={() => setDetail(null)} onSair={onClose} />}
    </div>
  );
}

/** Grupo da lista: sobretítulo (Novas, Hoje, Ontem, data) e as linhas num cartão único. */
function GrupoAvisos({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="eyebrow">{titulo.charAt(0).toLocaleUpperCase() + titulo.slice(1)}</p>
        {acao}
      </div>
      <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">{children}</ul>
    </section>
  );
}

function NotifRow({ n, onTap }: { n: NotificationModel; onTap: () => void }) {
  const t = useT();
  const paraCliente = useAuth((s) => s.userTipo === 'cliente');
  const lang = useI18n((s) => s.lang);
  const { titulo, mensagem } = renderNotif(n, lang, t);
  return (
    <li>
      <button type="button" onClick={onTap} className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-bg">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-soft-gold text-accent" aria-hidden>
          <IconeNotificacao tipo={n.tipo} paraCliente={paraCliente} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            {!n.isLida && <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />}
            <span className={cn('min-w-0 text-primary', n.isLida ? 'font-semibold' : 'font-bold')}>
              {!n.isLida && <span className="sr-only">{t('centralAtividades.unread')}: </span>}
              {titulo}
            </span>
          </span>
          <span className="mt-0.5 line-clamp-2 text-sm text-ink-muted">{mensagem}</span>
          <span className="mt-1 block text-sm text-ink-muted">
            <span className="num">{horaMin(n.dataCriacao)}</span> · {categoryLabel(n.tipo, t)}
          </span>
        </span>
        <ChevronRight className="mt-2 h-5 w-5 shrink-0 text-accent" aria-hidden />
      </button>
    </li>
  );
}

/** Link interno da notificação (retorno: o serviço na página da clínica). Só caminhos da área da cliente. */
export function linkDaNotificacao(n: NotificationModel): string | null {
  const link = n.metadata?.link;
  return typeof link === 'string' && /^\/c\/[^/?#]+(\/servico-detalhes\?id=[\w-]+)?$/.test(link) ? link : null;
}

/**
 * Orçamento: a cliente abre o link (/orcamento/<token>); a equipe, a página do
 * orçamento na área dela (admin ou profissional).
 */
export function linkOrcamentoDaNotificacao(n: NotificationModel, pathname: string): string | null {
  if (n.tipo !== 'orcamento') return null;
  const link = n.metadata?.link;
  if (typeof link === 'string' && /^\/orcamento\/[0-9a-f-]{36}$/i.test(link)) return link;
  const id = n.metadata?.orcamentoId;
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  if (pathname.startsWith('/admin')) return `/admin/orcamentos/${id}`;
  if (pathname.startsWith('/profissional')) return `/profissional/orcamentos/${id}`;
  return null;
}

/** Parabéns da clínica (12.3): a cliente abre a página da clínica com o cupom de presente. */
export function linkAniversarioDaNotificacao(n: NotificationModel): string | null {
  if (n.tipo !== 'aniversario') return null;
  const link = n.metadata?.link;
  return typeof link === 'string' && /^\/c\/[\w-]+(\?cupom=[A-Z0-9]{3,30})?$/.test(link) ? link : null;
}

/** Orientações pós-procedimento (14.4): a cliente abre a orientação no app. */
export function linkOrientacaoDaNotificacao(n: NotificationModel): string | null {
  if (n.tipo !== 'orientacoes') return null;
  const link = n.metadata?.link;
  return typeof link === 'string' && /^\/minhas-orientacoes\/[0-9a-f-]{36}$/i.test(link) ? link : null;
}

/** Convite para avaliar (12.5): a cliente abre a tela de avaliação do atendimento. */
export function linkAvaliarDaNotificacao(n: NotificationModel): string | null {
  if (n.tipo !== 'avaliar') return null;
  const link = n.metadata?.link;
  return typeof link === 'string' && /^\/avaliar-atendimento\?id=[0-9a-f-]{36}$/i.test(link) ? link : null;
}

/** Nota baixa (12.5): o admin abre "Para retornar" no detalhe de Satisfação. */
export function linkAvaliacaoBaixaDaNotificacao(n: NotificationModel, pathname: string): string | null {
  if (n.tipo !== 'avaliacao_baixa' || !pathname.startsWith('/admin')) return null;
  return '/admin/dashboard/detalhes/avaliacoes';
}

/** Link de pagamento pago: a equipe abre a página do link na área dela. */
export function linkCobrancaDaNotificacao(n: NotificationModel, pathname: string): string | null {
  if (n.tipo !== 'link_pagamento') return null;
  const id = n.metadata?.cobrancaId;
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  if (pathname.startsWith('/admin')) return `/admin/links-pagamento/${id}`;
  if (pathname.startsWith('/profissional')) return `/profissional/links-pagamento/${id}`;
  return null;
}

/** Alerta do estoque de insumos (11.4): abre a lista de insumos na área de quem recebeu. */
export function linkInsumosDaNotificacao(n: NotificationModel, pathname: string): string | null {
  if (n.tipo !== 'insumos_alerta') return null;
  if (pathname.startsWith('/admin')) return '/admin/insumos';
  if (pathname.startsWith('/profissional')) return '/profissional/insumos';
  return null;
}

/**
 * Reserva cancelada sem o sinal (13.2) ou horário liberado por falta de
 * confirmação (13.6): a cliente volta à clínica para agendar de novo.
 */
export function linkReservaSemSinalDaNotificacao(n: NotificationModel): string | null {
  if (n.tipo !== 'reserva_sem_sinal' && n.tipo !== 'horario_liberado') return null;
  const link = n.metadata?.link;
  return typeof link === 'string' && /^\/c\/[\w-]+$/.test(link) ? link : null;
}

/** Aviso de sem confirmação (13.6): abre o Início da área de quem recebeu. */
export function linkSemConfirmacaoDaNotificacao(n: NotificationModel, pathname: string): string | null {
  if (n.tipo !== 'sem_confirmacao') return null;
  if (pathname.startsWith('/admin')) return '/admin';
  if (pathname.startsWith('/profissional')) return '/profissional/inicio';
  return null;
}

/** Lembrete do atendimento (13.6): a cliente confirma a presença aqui mesmo. */
export function agendamentoDoLembrete(n: NotificationModel): string | null {
  return n.tipo === 'lembrete' ? agendamentoDaNotificacao(n.metadata) : null;
}

function DetalheNotificacao({ n, onClose, onSair }: { n: NotificationModel; onClose: () => void; onSair: () => void }) {
  const t = useT();
  const paraCliente = useAuth((s) => s.userTipo === 'cliente');
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const link = n.tipo === 'retorno' ? linkDaNotificacao(n) : null;
  const linkOrcamento = linkOrcamentoDaNotificacao(n, pathname);
  const linkCobranca = linkCobrancaDaNotificacao(n, pathname);
  const linkAniversario = linkAniversarioDaNotificacao(n);
  const linkOrientacao = linkOrientacaoDaNotificacao(n);
  const linkAvaliar = linkAvaliarDaNotificacao(n);
  const linkAvaliacaoBaixa = linkAvaliacaoBaixaDaNotificacao(n, pathname);
  const linkInsumos = linkInsumosDaNotificacao(n, pathname);
  const linkReservaSemSinal = linkReservaSemSinalDaNotificacao(n);
  const linkSemConfirmacao = linkSemConfirmacaoDaNotificacao(n, pathname);
  const lembreteAg = paraCliente ? agendamentoDoLembrete(n) : null;
  const [confirmando, setConfirmando] = useState(false);
  const [presencaOk, setPresencaOk] = useState(false);
  const lang = useI18n((s) => s.lang);
  const [clinica, setClinica] = useState<{ nome: string | null; endereco: string | null; telefone: string | null } | null>(null);

  // Carrega a clínica da notificação para o usuário saber de onde ela veio.
  useEffect(() => {
    if (!n.clinicaId) { setClinica(null); return; }
    let cancel = false;
    configuracoesRepo
      .infoPublica(n.clinicaId)
      .then((data) => {
        if (cancel || !data) return;
        setClinica({
          nome: data.nome_comercial ?? null,
          endereco: data.endereco ?? null,
          telefone: data.telefone_fixo || data.whatsapp || null,
        });
      })
      // Informativo: sem os dados da clínica a tela segue, mas a falha fica registrada.
      .catch((e) => captureError(e, { onde: 'notificacoes.infoClinica' }));
    return () => { cancel = true; };
  }, [n.clinicaId]);

  const valor = n.metadata?.valor;
  const valorPago = n.tipo === 'pagamento' && typeof valor === 'number' ? valor : null;
  const conviteId = n.metadata?.convite_id;

  const { titulo, mensagem } = renderNotif(n, lang, t);

  const confirmarPresenca = async () => {
    if (!lembreteAg) return;
    setConfirmando(true);
    try {
      await confirmacaoRepo.confirmarPresenca(lembreteAg);
      setPresencaOk(true);
      toast.success(t('presenca.confirmadaToast'));
    } catch (e) {
      toast.error(humanizeError(e, t('presenca.erroConfirmar')));
    } finally {
      setConfirmando(false);
    }
  };
  const paramsAviso = (n.metadata?.i18n as { params?: Record<string, unknown> } | undefined)?.params ?? {};
  const textoAviso = (k: string) => (typeof paramsAviso[k] === 'string' ? (paramsAviso[k] as string) : '');

  return (
    <div role="presentation" className="modal-overlay z-[60]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={t('notificacoesUsuario.detailTitle')} className="modal-panel max-w-lg bg-bg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-4">
          <button type="button" onClick={onClose} className="icon-btn" aria-label={t('comum.voltar')} title={t('comum.voltar')}>
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h3 className="font-display text-lg font-bold text-primary">{t('notificacoesUsuario.detailTitle')}</h3>
          <span className="w-10" />
        </div>

        <div className="flex-1 overflow-y-auto px-6 pb-6">
          <div className="rounded-2xl bg-bg-card p-4 shadow-card">
            <div className="flex items-start gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-soft-gold text-accent" aria-hidden>
                <IconeNotificacao tipo={n.tipo} paraCliente={paraCliente} className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <h4 className="font-display text-xl font-bold text-primary">{titulo}</h4>
                <p className="num text-sm text-ink-muted">{dataHoraNumerica(n.dataCriacao, lang)}</p>
              </div>
            </div>

            <div className="my-4 border-t border-divider" />

            {/* Boas-vindas: sem detalhes — apenas a mensagem de saudação. */}
            {n.tipo !== 'boas_vindas' && (
              <>
                <InfoRow label={t('notificacoesUsuario.type')} value={categoryLabel(n.tipo, t)} />
                {valorPago != null && <InfoRow label={t('notificacoesUsuario.amountPaid')} value={moeda(valorPago)} />}
                <p className="meta-label mt-6">{t('notificacoesUsuario.message')}</p>
              </>
            )}
            <p className="mt-2 whitespace-pre-line text-base text-ink">{mensagem}</p>

            {/* Retorno: abre o serviço (ou a clínica) para agendar. */}
            {link && (
              <Button
                className="mt-4 w-full"
                onClick={() => {
                  onSair();
                  navigate(link);
                }}
              >
                {t('notificacoesUsuario.agendarRetorno')}
              </Button>
            )}

            {/* Orçamento: abre o orçamento (o link da cliente ou a página da equipe). */}
            {linkOrcamento && (
              <Button
                className="mt-4 w-full"
                onClick={() => {
                  onSair();
                  navigate(linkOrcamento);
                }}
              >
                {t('notificacoesUsuario.verOrcamento')}
              </Button>
            )}

            {/* Link de pagamento pago: abre o link (produtos a entregar, valor a devolver). */}
            {linkAniversario && (
              <Button
                className="mt-4 w-full"
                onClick={() => {
                  onSair();
                  navigate(linkAniversario);
                }}
              >
                {n.metadata?.cupom ? t('notificacoesUsuario.agendarPresente') : t('notificacoesUsuario.agendarHorario')}
              </Button>
            )}

            {linkOrientacao && (
              <Button
                className="mt-4 w-full"
                onClick={() => {
                  onSair();
                  navigate(linkOrientacao);
                }}
              >
                {t('notificacoesUsuario.verOrientacoes')}
              </Button>
            )}

            {linkAvaliar && (
              <Button
                className="mt-4 w-full"
                onClick={() => {
                  onSair();
                  navigate(linkAvaliar);
                }}
              >
                {t('notificacoesUsuario.avaliarAtendimento')}
              </Button>
            )}

            {linkAvaliacaoBaixa && (
              <Button
                className="mt-4 w-full"
                onClick={() => {
                  onSair();
                  navigate(linkAvaliacaoBaixa);
                }}
              >
                {t('notificacoesUsuario.verParaRetornar')}
              </Button>
            )}

            {linkInsumos && (
              <Button
                className="mt-4 w-full"
                onClick={() => {
                  onSair();
                  navigate(linkInsumos);
                }}
              >
                {t('notificacoesUsuario.verInsumos')}
              </Button>
            )}

            {linkReservaSemSinal && (
              <Button
                className="mt-4 w-full"
                onClick={() => {
                  onSair();
                  navigate(linkReservaSemSinal);
                }}
              >
                {t('notificacoesUsuario.agendarDeNovo')}
              </Button>
            )}

            {lembreteAg && (
              <Button
                className="mt-4 w-full"
                leftIcon={<CalendarioConfirmado />}
                loading={confirmando}
                disabled={presencaOk}
                onClick={confirmarPresenca}
              >
                {presencaOk ? t('presenca.confirmada') : t('presenca.confirmar')}
              </Button>
            )}

            {linkSemConfirmacao && (
              <>
                <ContatoCliente
                  className="mt-4 grid grid-cols-2 gap-2"
                  telefone={typeof n.metadata?.telefone === 'string' ? n.metadata.telefone : null}
                  mensagem={t('presenca.mensagemCliente', {
                    cliente: textoAviso('cliente'),
                    clinica: clinica?.nome ?? '',
                    servico: textoAviso('servico'),
                    quando: textoAviso('quando'),
                  })}
                />
                <Button
                  className="mt-2 w-full"
                  onClick={() => {
                    onSair();
                    navigate(linkSemConfirmacao);
                  }}
                >
                  {t('notificacoesUsuario.verNoInicio')}
                </Button>
              </>
            )}

            {linkCobranca && (
              <Button
                className="mt-4 w-full"
                onClick={() => {
                  onSair();
                  navigate(linkCobranca);
                }}
              >
                {t('notificacoesUsuario.verLinkPagamento')}
              </Button>
            )}

            {/* Pedido de clínica: aceitar ou recusar aqui mesmo (some depois de respondido). */}
            {n.tipo === 'vinculo_clinica' && typeof conviteId === 'string' && (
              <div className="mt-4">
                <PedidosVinculoCard pedidoId={conviteId} />
              </div>
            )}

            {/* Clínica de origem da notificação (nome, endereço, telefone). */}
            {n.tipo !== 'boas_vindas' && clinica && (clinica.nome || clinica.endereco || clinica.telefone) && (
              <>
                <div className="my-6 border-t border-divider" />
                <p className="meta-label">{t('notificacoesUsuario.clinic')}</p>
                <div className="mt-3 space-y-2">
                  {clinica.nome && (
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 shrink-0 text-accent-bright" />
                      <span className="text-sm font-semibold text-primary">{clinica.nome}</span>
                    </div>
                  )}
                  {clinica.endereco && (
                    <div className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent-bright" />
                      <span className="text-sm text-primary/80">{clinica.endereco}</span>
                    </div>
                  )}
                  {clinica.telefone && (
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 shrink-0 text-accent-bright" />
                      <span className="text-sm text-primary/80">{clinica.telefone}</span>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center">
      <span className="meta-label flex-[2]">{label}</span>
      <span className="flex-[3] text-sm font-semibold text-primary">{value}</span>
    </div>
  );
}
