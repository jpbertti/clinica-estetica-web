// Ficha da cliente (admin e profissional). Estado num reducer e carregamento em
// useFichaCliente; abas, listas e diálogos em features/clientes. Aqui só a composição.
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { PaymentDialog } from '@/components/dialogs/PaymentDialog';
import type { AppointmentModel, PacoteContratadoModel } from '@/types/models';
import { ProntuarioList } from '@/features/anamnese/components/ProntuarioList';
import { TermosList } from '@/features/termos/components/TermosList';
import { FotosList } from '@/features/fotos/components/FotosList';
import { EvolucoesLista } from '@/features/evolucao/EvolucoesLista';
import { LinhaDoTempo } from '@/features/linhaTempo/LinhaDoTempo';
import { AcessosProntuario } from '@/features/lgpd/AcessosProntuario';
import { AppointmentActionsModal } from '@/features/atendimentos/AppointmentActionsModal';
import { packageContractAmount } from '@/features/atendimentos/packagePayment';
import { ABAS_PRONTUARIO, type AbaFicha } from '@/features/clientes/fichaCliente';
import { useFichaCliente } from '@/features/clientes/useFichaCliente';
import { ProntuarioRestrito } from '@/features/clientes/ProntuarioRestrito';
import { useVeProntuario } from '@/features/clientes/useVeProntuario';
import { InfoCliente } from '@/features/clientes/InfoCliente';
import { AppointmentsList, EvaluationsList, PackagesList, ProductsList } from '@/features/clientes/ListasCliente';
import { EvaluationDetailModal, PackageDetailModal, ProductDetailModal } from '@/features/clientes/ModaisCliente';
import { ClientLoyaltyTab } from '@/features/clientes/FidelidadeCliente';
import { OrcamentosCliente } from '@/features/orcamentos/OrcamentosCliente';
import { LinksPagamentoCliente } from '@/features/linksPagamento/LinksPagamentoCliente';
import { OrientacoesCliente } from '@/features/orientacoes/OrientacoesCliente';
import { FaltasCliente } from '@/features/faltas/FaltasCliente';
import { ResumoFaltas } from '@/features/faltas/ResumoFaltas';
import { PageHeader } from '@/components/common/PageHeader';
import { Avatar } from '@/components/common/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { dataBR, mascaraTelefone } from '@/utils/format';
import { useT } from '@/i18n';
import { Tabs } from '@/components/ui/Tabs';
import { Informacoes, Calendario, Produtos, Pacotes, Orcamentos, LinkPagamento, Avaliacoes, LinhaTempo, Prontuario, Evolucao, Orientacoes, Termos, Fotos, Fidelidade, Faltas, Acessos } from '@/features/clientes/iconesAbasFicha';

export default function AdminDetalhesClientePage() {
  const navigate = useNavigate();
  const t = useT();
  const location = useLocation();
  const { id = '' } = useParams<{ id: string }>();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const isAdmin = useAuth((s) => s.isAdmin);
  const isProf = location.pathname.startsWith('/profissional');
  const basePath = `${isProf ? '/profissional' : '/admin'}/clientes/${id}`;
  const [searchParams] = useSearchParams();
  const agParam = searchParams.get('ag') ?? ''; // atalho da agenda: ?tab=...&novo=1&ag=<id>
  const autoNew = searchParams.get('novo') === '1';
  const { descontoMaximoPercentual } = useAppConfig();

  const { estado, dispatch, load, openPackage, handlePackagePayment, copy, cancelarPacote, registrarReembolso, agendarSessao } = useFichaCliente({
    id, clinicaId: clinicaAtivaId,
    abaDaUrl: searchParams.get('tab'),
    buscaDaUrl: searchParams.toString(),
  });
  const { tab, loading, client, dados, actionAppt, evaluationDetail, productDetail, pacote, payPackage } = estado;

  // P-07: prontuário só para quem atende a cliente e o admin da clínica.
  const semProntuario = useVeProntuario(clinicaAtivaId, id) === false;
  const abaRestrita = semProntuario && ABAS_PRONTUARIO.includes(tab);

  // Pacote: cobra o valor do contrato, não o preço atual do modelo (item 2.4).
  const packageAmount = (pkg: PacoteContratadoModel) => packageContractAmount(pkg);

  if (loading) return <Loading variant="detalhe" linhas={4} />;
  if (!client) return <EmptyState title={t('clienteDetalhe.notFound')} />;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        // Veio da lista: volta no histórico, e a lista reaparece na mesma altura.
        back={() => ((location.state as { daLista?: boolean } | null)?.daLista ? navigate(-1) : navigate(`${isProf ? '/profissional' : '/admin'}/clientes`))}
        title={client.nomeCompleto}
      />

      {/* Quem é: foto e desde quando, sem repetir o nome */}
      <div className="mb-6 flex items-center gap-4">
        <Avatar src={client.avatarUrl} name={client.nomeCompleto} size={64} />
        <div className="min-w-0 flex-1">
          {client.criadoEm && (
            <p className="text-sm text-ink-muted">
              {t('clienteDetalhe.clientSince')} <span className="num">{dataBR(client.criadoEm)}</span>
            </p>
          )}
          <p className="num truncate text-base font-semibold text-ink">{client.telefone ? mascaraTelefone(client.telefone) : (client.email || t('comum.semContato'))}</p>
          {client.ativo === false && <Badge tone="neutral">{t('appCliente.badgeInactive')}</Badge>}
          <ResumoFaltas clinicaId={clinicaAtivaId} clienteId={id} onAbrir={() => dispatch({ type: 'aba', tab: 'faltas' })} />
        </div>
      </div>

      {/* Tabs */}
      <Tabs<AbaFicha>
        className="mb-8"
        value={tab}
        onChange={(aba) => dispatch({ type: 'aba', tab: aba })}
        items={[
          { id: 'info', label: t('clienteDetalhe.tabInfo'), icon: <Informacoes /> },
          { id: 'agendamentos', label: t('navegacao.agendamentos'), icon: <Calendario /> },
          { id: 'produtos', label: t('navegacao.produtos'), icon: <Produtos /> },
          { id: 'pacotes', label: t('profissional.novoag.packages'), icon: <Pacotes /> },
          { id: 'orcamentos', label: t('orcamento.titulo'), icon: <Orcamentos /> },
          ...(useAuth.getState().hasPermissao('financeiro') ? [{ id: 'links' as const, label: t('navegacao.linksPagamento'), icon: <LinkPagamento /> }] : []),
          { id: 'avaliacoes', label: t('painel.reviews'), icon: <Avaliacoes /> },
          { id: 'linha', label: t('clienteDetalhe.tabLinhaTempo'), icon: <LinhaTempo /> },
          { id: 'prontuario', label: t('clienteDetalhe.tabProntuario'), icon: <Prontuario /> },
          { id: 'evolucoes', label: t('clienteDetalhe.tabEvolucoes'), icon: <Evolucao /> },
          { id: 'orientacoes', label: t('orientacoes.aba'), icon: <Orientacoes /> },
          { id: 'termos', label: t('clienteDetalhe.tabTermos'), icon: <Termos /> },
          { id: 'fotos', label: t('clienteDetalhe.tabFotos'), icon: <Fotos /> },
          { id: 'fidelidade', label: t('navegacao.fidelidade'), icon: <Fidelidade /> },
          { id: 'faltas', label: t('faltas.aba'), icon: <Faltas /> },
          // Quem abriu o prontuário: só o admin vê (LGPD).
          ...(!isProf && isAdmin()
            ? [{ id: 'acessos' as const, label: t('clienteDetalhe.tabAcessos'), icon: <Acessos /> }]
            : []),
        ]}
      />

      {tab === 'info' && (
        <InfoCliente
          client={client}
          clinicaAtivaId={clinicaAtivaId}
          copy={copy}
          onDadosSalvos={(novos) => dispatch({ type: 'dadosSalvos', dados: novos })}
        />
      )}

      {tab === 'agendamentos' && (
        <AppointmentsList
          appointments={dados.appointments}
          onAction={(agendamento) => dispatch({ type: 'acoesAgendamento', agendamento })}
        />
      )}

      {tab === 'produtos' && <ProductsList products={dados.products} onOpenDetail={(compra) => dispatch({ type: 'compra', compra })} />}

      {tab === 'pacotes' && (
        <PackagesList packages={dados.packages} onOpenDetail={openPackage} />
      )}

      {tab === 'orcamentos' && clinicaAtivaId && id && <OrcamentosCliente clinicaId={clinicaAtivaId} clienteId={id} clienteNome={client.nomeCompleto} base={isProf ? '/profissional' : '/admin'} />}
      {tab === 'links' && clinicaAtivaId && id && <LinksPagamentoCliente clinicaId={clinicaAtivaId} clienteId={id} clienteNome={client.nomeCompleto} base={isProf ? '/profissional' : '/admin'} />}

      {tab === 'avaliacoes' && (
        <EvaluationsList
          evaluations={dados.evaluations}
          onOpenDetail={(avaliacao) => dispatch({ type: 'avaliacao', avaliacao })}
        />
      )}

      {abaRestrita && <ProntuarioRestrito />}

      {tab === 'linha' && !abaRestrita && clinicaAtivaId && id && (
        <LinhaDoTempo
          clinicaId={clinicaAtivaId}
          clienteId={id}
          basePath={basePath}
          fichas={dados.fichas}
          termos={dados.termos}
          fotos={dados.fotos}
        />
      )}

      {tab === 'prontuario' && !abaRestrita && (
        <ProntuarioList
          fichas={dados.fichas}
          basePath={basePath}
          canDelete={isAdmin()}
          autoNew={autoNew}
          onOpen={(fichaId) => navigate(`${basePath}/anamnese/${fichaId}`)}
          onNew={(modeloId: string) =>
            navigate(`${basePath}/anamnese/nova?modelo=${modeloId}${agParam ? `&ag=${agParam}` : ''}`)
          }
          onChanged={load}
        />
      )}

      {tab === 'evolucoes' && !abaRestrita && clinicaAtivaId && id && <EvolucoesLista clinicaId={clinicaAtivaId} clienteId={id} basePath={basePath} />}
      {tab === 'orientacoes' && clinicaAtivaId && id && <OrientacoesCliente clinicaId={clinicaAtivaId} clienteId={id} base={isProf ? '/profissional' : '/admin'} />}

      {tab === 'termos' && !abaRestrita && (
        <TermosList
          termos={dados.termos}
          canInvalidate={isAdmin()}
          autoNew={autoNew}
          onOpen={(termoId) => navigate(`${basePath}/termo/${termoId}`)}
          onNew={(modeloId: string) =>
            navigate(`${basePath}/termo/novo?modelo=${modeloId}${agParam ? `&ag=${agParam}` : ''}`)
          }
          onChanged={load}
        />
      )}

      {tab === 'fotos' && !abaRestrita && (
        <FotosList
          fotos={dados.fotos}
          canDelete={isAdmin()}
          autoNew={autoNew}
          onOpen={(sessaoId) => navigate(`${basePath}/foto/${sessaoId}`)}
          onNew={() => navigate(`${basePath}/foto/nova${agParam ? `?ag=${agParam}` : ''}`)}
          onChanged={load}
        />
      )}

      {tab === 'fidelidade' && clinicaAtivaId && id && <ClientLoyaltyTab clinicaId={clinicaAtivaId} clienteId={id} />}
      {tab === 'faltas' && clinicaAtivaId && id && <FaltasCliente clinicaId={clinicaAtivaId} clienteId={id} clienteNome={client.nomeCompleto} base={isProf ? '/profissional' : '/admin'} />}

      {tab === 'acessos' && clinicaAtivaId && id && (
        <AcessosProntuario clinicaId={clinicaAtivaId} clienteId={id} />
      )}

      {actionAppt && (
        <AppointmentActionsModal
          appointment={actionAppt}
          basePath={basePath}
          clinicaId={clinicaAtivaId}
          actorId={userId}
          onClose={() => dispatch({ type: 'acoesAgendamento', agendamento: null })}
          onChanged={() => { dispatch({ type: 'acoesAgendamento', agendamento: null }); load(); }}
        />
      )}

      <EvaluationDetailModal evaluation={evaluationDetail} onClose={() => dispatch({ type: 'avaliacao', avaliacao: null })} />
      <ProductDetailModal product={productDetail} onClose={() => dispatch({ type: 'compra', compra: null })} />
      <PackageDetailModal
        pkg={pacote?.contrato ?? null}
        appts={pacote?.sessoes ?? []}
        loading={pacote?.carregando ?? false}
        canReceive={isAdmin()}
        onReceivePayment={(contrato) => dispatch({ type: 'receberPacote', contrato })}
        onCancel={cancelarPacote}
        onRefund={registrarReembolso}
        onSchedule={agendarSessao}
        onClose={() => dispatch({ type: 'fecharPacote' })}
      />

      <PaymentDialog
        open={!!payPackage}
        appointment={
          payPackage
            ? ({
                servicoNome: payPackage.template?.titulo ?? 'Pacote',
                valorTotal: packageAmount(payPackage),
                valorOriginal: packageAmount(payPackage),
              } as unknown as AppointmentModel)
            : null
        }
        descontoMaximoPercentual={descontoMaximoPercentual ?? 100}
        jaPagoOnline={payPackage?.valorPagoOnline}
        onClose={() => dispatch({ type: 'receberPacote', contrato: null })}
        onConfirm={handlePackagePayment}
      />
    </div>
  );
}
