// Link de pagamento (item 14.3), sem login: o token é do link. Mostra a
// clínica, os itens e o total. Aberto e no prazo, a pessoa informa o CPF (o
// Asaas exige; não fica salvo) e paga por Pix (QR e copia e cola na tela) ou
// cartão (página segura do Asaas, até N vezes). A tela confere a cada 5 s se o
// pagamento chegou. Pago, vencido ou cancelado: só a situação.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CheckCircle2, ExternalLink, Link2, ShieldCheck } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { linksPagamentoRepo } from '@/repositories/linksPagamento';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { Tabs } from '@/components/ui/Tabs';
import { PixIcon } from '@/components/icons/MarcaIcons';
import { ItensLink } from '@/features/linksPagamento/ItensLink';
import {
  TOM_STATUS_LINK,
  chaveErroPagar,
  linkPagavel,
  opcoesParcelas,
  type LinkPublico,
} from '@/features/linksPagamento/linksPagamento';
import { captureError } from '@/lib/monitoring';
import { humanizeError } from '@/lib/errors';
import { cpfValido, dataBR, mascaraCpf, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';

const Copiar = iconeSistema('copiar');

const Cartao = iconeSistema('cartao');

type Metodo = 'pix' | 'cartao_credito';
type Estado = { fase: 'carregando' } | { fase: 'erro'; msg: string } | { fase: 'pronto'; link: LinkPublico };
type Cobranca =
  | { tipo: 'pix'; transacaoId: string; payload: string; qrBase64: string }
  | { tipo: 'cartao'; transacaoId: string; url: string };

const TOKEN_RE = /^[0-9a-f-]{36}$/i;

export default function PagarLinkPage() {
  const { token = '' } = useParams<{ token: string }>();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' });
  const [metodo, setMetodo] = useState<Metodo>('pix');
  const [parcelas, setParcelas] = useState(1);
  const [cpf, setCpf] = useState('');
  const [erroCpf, setErroCpf] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const [trocando, setTrocando] = useState(false);
  const [cobranca, setCobranca] = useState<Cobranca | null>(null);

  const carregar = useCallback(async () => {
    const link = await linksPagamentoRepo.porToken(token);
    setEstado(link ? { fase: 'pronto', link } : { fase: 'erro', msg: t('pagar.erro.naoEncontrado') });
    return link;
  }, [token, t]);

  useEffect(() => {
    if (!TOKEN_RE.test(token)) {
      setEstado({ fase: 'erro', msg: t('pagar.erro.naoEncontrado') });
      return;
    }
    carregar()
      .then((link) => {
        if (link && !link.aceitaPix && link.aceitaCartao) setMetodo('cartao_credito');
      })
      .catch((e) => setEstado({ fase: 'erro', msg: humanizeError(e) }));
  }, [token, carregar, t]);

  // Com a cobrança gerada, confere a cada 5 s se o link já foi pago.
  useEffect(() => {
    if (!cobranca) return;
    let falhou = false;
    const iv = window.setInterval(() => {
      carregar()
        .then((link) => {
          if (link && link.status !== 'aberta') {
            window.clearInterval(iv);
            setCobranca(null);
          }
        })
        .catch((e) => {
          if (!falhou) captureError(e, { onde: 'pagarLink.status' });
          falhou = true;
        });
    }, 5000);
    return () => window.clearInterval(iv);
  }, [cobranca, carregar]);

  const link = estado.fase === 'pronto' ? estado.link : null;

  const pagar = async () => {
    if (!link) return;
    const doc = cpf.replace(/\D/g, '');
    if (!(cpfValido(doc) || doc.length === 14)) {
      setErroCpf(t('pagar.cpfInvalido'));
      return;
    }
    setGerando(true);
    setErro(null);
    try {
      const r = await linksPagamentoRepo.pagar(token, metodo, parcelas, doc);
      if (!r.ok) {
        if (r.code === 'already_paid' || r.code === 'link_expired' || r.code === 'link_not_payable') await carregar();
        setErro(t(chaveErroPagar(r.code)));
        return;
      }
      if (r.status === 'confirmado') {
        await carregar();
        return;
      }
      if (r.pix && r.transacaoId) {
        setCobranca({ tipo: 'pix', transacaoId: r.transacaoId, payload: r.pix.payload, qrBase64: r.pix.qrBase64 });
      } else if (r.linkPagamento && r.transacaoId) {
        setCobranca({ tipo: 'cartao', transacaoId: r.transacaoId, url: r.linkPagamento });
        window.open(r.linkPagamento, '_blank', 'noopener,noreferrer');
      } else {
        setErro(t('pagar.erro.generico'));
      }
    } catch (e) {
      setErro(humanizeError(e, t('pagar.erro.generico')));
    } finally {
      setGerando(false);
    }
  };

  const trocar = async () => {
    if (!cobranca) return;
    setTrocando(true);
    try {
      const r = await linksPagamentoRepo.trocarForma(token, cobranca.transacaoId);
      if (!r.ok) {
        if (r.code === 'already_paid') await carregar();
        toast.error(t(chaveErroPagar(r.code)));
        return;
      }
      setCobranca(null);
    } catch (e) {
      toast.error(humanizeError(e, t('pagar.erro.generico')));
    } finally {
      setTrocando(false);
    }
  };

  const copiarPix = async () => {
    if (cobranca?.tipo !== 'pix') return;
    try {
      await navigator.clipboard.writeText(cobranca.payload);
      toast.success(t('checkout.pixCopied'));
    } catch {
      toast.error(t('checkout.copyError'));
    }
  };

  const pagavel = !!link && linkPagavel(link);
  const total = link ? moeda(link.total) : '';

  return (
    <div className="min-h-dvh bg-bg px-4 py-8">
      <main className="mx-auto w-full max-w-2xl overflow-hidden rounded-3xl bg-bg-card shadow-elev">
        <div className="surface-dark flex items-center gap-4 px-6 py-5">
          {link?.clinica.logo ? (
            <img src={link.clinica.logo} alt="" loading="eager" decoding="async" className="h-12 w-12 shrink-0 rounded-full bg-white object-cover" />
          ) : (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15 text-white" aria-hidden>
              <Link2 className="h-6 w-6" />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-sm text-white/80">{link ? link.clinica.nome : t('pagar.marca')}</p>
            <h1 className="font-display text-xl font-bold text-white">
              {link?.primeiroNome ? t('pagar.titulo', { nome: link.primeiroNome }) : t('pagar.tituloSemNome')}
            </h1>
          </div>
        </div>

        <div className="p-6">
          {estado.fase === 'carregando' && (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          )}
          {estado.fase === 'erro' && <p className="text-center text-base text-ink">{estado.msg}</p>}

          {link && (
            <div className="flex flex-col gap-6">
              {link.status === 'paga' ? (
                <div className="flex flex-col items-center gap-2 text-center" role="status">
                  <CheckCircle2 className="h-10 w-10 text-status-success" aria-hidden />
                  <p className="font-display text-lg font-bold text-primary">{t('pagar.pago')}</p>
                  <p className="text-base text-ink-muted">{t('pagar.pagoTexto', { clinica: link.clinica.nome, total })}</p>
                  {link.clinica.slug && (
                    <Link to={`/c/${link.clinica.slug}`} className="link-action mt-2">{t('pagar.verClinica')}</Link>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={TOM_STATUS_LINK[link.status]}>{t(`link.status.${link.status}`)}</Badge>
                  <span className="text-sm text-ink-muted">
                    {link.status === 'aberta' ? t('pagar.validoAte', { data: dataBR(link.validade, lang) }) : t(`pagar.situacao.${link.status}`)}
                  </span>
                </div>
              )}

              <ItensLink
                itens={link.itens.map((i, n) => ({ chave: String(n), ...i }))}
                total={link.total}
              />

              {link.observacoes && (
                <div>
                  <h2 className="font-display text-lg font-bold text-primary">{t('pagar.observacoes')}</h2>
                  <p className="mt-1 whitespace-pre-line text-base text-ink">{link.observacoes}</p>
                </div>
              )}

              {link.status === 'aberta' && !pagavel && (
                <p className="text-base text-ink-muted">{t('pagar.semOnline', { clinica: link.clinica.nome })}</p>
              )}

              {pagavel && (
                <section className="flex flex-col gap-4 border-t border-divider pt-6">
                  <h2 className="font-display text-lg font-bold text-primary">{t('pagar.comoPagar')}</h2>

                  {cobranca?.tipo === 'pix' ? (
                    <div className="flex flex-col items-center text-center">
                      <div className="flex h-44 w-44 items-center justify-center overflow-hidden rounded-2xl border border-divider bg-bg-card">
                        <img
                          loading="eager"
                          decoding="async"
                          src={`data:image/png;base64,${cobranca.qrBase64}`}
                          alt={t('checkout.scanQr')}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary">
                        <Spinner size="sm" className="text-primary" />
                        {t('checkout.pixWaiting')}
                      </p>
                      <p className="eyebrow-sm mt-4 self-stretch text-left">{t('checkout.pixCode')}</p>
                      <div className="mt-1 max-h-24 w-full select-all overflow-auto break-all rounded-xl bg-bg p-3 text-left text-xs leading-relaxed text-ink-muted">
                        {cobranca.payload}
                      </div>
                      <Button className="mt-3" leftIcon={<Copiar />} onClick={copiarPix}>
                        {t('checkout.copyPix')}
                      </Button>
                    </div>
                  ) : cobranca?.tipo === 'cartao' ? (
                    <div className="flex flex-col items-center text-center">
                      <p className="inline-flex items-center gap-2 text-sm font-semibold text-primary">
                        <Spinner size="sm" className="text-primary" />
                        {t('checkout.pixWaiting')}
                      </p>
                      <p className="mt-2 text-sm text-ink-muted">{t('checkout.cardWaiting')}</p>
                      <Button
                        className="mt-4"
                        leftIcon={<ExternalLink className="h-4 w-4" />}
                        onClick={() => window.open(cobranca.url, '_blank', 'noopener,noreferrer')}
                      >
                        {t('checkout.cardOpen')}
                      </Button>
                    </div>
                  ) : (
                    <>
                      {link.aceitaPix && link.aceitaCartao && (
                        <Tabs<Metodo>
                          value={metodo}
                          onChange={(m) => {
                            setMetodo(m);
                            setErro(null);
                          }}
                          items={[
                            { id: 'pix', label: t('formaPagamento.pix'), icon: <PixIcon className="h-4 w-4" /> },
                            { id: 'cartao_credito', label: t('checkout.card'), icon: <Cartao /> },
                          ]}
                        />
                      )}
                      <p className="text-sm text-ink-muted">{metodo === 'pix' ? t('pagar.pixDica') : t('checkout.cardHint')}</p>
                      <Input
                        label={t('pagar.cpf')}
                        inputMode="numeric"
                        autoComplete="off"
                        className="num"
                        value={cpf.replace(/\D/g, '').length > 11 ? cpf : mascaraCpf(cpf)}
                        hint={t('pagar.cpfDica')}
                        error={erroCpf ?? undefined}
                        onChange={(e) => {
                          setCpf(e.target.value.replace(/[^\d./-]/g, '').slice(0, 18));
                          setErroCpf(null);
                        }}
                      />
                      {metodo === 'cartao_credito' && link.parcelasMax > 1 && (
                        <div>
                          <label className="label" htmlFor="pagar-parcelas">{t('checkout.installments')}</label>
                          <select id="pagar-parcelas" className="input-field" value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                            {opcoesParcelas(link.parcelasMax).map((n) => (
                              <option key={n} value={n}>
                                {n === 1 ? t('pagar.aVista', { valor: total }) : t('pagar.parcela', { n, valor: moeda(Math.round((link.total / n) * 100) / 100) })}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {erro && <p className="text-sm text-status-error" role="alert">{erro}</p>}
                      <Button size="lg" className="w-full" loading={gerando} onClick={pagar}>
                        {t('pagar.botao', { valor: total })}
                      </Button>
                      <p className="flex items-center justify-center gap-2 text-center text-xs text-ink-muted">
                        <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
                        {t('checkout.secure')}
                      </p>
                    </>
                  )}

                  {cobranca && (
                    <div className="flex flex-col items-center gap-1 text-center">
                      <Button variant="outline" loading={trocando} onClick={trocar}>
                        {t('checkout.changeMethod')}
                      </Button>
                      <p className="text-xs text-ink-muted">{t('checkout.changeMethodHint')}</p>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
