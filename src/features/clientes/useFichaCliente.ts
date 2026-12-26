// Dados e ações da ficha da cliente. A tela só compõe.
import { useEffect, useReducer } from 'react';
import toast from 'react-hot-toast';
import {
  anamneseRepo,
  appointmentsRepo,
  caixaRepo,
  clientsRepo,
  evaluationsRepo,
  packagesRepo,
  productsRepo,
  termosAssinadosRepo,
  fotosAntesDepoisRepo,
} from '@/repositories';
import type { PaymentResult } from '@/components/dialogs/PaymentDialog';
import type { PacoteContratadoModel } from '@/types/models';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { captureError } from '@/lib/monitoring';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import { useAgendarPelaEquipe } from '@/features/atendimentos/useAgendarPelaEquipe';
import { abaInicial, estadoInicialFicha, fichaReducer } from './fichaCliente';
import { useEvento } from '@/hooks/useEvento';
import { copiarTexto } from '@/lib/copiar';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';
import { vazioSemPermissao } from '@/lib/falhaAoCarregar';

export function useFichaCliente({
  id,
  clinicaId,
  abaDaUrl,
  buscaDaUrl = '',
}: {
  id: string;
  clinicaId: string | null;
  /** ?tab da URL. */
  abaDaUrl: string | null;
  /** A query inteira: muda a cada atalho, mesmo quando o ?tab é o mesmo. */
  buscaDaUrl?: string;
}) {
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const agendar = useAgendarPelaEquipe();
  const [estado, dispatch] = useReducer(fichaReducer, abaInicial(abaDaUrl), estadoInicialFicha);

  // Os atalhos do modal do agendamento (Nova ficha, Assinar termo, Nova sessão
  // de fotos) navegam para esta mesma página com outro ?tab: a aba segue a URL,
  // e não só a da primeira carga.
  useEffect(() => {
    if (abaDaUrl) dispatch({ type: 'aba', tab: abaInicial(abaDaUrl) });
  }, [abaDaUrl, buscaDaUrl]);

  const load = useEvento(async () => {
    if (!id || !clinicaId) return;
    dispatch({ type: 'carregando' });
    try {
      const [client, appointments, evaluations, packages, products, fichas, termos, fotos] = await Promise.all([
        clientsRepo.getById(id),
        appointmentsRepo.listAll({ clinicaId, clienteId: id }),
        evaluationsRepo.listByClient(id),
        packagesRepo.listContractedByClient(id),
        productsRepo.getPurchasesByClient(id),
        anamneseRepo.listByClient(id).catch(vazioSemPermissao),
        termosAssinadosRepo.listByClient(id).catch(vazioSemPermissao),
        fotosAntesDepoisRepo.listByClient(id).catch(vazioSemPermissao),
      ]);
      dispatch({
        type: 'carregado',
        client,
        dados: { appointments, evaluations, packages, products: products ?? [], fichas, termos, fotos },
      });
    } catch (e) {
      // Primeira leitura: a ficha vazia enganaria. Já aberta, continua com o que tem.
      if (!estado.client) return falhou(e);
      toast.error(humanizeError(e, t('clienteDetalhe.loadError')));
      dispatch({ type: 'falhou' });
    }
  });

  useEffect(() => {
    load();
  }, [id, load]);

  const openPackage = async (contrato: PacoteContratadoModel) => {
    dispatch({ type: 'abrirPacote', contrato });
    try {
      const sessoes = await appointmentsRepo.listByPackageContract(contrato.id);
      dispatch({ type: 'sessoesPacote', contratoId: contrato.id, sessoes });
    } catch (e) {
      toast.error(humanizeError(e, t('clienteDetalhe.loadSessionsError')));
      dispatch({ type: 'sessoesPacote', contratoId: contrato.id, sessoes: null });
    }
  };

  const handlePackagePayment = async (result: PaymentResult) => {
    const contrato = estado.payPackage;
    if (!contrato || !clinicaId) return;
    const caixa = await caixaRepo.current(clinicaId).catch(() => null);
    if (!caixa) {
      toast.error(t('clienteDetalhe.openCashFirst'));
      return;
    }
    await packagesRepo.registerPayment({
      contratoId: contrato.id,
      caixaId: caixa.id,
      pagamento: result,
    });
    toast.success(t('clienteDetalhe.pkgPaymentReceived'));
    dispatch({ type: 'pacotePago' });
    await load();
  };

  const copy = async (text: string, label: string) => {
    await copiarTexto(text, `${label} ${t('clienteDetalhe.copiedSuffix')}`);
  };

  // Admin cancela o pacote sem pagamento registrado (o servidor confere de novo).
  const cancelarPacote = async (contrato: PacoteContratadoModel) => {
    const ok = await confirmar({
      title: t('appCliente.pkg.cancelTitle'),
      message: t('clienteDetalhe.pkgCancelMsg'),
      confirmLabel: t('appCliente.pkg.cancelTitle'),
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await packagesRepo.cancelarPeloAdmin(contrato.id);
      toast.success(t('clienteDetalhe.pkgCancelled'));
      dispatch({ type: 'fecharPacote' });
      load();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'pagamento_registrado' && code !== 'status_invalido') captureError(e, { onde: 'clientes.cancelarPacote' });
      toast.error(code === 'pagamento_registrado' ? t('clienteDetalhe.pkgCancelPaid') : t('clienteDetalhe.pkgCancelError'));
    }
  };

  // A clínica devolveu o dinheiro de um pacote que a cliente cancelou (T-15).
  const registrarReembolso = async (contrato: PacoteContratadoModel) => {
    const ok = await confirmar({
      title: t('clienteDetalhe.pkgRefundTitle'),
      message: t('clienteDetalhe.pkgRefundMsg'),
      confirmLabel: t('clienteDetalhe.pkgRefundConfirm'),
    });
    if (!ok) return;
    try {
      await packagesRepo.registrarReembolso(contrato.id);
      toast.success(t('clienteDetalhe.pkgRefunded'));
      dispatch({ type: 'fecharPacote' });
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('comum.updateError')));
    }
  };

  /** Leva para o horário da próxima sessão livre do pacote. */
  const agendarSessao = (contrato: PacoteContratadoModel) => {
    if (estado.client && contrato.template) void agendar({ cliente: estado.client, pacote: contrato.template, contrato });
  };

  return { estado, dispatch, load, openPackage, handlePackagePayment, copy, cancelarPacote, registrarReembolso, agendarSessao };
}
