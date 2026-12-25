// O link de pagamento (item 14.3): situação, quem paga, itens e as ações.
// Aberto: Copiar link, Enviar no WhatsApp e Cancelar (vencido também cancela,
// para limpar a cobrança pendente no Asaas). Pago: como foi pago, o que ficou
// para devolver e os produtos "a entregar" com o botão Entregar.
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Ban, ExternalLink, PackageCheck } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { linksPagamentoRepo, type ItemLink } from '@/repositories/linksPagamento';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { hojeLocal } from '@/features/financeiro/despesas';
import { ItensLink } from '@/features/linksPagamento/ItensLink';
import {
  TOM_STATUS_LINK,
  acoesDoLink,
  diasEntre,
  linkCobranca,
  mensagemLink,
  statusEfetivo,
} from '@/features/linksPagamento/linksPagamento';
import { humanizeError } from '@/lib/errors';
import { linkWhatsApp } from '@/utils/links';
import { dataBR, dataHoraBR, mascaraTelefone, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { copiarTexto } from '@/lib/copiar';
import { ATUALIZA_SOZINHA } from '@/lib/queryClient';

const CopiarLink = iconeSistema('copiar-link');
const Usuario = iconeSistema('user');

export default function AdminLinkPagamentoPage() {
  const navigate = useNavigate();
  const { pathname, state } = useLocation() as { pathname: string; state: { novo?: boolean } | null };
  const base = pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const { id = '' } = useParams<{ id: string }>();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const qc = useQueryClient();
  const clinica = useAuth((s) => s.clinicasAcessiveis.find((c) => c.clinicaId === s.clinicaAtivaId));
  const podeEntregar = useAuth((s) => s.hasPermissao)('vender_produtos');
  const { nomeComercial } = useAppConfig();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [perguntaCancelar, setPerguntaCancelar] = useState(false);
  const [entregar, setEntregar] = useState<ItemLink | null>(null);
  const hoje = hojeLocal();

  const { data: l, isLoading } = useQuery({
    ...ATUALIZA_SOZINHA,
    queryKey: ['linksPagamento', 'detalhe', id],
    enabled: !!id,
    queryFn: () => linksPagamentoRepo.obter(id),
  });

  if (isLoading) return <Loading variant="detalhe" linhas={4} />;
  if (!l) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={() => navigate(`${base}/links-pagamento`)} title={t('link.titulo')} />
        <EmptyState title={t('link.naoEncontrado')} />
      </div>
    );
  }

  const status = statusEfetivo(l.status, l.validade, hoje);
  const acoes = acoesDoLink(status);
  const url = linkCobranca(window.location.origin, l.token);
  const whats = linkWhatsApp(l.telefone);
  const dias = diasEntre(hoje, l.validade);
  const atualizar = () => qc.invalidateQueries({ queryKey: ['linksPagamento'] });

  const rodar = async (chave: string, fn: () => Promise<void>) => {
    setOcupado(chave);
    try {
      await fn();
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setOcupado(null);
    }
  };

  const copiar = () =>
    rodar('copiar', async () => {
      await copiarTexto(url, t('link.copiado'));
    });

  const enviarWhatsApp = () => {
    if (!whats) return;
    const texto = mensagemLink(t('link.whatsTexto'), {
      nome: l.nome,
      clinica: clinica?.nome ?? nomeComercial ?? '',
      total: moeda(l.total),
      validade: dataBR(l.validade, lang),
      link: url,
    });
    window.open(`${whats}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  };

  const cancelar = () =>
    rodar('cancelar', async () => {
      await linksPagamentoRepo.cancelar(l.id);
      setPerguntaCancelar(false);
      toast.success(t('link.cancelado'));
      await atualizar();
    });

  const confirmarEntrega = () => {
    if (!entregar) return;
    const item = entregar;
    void rodar('entregar', async () => {
      await linksPagamentoRepo.entregar(item.id);
      setEntregar(null);
      toast.success(t('link.entregue'));
      await atualizar();
    });
  };

  const prazo =
    status === 'aberta'
      ? dias === 0
        ? t('link.venceHoje')
        : t(dias === 1 ? 'link.validoAteFaltaDia' : 'link.validoAteFaltamDias', { data: dataBR(l.validade, lang), dias })
      : null;

  const extraItem = (i: ItemLink) => {
    if (i.tipo === 'agendamento' && l.status === 'paga') {
      return i.valorPago > 0 ? (
        <Badge className="mt-1" tone="success">{t('appCliente.pkg.paidOnline')}</Badge>
      ) : (
        <Badge className="mt-1" tone="warning">{t('link.naoAplicado')}</Badge>
      );
    }
    if (i.tipo !== 'produto' || l.status !== 'paga') return undefined;
    if (i.entregueEm) return <p className="mt-1 text-sm text-status-success">{t('link.entregueEm', { data: dataBR(i.entregueEm, lang) })}</p>;
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Badge tone="warning">{t('link.aEntregar')}</Badge>
        {podeEntregar && (
          <Button size="sm" variant="outline" leftIcon={<PackageCheck className="h-4 w-4" />} onClick={() => setEntregar(i)}>
            {t('link.entregar')}
          </Button>
        )}
      </div>
    );
  };

  const formaPaga = l.pagamento
    ? l.pagamento.metodo === 'pix'
      ? t('formaPagamento.pix')
      : l.pagamento.parcelas > 1
        ? t('link.cartaoParcelado', { n: l.pagamento.parcelas })
        : t('link.cartao')
    : null;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate(`${base}/links-pagamento`)} title={t('link.tituloDe', { nome: l.nome })} />

      <div className="flex flex-col gap-6">
        {state?.novo && status === 'aberta' && (
          <p className="rounded-2xl bg-soft-green p-4 text-sm text-ink" role="status">{t('link.criadoDica')}</p>
        )}

        <section className="rounded-2xl bg-bg-card p-4 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TOM_STATUS_LINK[status]}>{t(`link.status.${status}`)}</Badge>
            {prazo && <span className={dias <= 2 ? 'text-sm text-status-warning' : 'text-sm text-ink-muted'}>{prazo}</span>}
          </div>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="eyebrow-sm">{t('link.quemPaga')}</dt>
              <dd className="text-ink">
                {l.nome}
                {l.telefone && <span className="num text-ink-muted"> · {mascaraTelefone(l.telefone)}</span>}
              </dd>
            </div>
            {l.profissionalNome && (
              <div>
                <dt className="eyebrow-sm">{t('link.responsavel')}</dt>
                <dd className="text-ink">{l.profissionalNome}</dd>
              </div>
            )}
            <div>
              <dt className="eyebrow-sm">{t('link.formas')}</dt>
              <dd className="text-ink">
                {[l.aceitaPix && t('formaPagamento.pix'), l.aceitaCartao && (l.parcelasMax > 1 ? t('link.cartaoAte', { n: l.parcelasMax }) : t('link.cartao'))]
                  .filter(Boolean)
                  .join(' · ')}
              </dd>
            </div>
            <div>
              <dt className="eyebrow-sm">{t('link.validade')}</dt>
              <dd className="num text-ink">{dataBR(l.validade, lang)}</dd>
            </div>
            <div>
              <dt className="eyebrow-sm">{t('link.criadoRotulo')}</dt>
              <dd className="num text-ink">
                {dataHoraBR(l.criadoEm)}
                {l.criadoPorNome && <span className="text-ink-muted"> · {l.criadoPorNome}</span>}
              </dd>
            </div>
            {l.pagoEm && (
              <div>
                <dt className="eyebrow-sm">{t('link.pagoEm')}</dt>
                <dd className="num text-ink">
                  {dataHoraBR(l.pagoEm)}
                  {formaPaga && <span className="text-ink-muted"> · {formaPaga}</span>}
                </dd>
              </div>
            )}
            {l.canceladoEm && (
              <div>
                <dt className="eyebrow-sm">{t('link.canceladoEm')}</dt>
                <dd className="num text-ink">{dataHoraBR(l.canceladoEm)}</dd>
              </div>
            )}
          </dl>
          {l.pagamento && l.pagamento.devolver > 0 && (
            <p className="mt-3 rounded-xl bg-status-warning/10 p-3 text-sm text-ink" role="alert">
              {t('link.devolver', { valor: moeda(l.pagamento.devolver) })}
            </p>
          )}
          {l.clienteId && (
            <Button
              className="mt-3"
              size="sm"
              variant="text"
              leftIcon={<Usuario className="h-4 w-4" />}
              onClick={() => navigate(`${base}/clientes/${l.clienteId}`)}
            >
              {t('link.verFicha')}
            </Button>
          )}

          {(acoes.enviar || acoes.cancelar) && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-divider pt-4">
              {acoes.enviar && whats && (
                <Button leftIcon={<WhatsAppIcon className="h-4 w-4" />} onClick={enviarWhatsApp}>
                  {t('link.enviarWhatsapp')}
                </Button>
              )}
              {acoes.enviar && (
                <Button variant="outline" leftIcon={<CopiarLink className="h-4 w-4" />} loading={ocupado === 'copiar'} onClick={copiar}>
                  {t('link.copiar')}
                </Button>
              )}
              {acoes.enviar && (
                <Button variant="outline" leftIcon={<ExternalLink className="h-4 w-4" />} onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}>
                  {t('link.verPagina')}
                </Button>
              )}
              {acoes.cancelar && (
                <Button variant="text" className="text-status-error" leftIcon={<Ban className="h-4 w-4" />} onClick={() => setPerguntaCancelar(true)}>
                  {t('link.cancelar')}
                </Button>
              )}
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-3 font-display text-xl font-bold text-primary">{t('link.itens')}</h2>
          <ItensLink
            itens={l.itens.map((i) => ({
              chave: i.id,
              tipo: i.tipo,
              nome: i.nome,
              quantidade: i.quantidade,
              valorUnitario: i.valorUnitario,
              valorTotal: i.valorTotal,
              extra: extraItem(i),
            }))}
            total={l.total}
          />
        </section>

        {l.observacoes && (
          <section className="rounded-2xl bg-bg-card p-4 shadow-card">
            <p className="eyebrow-sm">{t('link.observacoes')}</p>
            <p className="mt-1 whitespace-pre-line text-sm text-ink">{l.observacoes}</p>
          </section>
        )}
      </div>

      <ConfirmDialog
        open={perguntaCancelar}
        variant="danger"
        title={t('link.cancelarTitulo')}
        message={t('link.cancelarTexto')}
        confirmLabel={t('link.cancelarConfirmar')}
        loading={ocupado === 'cancelar'}
        onConfirm={cancelar}
        onCancel={() => setPerguntaCancelar(false)}
      />
      <ConfirmDialog
        open={!!entregar}
        title={t('link.entregarTitulo')}
        message={entregar ? t('link.entregarTexto', { nome: entregar.nome, n: entregar.quantidade }) : ''}
        confirmLabel={t('link.entregar')}
        loading={ocupado === 'entregar'}
        onConfirm={confirmarEntrega}
        onCancel={() => setEntregar(null)}
      />
    </div>
  );
}
