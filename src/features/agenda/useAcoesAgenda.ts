// Ações sobre um atendimento da agenda (item 7.4): status, pagamento, "não
// pago", NFS-e e para onde cada atalho leva. Os diálogos abertos ficam num só
// reducer: cada ação abre o seu e fechar volta ao estado inicial.
import { useEffect, useReducer } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { appointmentsRepo } from '@/repositories/appointments';
import { comissaoParaLancamento } from '@/features/atendimentos/comissao';
import { clinicasRepo } from '@/repositories/clinicas';
import { caixaRepo } from '@/repositories/caixa';
import { notificationsRepo } from '@/repositories/notifications';
import { nfseRepo } from '@/repositories/nfse';
import { packagesRepo } from '@/repositories/packages';
import { loadPackagePayCtx, type PackagePayCtx } from '@/features/atendimentos/packagePayment';
import type { PaymentResult } from '@/components/dialogs/PaymentDialog';
import type { ActionId } from '@/components/agenda/AgendaViews';
import type { AppointmentModel } from '@/types/models';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';
import { avisoDeStatus, type NovoStatus } from './notificacaoStatus';
import type { EscopoAgenda } from './useAgenda';

export interface Dialogos {
  /** `caixaId`: o caixa aberto na hora de cobrar (pode ter mudado desde a carga). */
  pagamento: {
    appt: AppointmentModel;
    newStatus: NovoStatus;
    pkgCtx: PackagePayCtx | null;
    descontoMaximo: number;
    caixaId: string;
  } | null;
  reagendar: AppointmentModel | null;
  trocarProfissional: AppointmentModel | null;
  naoPago: AppointmentModel | null;
  caixaFechado: boolean;
  mudarStatus: AppointmentModel | null;
  recibo: AppointmentModel | null;
}

export const DIALOGOS_FECHADOS: Dialogos = {
  pagamento: null,
  reagendar: null,
  trocarProfissional: null,
  naoPago: null,
  caixaFechado: false,
  mudarStatus: null,
  recibo: null,
};

export type AcaoDialogo =
  | { tipo: 'abrir'; dialogo: Partial<Dialogos> }
  | { tipo: 'fechar'; dialogo: keyof Dialogos };

export function dialogosReducer(estado: Dialogos, acao: AcaoDialogo): Dialogos {
  if (acao.tipo === 'abrir') return { ...estado, ...acao.dialogo };
  return { ...estado, [acao.dialogo]: DIALOGOS_FECHADOS[acao.dialogo] };
}

/** Atendimento marcado para amanhã ou depois (comparação por dia, não por hora). */
export function ehDiaFuturo(dataHora: string, agora = new Date()): boolean {
  const dia = new Date(dataHora);
  dia.setHours(0, 0, 0, 0);
  const hoje = new Date(agora);
  hoje.setHours(0, 0, 0, 0);
  return dia > hoje;
}

export function useAcoesAgenda({
  escopo,
  clinicaId,
  userId,
  userTipo,
  activeCaixaId,
  recarregar,
}: {
  escopo: EscopoAgenda;
  clinicaId: string | null;
  userId: string | null;
  userTipo?: string | null;
  activeCaixaId: string | null;
  recarregar: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const tr = useT();
  const [dialogos, despachar] = useReducer(dialogosReducer, DIALOGOS_FECHADOS);
  const abrir = (dialogo: Partial<Dialogos>) => despachar({ tipo: 'abrir', dialogo });
  const fechar = (dialogo: keyof Dialogos) => despachar({ tipo: 'fechar', dialogo });

  // Imprime o recibo assim que o portal monta, depois fecha.
  useEffect(() => {
    if (!dialogos.recibo) return;
    const t = setTimeout(() => {
      window.print();
      despachar({ tipo: 'fechar', dialogo: 'recibo' });
    }, 60);
    return () => clearTimeout(t);
  }, [dialogos.recibo]);

  // Ficha da cliente: a profissional que também é admin abre a do admin.
  const fichas =
    escopo === 'admin' || userTipo === 'admin' || userTipo === 'administrador' ? '/admin/clientes' : '/profissional/clientes';

  const notificar = async (appt: AppointmentModel, novo: NovoStatus, pagamento?: PaymentResult) => {
    if (!userId) return;
    const servico = appt.servicoNome ?? 'procedimento';
    try {
      await notificationsRepo.create({
        userId: appt.clienteId,
        clinicaId: appt.clinicaId ?? null,
        ...avisoDeStatus(appt, novo, pagamento?.valor_total),
      });
      await notificationsRepo.create({
        userId,
        titulo: 'Alteração Realizada',
        mensagem: `Você alterou o status do agendamento de ${servico} (${appt.clienteNome ?? 'cliente'}) para ${String(novo).replace(/_/g, ' ')}.`,
        tipo: 'logger',
      });
    } catch (e) {
      console.warn('Falha ao notificar:', e);
    }
  };

  const aplicarStatus = async (
    appt: AppointmentModel,
    novo: NovoStatus,
    pagamento?: PaymentResult,
    caixaId: string | null = activeCaixaId,
  ) => {
    if (!userId) return;
    try {
      let comissao: number | undefined;
      if (novo === 'pagar' || (novo === 'concluido' && pagamento)) {
        comissao = await comissaoParaLancamento(appt.profissionalId, appt.clinicaId ?? clinicaId);
      }
      await appointmentsRepo.updateStatusOrPayment({
        appointmentId: appt.id,
        newStatus: novo,
        appointmentSnapshot: appt,
        paymentData: pagamento,
        descontoAplicadoPor: userId,
        activeCaixaId: caixaId,
        comissaoPercentualProfissional: comissao,
      });
      await notificar(appt, novo, pagamento);
      toast.success(tr('comum.updated'));
      await recarregar();
    } catch (e) {
      toast.error(humanizeError(e, tr('comum.updateError')));
    }
  };

  const mudarStatus = async (appt: AppointmentModel, novo: NovoStatus) => {
    if (!userId) return;
    if (novo === 'concluido' && ehDiaFuturo(appt.dataHora)) {
      toast.error(tr('agenda.onlyToday'));
      return;
    }
    const cobra = (novo === 'concluido' && !appt.pago) || novo === 'pagar';
    if (!cobra) {
      await aplicarStatus(appt, novo);
      return;
    }
    if (!clinicaId) return;
    const caixa = await caixaRepo.current(clinicaId).catch(() => null);
    if (!caixa) {
      abrir({ caixaFechado: true });
      return;
    }
    let descontoMaximo = 100;
    try {
      const cid = appt.clinicaId ?? clinicaId;
      const fin = cid ? await clinicasRepo.getConfigFinanceira(cid) : null;
      descontoMaximo = fin?.descontoMaximoPercentual ?? 100;
    } catch {
      descontoMaximo = 100;
    }
    // Sessão de pacote ainda não pago: cobra o valor do pacote (uma vez).
    const ctx = appt.pacoteContratadoId ? await loadPackagePayCtx(appt) : null;
    abrir({
      pagamento: { appt, newStatus: novo, pkgCtx: ctx && !ctx.alreadyPaid ? ctx : null, descontoMaximo, caixaId: caixa.id },
    });
  };

  const confirmarPagamento = async (resultado: PaymentResult) => {
    const alvo = dialogos.pagamento;
    if (!alvo) return;
    const { appt, newStatus, pkgCtx, caixaId } = alvo;
    // Pacote: registra no contrato (uma entrada no caixa; as sessões herdam "pago").
    if (pkgCtx && !pkgCtx.alreadyPaid) {
      try {
        await packagesRepo.registerPayment({
          contratoId: pkgCtx.contract.id,
          caixaId,
          formaPagamento: resultado.forma_pagamento,
          parcelas: resultado.parcelas,
          valor: resultado.valor_total,
        });
        if (newStatus === 'concluido') await appointmentsRepo.updateStatus(appt.id, 'concluido');
        await notificar(appt, newStatus, resultado);
        toast.success(tr('agenda.pkgPaid'));
        await recarregar();
      } catch (e) {
        toast.error(humanizeError(e, tr('agenda.pkgPayError')));
      }
    } else {
      await aplicarStatus(appt, newStatus, resultado, caixaId);
    }
    fechar('pagamento');
  };

  const confirmarNaoPago = async () => {
    const alvo = dialogos.naoPago;
    if (!alvo) return;
    try {
      await appointmentsRepo.markAsUnpaid(alvo.id);
      // O admin avisa a cliente e os outros admins do estorno.
      if (escopo === 'admin') {
        try {
          await notificationsRepo.create({
            userId: alvo.clienteId,
            titulo: 'Pagamento Estornado',
            mensagem: 'Um pagamento do seu atendimento foi estornado pelo administrador.',
            tipo: 'status_change',
          });
          if (clinicaId) {
            await notificationsRepo.notifyClinicAdmins(clinicaId, {
              titulo: 'Pagamento marcado como NÃO PAGO',
              mensagem: `${alvo.clienteNome ?? 'Cliente'} - ${alvo.servicoNome ?? 'serviço'}.`,
              tipo: 'caixa',
            });
          }
        } catch (e) {
          console.warn('Falha notificar não pago:', e);
        }
      }
      toast.success(tr('agenda.markedUnpaid'));
      fechar('naoPago');
      await recarregar();
    } catch (e) {
      toast.error(humanizeError(e, tr('comum.updateError')));
    }
  };

  // NFS-e: abre a nota emitida (se houver) ou registra o pedido de emissão.
  const nfse = async (appt: AppointmentModel) => {
    if (!clinicaId) return;
    try {
      const notas = await nfseRepo.listByAppointment(appt.id);
      const emitida = notas.find((n) => n.status === 'emitida' && n.urlPdf);
      if (emitida?.urlPdf) {
        window.open(emitida.urlPdf, '_blank');
        return;
      }
      if (notas.some((n) => n.status !== 'emitida')) {
        toast(tr('agenda.nfseRequested'));
        return;
      }
      await nfseRepo.emitir({
        clinicaId,
        agendamentoId: appt.id,
        clienteId: appt.clienteId,
        descricao: appt.servicoNome ?? 'Atendimento',
        valor: appt.valorTotal ?? 0,
        criadoPor: userId,
      });
      toast.success(tr('agenda.nfseRegistered'));
    } catch (e) {
      toast.error(humanizeError(e, tr('agenda.nfseError')));
    }
  };

  const acao = (id: ActionId, appt: AppointmentModel) => {
    switch (id) {
      case 'concluido':
      case 'confirmado':
      case 'cancelado':
      case 'no_show':
      case 'pagar':
      case 'pendente':
        void mudarStatus(appt, id);
        break;
      case 'alterar':
        abrir({ reagendar: appt });
        break;
      case 'trocar_profissional':
        abrir({ trocarProfissional: appt });
        break;
      case 'nao_pago':
        abrir({ naoPago: appt });
        break;
      case 'alterar_status_concluido':
        abrir({ mudarStatus: appt });
        break;
      case 'ver_cliente':
        navigate(`${fichas}/${appt.clienteId}`);
        break;
      case 'link_pagamento':
        navigate(`${fichas.replace(/\/clientes$/, '')}/links-pagamento/novo?cliente=${appt.clienteId}&agendamento=${appt.id}`, {
          state: { clienteNome: appt.clienteNome ?? '' },
        });
        break;
      case 'evolucao':
        navigate(`${fichas}/${appt.clienteId}/evolucao/${appt.id}`);
        break;
      case 'orientacoes':
        navigate(`${fichas}/${appt.clienteId}/orientacoes/${appt.id}`);
        break;
      case 'nova_ficha':
      case 'coletar_termo':
      case 'nova_foto': {
        const tab = id === 'nova_ficha' ? 'prontuario' : id === 'coletar_termo' ? 'termos' : 'fotos';
        navigate(`${fichas}/${appt.clienteId}?tab=${tab}&novo=1&ag=${appt.id}`);
        break;
      }
      case 'imprimir_recibo':
        abrir({ recibo: appt });
        break;
      case 'nfse':
        void nfse(appt);
        break;
    }
  };

  return { dialogos, fechar, acao, mudarStatus, confirmarPagamento, confirmarNaoPago };
}
