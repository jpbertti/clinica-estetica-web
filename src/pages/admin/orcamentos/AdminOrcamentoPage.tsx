// O orçamento (item 11.2): situação, itens, totais e as ações de cada fase.
// Rascunho: Editar e Enviar. Enviado: WhatsApp, Copiar link, Enviar de novo.
// Sempre: Duplicar e Imprimir (A4). Cancelar enquanto espera resposta.
// Aprovado: os produtos ficam "a entregar" até a equipe tocar em Entregar.
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Ban, PackageCheck, Pencil, Printer, Send } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { orcamentosRepo, type ItemOrcamento } from '@/repositories/orcamentos';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { planErrorMessage } from '@/features/flags/planErrors';
import { hojeLocal } from '@/features/financeiro/despesas';
import { ItensOrcamento } from '@/features/orcamentos/ItensOrcamento';
import { OrcamentoPrint } from '@/features/orcamentos/OrcamentoPrint';
import { EntregarProdutoModal } from '@/features/orcamentos/EntregarProdutoModal';
import {
  TOM_STATUS,
  acoesDoStatus,
  diasParaVencer,
  linkOrcamento,
  mensagemWhatsApp,
  pagamentoDoItem,
  tituloItens,
  valorSinal,
} from '@/features/orcamentos/orcamentos';
import { humanizeError } from '@/lib/errors';
import { linkWhatsApp } from '@/utils/links';
import { dataBR, dataHoraBR, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { copiarTexto } from '@/lib/copiar';

const Copiar = iconeSistema('copiar');
const CopiarLink = iconeSistema('copiar-link');
const Pacotes = iconeSistema('vazio-pacotes');

type Pergunta = 'cancelar' | 'duplicar' | null;

export default function AdminOrcamentoPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const { id = '' } = useParams<{ id: string }>();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const qc = useQueryClient();
  const clinica = useAuth((s) => s.clinicasAcessiveis.find((c) => c.clinicaId === s.clinicaAtivaId));
  const { nomeComercial, logoUrl } = useAppConfig();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [pergunta, setPergunta] = useState<Pergunta>(null);
  const [entregar, setEntregar] = useState<ItemOrcamento | null>(null);
  const hoje = hojeLocal();

  const { data: o, isLoading } = useQuery({
    queryKey: ['orcamentos', 'detalhe', id],
    enabled: !!id,
    queryFn: () => orcamentosRepo.obter(id),
  });

  if (isLoading) return <Loading variant="detalhe" linhas={4} />;
  if (!o) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={() => navigate(`${base}/orcamentos`)} title={t('orcamento.titulo')} />
        <EmptyState title={t('orcamento.naoEncontrado')} />
      </div>
    );
  }

  const dias = diasParaVencer(o.validade, hoje);
  const vencido = dias < 0;
  const acoes = acoesDoStatus(o.status, vencido);
  const link = linkOrcamento(window.location.origin, o.token);
  const whats = linkWhatsApp(o.clienteTelefone);

  const atualizar = () => qc.invalidateQueries({ queryKey: ['orcamentos'] });

  const rodar = async (chave: string, fn: () => Promise<void>) => {
    setOcupado(chave);
    try {
      await fn();
    } catch (e) {
      toast.error(planErrorMessage(e) ?? humanizeError(e));
    } finally {
      setOcupado(null);
    }
  };

  const enviar = () =>
    rodar('enviar', async () => {
      await orcamentosRepo.enviar(o.id);
      toast.success(o.status === 'rascunho' ? t('orcamento.enviado') : t('orcamento.reenviado'));
      await atualizar();
    });

  const copiar = () =>
    rodar('copiar', async () => {
      await copiarTexto(link, t('orcamento.linkCopiado'));
    });

  const abrirWhatsApp = () => {
    if (!whats) return;
    const texto = mensagemWhatsApp(t(o.status === 'rascunho' ? 'orcamento.whatsEnvio' : 'orcamento.whatsLembrete'), {
      cliente: o.clienteNome,
      clinica: clinica?.nome ?? nomeComercial ?? '',
      validade: dataBR(o.validade, lang),
      total: moeda(o.total),
      link,
    });
    window.open(`${whats}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  };

  const cancelar = () =>
    rodar('cancelar', async () => {
      await orcamentosRepo.cancelar(o.id);
      setPergunta(null);
      toast.success(t('orcamento.cancelado'));
      await atualizar();
    });

  const duplicar = () =>
    rodar('duplicar', async () => {
      const novo = await orcamentosRepo.duplicar(o.id);
      setPergunta(null);
      toast.success(t('orcamento.duplicado'));
      await atualizar();
      navigate(`${base}/orcamentos/${novo}/editar`);
    });

  const confirmarEntrega = (forma: string | null, parcelas: number) => {
    if (!entregar) return;
    const item = entregar;
    void rodar('entregar', async () => {
      await orcamentosRepo.entregar(item.id, forma, parcelas);
      setEntregar(null);
      toast.success(t('orcamento.entregue'));
      await atualizar();
    });
  };

  const prazo = vencido
    ? t('orcamento.venceuEm', { data: dataBR(o.validade, lang) })
    : dias === 0
      ? t('orcamento.venceHoje')
      : t(dias === 1 ? 'orcamento.validoAteFaltaDia' : 'orcamento.validoAteFaltamDias', { data: dataBR(o.validade, lang), dias });
  const esperando = o.status === 'enviado' || o.status === 'aguardando_pagamento';

  const extraItem = (i: ItemOrcamento) => {
    if (i.tipo !== 'produto' || o.status !== 'aprovado') return undefined;
    if (i.entregueEm) {
      return <p className="mt-1 text-sm text-status-success">{t('orcamento.entregueEm', { data: dataBR(i.entregueEm, lang) })}</p>;
    }
    const pg = pagamentoDoItem(i);
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Badge tone="warning">{t('orcamento.aEntregar')}</Badge>
        {pg.todoOnline ? (
          <Badge tone="success">{t('appCliente.pkg.paidOnline')}</Badge>
        ) : pg.pago > 0 ? (
          <Badge tone="info">{t('orcamento.pagoOnlineValor', { valor: moeda(pg.pago) })}</Badge>
        ) : null}
        <Button size="sm" variant="outline" leftIcon={<PackageCheck className="h-4 w-4" />} onClick={() => setEntregar(i)}>
          {t('orcamento.entregar')}
        </Button>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate(`${base}/orcamentos`)}
        title={t('orcamento.tituloDe', { nome: o.clienteNome })}
        actions={
          <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()} aria-label={t('orcamento.imprimir')}>
            <span className="hidden sm:inline">{t('orcamento.imprimir')}</span>
          </Button>
        }
      />

      <div className="flex flex-col gap-6">
        <section className="rounded-2xl bg-bg-card p-4 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TOM_STATUS[o.status]}>{t(`orcamento.status.${o.status}`)}</Badge>
            {esperando && <span className={vencido || dias <= 3 ? 'text-sm text-status-warning' : 'text-sm text-ink-muted'}>{prazo}</span>}
          </div>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            {o.profissionalNome && (
              <div>
                <dt className="eyebrow-sm">{t('orcamento.responsavel')}</dt>
                <dd className="text-ink">{o.profissionalNome}</dd>
              </div>
            )}
            <div>
              <dt className="eyebrow-sm">{t('orcamento.validade')}</dt>
              <dd className="num text-ink">{dataBR(o.validade, lang)}</dd>
            </div>
            {o.enviadoEm && (
              <div>
                <dt className="eyebrow-sm">{t('orcamento.enviadoEm')}</dt>
                <dd className="num text-ink">{dataHoraBR(o.enviadoEm)}</dd>
              </div>
            )}
            {o.respondidoEm && (
              <div>
                <dt className="eyebrow-sm">{t('orcamento.respondidoEm')}</dt>
                <dd className="num text-ink">{dataHoraBR(o.respondidoEm)}</dd>
              </div>
            )}
          </dl>
          {o.aceiteNome && (
            <p className="mt-3 text-sm text-ink">
              {t('orcamento.aprovadoPor', { nome: o.aceiteNome })}
              {o.pagamentoEscolha && ` · ${t(`orcamento.pagamento.${o.pagamentoEscolha}`)}`}
            </p>
          )}
          {o.status === 'recusado' && (
            <p className="mt-3 text-sm text-ink">
              {o.recusaMotivo ? t('orcamento.recusadoMotivo', { motivo: o.recusaMotivo }) : t('orcamento.recusadoSemMotivo')}
            </p>
          )}
          {o.pacoteContratadoId && (
            <Button
              className="mt-3"
              size="sm"
              variant="text"
              leftIcon={<Pacotes className="h-4 w-4" />}
              onClick={() => navigate(`${base}/clientes/${o.clienteId}?tab=pacotes`)}
            >
              {t('orcamento.verPlano')}
            </Button>
          )}

          <div className="mt-4 flex flex-wrap gap-2 border-t border-divider pt-4">
            {acoes.editar && (
              <Button variant="outline" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => navigate(`${base}/orcamentos/${o.id}/editar`)}>
                {t('orcamento.editarBotao')}
              </Button>
            )}
            {acoes.enviar && (
              <Button leftIcon={<Send className="h-4 w-4" />} loading={ocupado === 'enviar'} onClick={enviar}>
                {o.status === 'rascunho' ? t('orcamento.enviar') : t('orcamento.enviarDeNovo')}
              </Button>
            )}
            {acoes.lembrar && whats && (
              <Button variant="outline" leftIcon={<WhatsAppIcon className="h-4 w-4" />} onClick={abrirWhatsApp}>
                {t('orcamento.whatsapp')}
              </Button>
            )}
            {acoes.copiarLink && (
              <Button variant="outline" leftIcon={<CopiarLink className="h-4 w-4" />} loading={ocupado === 'copiar'} onClick={copiar}>
                {t('orcamento.copiarLink')}
              </Button>
            )}
            {acoes.duplicar && (
              <Button variant="outline" leftIcon={<Copiar className="h-4 w-4" />} onClick={() => setPergunta('duplicar')}>
                {t('orcamento.duplicar')}
              </Button>
            )}
            {acoes.cancelar && (
              <Button variant="text" className="text-status-error" leftIcon={<Ban className="h-4 w-4" />} onClick={() => setPergunta('cancelar')}>
                {t('orcamento.cancelar')}
              </Button>
            )}
          </div>
          {o.status === 'rascunho' && <p className="mt-2 text-xs text-ink-muted">{t('orcamento.enviarDica')}</p>}
        </section>

        <section>
          <h2 className="mb-3 font-display text-xl font-bold text-primary">{t(tituloItens(o.itens))}</h2>
          <ItensOrcamento
            itens={o.itens.map((i) => ({
              chave: i.id,
              tipo: i.tipo,
              nome: i.nome,
              quantidade: i.quantidade,
              valorUnitario: i.valorUnitario,
              valorBruto: i.valorBruto,
              servicos: i.servicos,
              extra: extraItem(i),
            }))}
            subtotal={o.subtotal}
            descontoTipo={o.descontoTipo}
            descontoValor={o.descontoValor}
            total={o.total}
            sinalPercentual={o.sinalPercentual}
            valorSinal={valorSinal(o.total, o.sinalPercentual)}
          />
        </section>

        {(o.observacoes || o.notaInterna) && (
          <section className="grid gap-4 sm:grid-cols-2">
            {o.observacoes && (
              <div className="rounded-2xl bg-bg-card p-4 shadow-card">
                <p className="eyebrow-sm">{t('orcamento.observacoes')}</p>
                <p className="mt-1 whitespace-pre-line text-sm text-ink">{o.observacoes}</p>
              </div>
            )}
            {o.notaInterna && (
              <div className="rounded-2xl bg-bg-card p-4 shadow-card">
                <p className="eyebrow-sm">{t('orcamento.notaInterna')}</p>
                <p className="mt-1 whitespace-pre-line text-sm text-ink">{o.notaInterna}</p>
              </div>
            )}
          </section>
        )}

        {o.status !== 'rascunho' && (
          <p className="flex items-center gap-2 text-xs text-ink-muted">
            <Copiar />
            {t('orcamento.travadoDica')}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={pergunta === 'cancelar'}
        variant="danger"
        title={t('orcamento.cancelarTitulo')}
        message={t('orcamento.cancelarTexto')}
        confirmLabel={t('orcamento.cancelarConfirmar')}
        loading={ocupado === 'cancelar'}
        onConfirm={cancelar}
        onCancel={() => setPergunta(null)}
      />
      <ConfirmDialog
        open={pergunta === 'duplicar'}
        title={t('orcamento.duplicarTitulo')}
        message={esperando ? t('orcamento.duplicarTextoCancela') : t('orcamento.duplicarTexto')}
        confirmLabel={t('orcamento.duplicar')}
        loading={ocupado === 'duplicar'}
        onConfirm={duplicar}
        onCancel={() => setPergunta(null)}
      />
      <EntregarProdutoModal
        key={entregar?.id ?? 'nenhum'}
        item={entregar}
        entregando={ocupado === 'entregar'}
        onFechar={() => setEntregar(null)}
        onEntregar={confirmarEntrega}
      />
      {/* Só aparece na impressão (A4). */}
      <OrcamentoPrint orcamento={o} clinicaNome={nomeComercial ?? clinica?.nome} logoUrl={logoUrl} />
    </div>
  );
}
