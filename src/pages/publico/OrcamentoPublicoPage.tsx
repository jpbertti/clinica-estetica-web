// O orçamento pelo link (item 11.2), sem login: o token é do orçamento. Abrir
// não muda nada (o leitor de e-mail abre links sozinho). Enviado e válido, a
// cliente aprova (nome completo + "Li e concordo") ou recusa (motivo
// opcional), uma vez só. Com a clínica recebendo online, escolhe na aprovação
// pagar online ou na clínica; aprovado para pagar online, a cliente logada e
// dona do orçamento paga o sinal ou o total (PagarOrcamento).
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, FileText, XCircle } from 'lucide-react';
import { orcamentosRepo } from '@/repositories/orcamentos';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { ItensOrcamento } from '@/features/orcamentos/ItensOrcamento';
import { PagarOrcamento } from '@/features/orcamentos/PagarOrcamento';
import { EscolherPagamento } from '@/features/orcamentos/EscolherPagamento';
import {
  MOTIVO_MAX,
  TOM_STATUS,
  escolhaNaAprovacao,
  nomeAceiteValido,
  podeResponder,
  type EscolhaPagamento,
  type OrcamentoPublico,
} from '@/features/orcamentos/orcamentos';
import { moeda } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { dataBR } from '@/utils/format';
import { useI18n, useT } from '@/i18n';

type Estado =
  | { fase: 'carregando' }
  | { fase: 'erro'; msg: string }
  | { fase: 'pronto'; orc: OrcamentoPublico; respondeu: boolean };

type Painel = 'aprovar' | 'recusar' | null;

export default function OrcamentoPublicoPage() {
  const { token } = useParams<{ token: string }>();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' });
  const [painel, setPainel] = useState<Painel>(null);
  const [nome, setNome] = useState('');
  const [concordo, setConcordo] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [erroNome, setErroNome] = useState<string | null>(null);
  const [escolha, setEscolha] = useState<EscolhaPagamento | null>(null);
  const [erroEscolha, setErroEscolha] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    if (!token || !/^[0-9a-f-]{36}$/i.test(token)) {
      setEstado({ fase: 'erro', msg: t('orcamento.linkInvalido') });
      return;
    }
    orcamentosRepo
      .porToken(token)
      .then((orc) => {
        if (!cancel) setEstado(orc ? { fase: 'pronto', orc, respondeu: false } : { fase: 'erro', msg: t('orcamento.linkInvalido') });
      })
      .catch((e) => {
        if (!cancel) setEstado({ fase: 'erro', msg: humanizeError(e) });
      });
    return () => {
      cancel = true;
    };
  }, [token, t]);

  const responder = async (aprovar: boolean) => {
    if (!token || estado.fase !== 'pronto') return;
    if (aprovar && !nomeAceiteValido(nome)) {
      setErroNome(t('orcamento.nomeAceiteErro'));
      return;
    }
    const pagamento = escolhaNaAprovacao(estado.orc, escolha);
    if (aprovar && pagamento === 'falta') {
      setErroEscolha(true);
      return;
    }
    setEnviando(true);
    setErroEnvio(null);
    try {
      const status = await orcamentosRepo.responder(
        token,
        aprovar
          ? { aprovar: true, nome, pagamento: pagamento === 'falta' ? null : pagamento }
          : { aprovar: false, motivo },
      );
      setEstado({ fase: 'pronto', respondeu: true, orc: { ...estado.orc, status, respondidoEm: new Date().toISOString() } });
      setPainel(null);
    } catch (e) {
      setErroEnvio(humanizeError(e));
    } finally {
      setEnviando(false);
    }
  };

  const orc = estado.fase === 'pronto' ? estado.orc : null;
  const dia = (iso: string) => dataBR(iso.slice(0, 10), lang);

  return (
    <div className="min-h-dvh bg-bg px-4 py-8">
      <main className="mx-auto w-full max-w-6xl overflow-hidden rounded-3xl bg-bg-card shadow-elev">
        <div className="surface-dark flex items-center gap-4 px-6 py-5">
          {orc?.clinica.logo ? (
            <img src={orc.clinica.logo} alt="" loading="eager" decoding="async" className="h-12 w-12 shrink-0 rounded-full bg-white object-cover" />
          ) : (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15 text-white" aria-hidden>
              <FileText className="h-6 w-6" />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-sm text-white/80">{orc ? orc.clinica.nome : t('orcamento.publicoMarca')}</p>
            <h1 className="font-display text-xl font-bold text-white">
              {orc?.clientePrimeiroNome ? t('orcamento.publicoTitulo', { nome: orc.clientePrimeiroNome }) : t('orcamento.publicoTituloSemNome')}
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

          {orc && (
            <div className="flex flex-col gap-6">
              {estado.fase === 'pronto' && estado.respondeu ? (
                <div className="flex flex-col items-center gap-2 text-center" role="status">
                  {orc.status === 'recusado' ? (
                    <XCircle className="h-10 w-10 text-ink-muted" aria-hidden />
                  ) : (
                    <CheckCircle2 className="h-10 w-10 text-status-success" aria-hidden />
                  )}
                  <p className="font-display text-lg font-bold text-primary">
                    {orc.status === 'recusado' ? t('orcamento.publicoRecusou') : t('orcamento.publicoAprovou')}
                  </p>
                  <p className="text-base text-ink-muted">
                    {orc.status === 'recusado'
                      ? t('orcamento.publicoRecusouTexto', { clinica: orc.clinica.nome })
                      : orc.status === 'aguardando_pagamento'
                        ? t('orcamento.publicoAprovouPagar')
                        : t('orcamento.publicoAprovouTexto', { clinica: orc.clinica.nome })}
                  </p>
                  {orc.status === 'aprovado' && orc.clinica.slug && (
                    <Link to={`/c/${orc.clinica.slug}`} className="link-action mt-2">
                      {t('orcamento.publicoVerClinica')}
                    </Link>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={TOM_STATUS[orc.status]}>{t(`orcamento.status.${orc.status}`)}</Badge>
                  <span className="text-sm text-ink-muted">
                    {podeResponder(orc.status)
                      ? t('orcamento.publicoValidoAte', { data: dia(orc.validade) })
                      : t(`orcamento.publicoSituacao.${orc.status}`)}
                  </span>
                  {orc.valorPagoOnline > 0 && (
                    <span className="num text-sm font-semibold text-status-success">
                      {t('orcamento.pagoOnlineValor', { valor: moeda(orc.valorPagoOnline) })}
                    </span>
                  )}
                </div>
              )}

              {orc.profissional && <p className="text-sm text-ink-muted">{t('orcamento.publicoProfissional', { nome: orc.profissional })}</p>}

              <ItensOrcamento
                itens={orc.itens.map((i, n) => ({ ...i, chave: String(n) }))}
                subtotal={orc.subtotal}
                descontoTipo={orc.descontoTipo}
                descontoValor={orc.descontoValor}
                total={orc.total}
                sinalPercentual={orc.sinalPercentual}
                valorSinal={orc.valorSinal}
              />

              {orc.observacoes && (
                <div>
                  <h2 className="font-display text-lg font-bold text-primary">{t('orcamento.publicoObservacoes')}</h2>
                  <p className="mt-1 whitespace-pre-line text-base text-ink">{orc.observacoes}</p>
                </div>
              )}

              {orc.status === 'aguardando_pagamento' && token && (
                <section className="flex flex-col gap-3 border-t border-divider pt-6">
                  <h2 className="font-display text-lg font-bold text-primary">{t('orcamento.pagarTitulo')}</h2>
                  <PagarOrcamento orc={orc} token={token} />
                </section>
              )}

              {podeResponder(orc.status) && !(estado.fase === 'pronto' && estado.respondeu) && (
                <div className="flex flex-col gap-4 border-t border-divider pt-6">
                  {painel === null && (
                    <div className="flex flex-col gap-3 sm:flex-row-reverse">
                      <Button
                        size="lg"
                        className="sm:flex-1"
                        onClick={() => {
                          setEscolha(orc.pagamentoOnline && orc.sinalPercentual == null ? 'clinica' : null);
                          setErroEscolha(false);
                          setPainel('aprovar');
                        }}
                      >
                        {t('orcamento.aprovar')}
                      </Button>
                      <Button size="lg" variant="outline" className="sm:flex-1" onClick={() => setPainel('recusar')}>
                        {t('orcamento.recusar')}
                      </Button>
                    </div>
                  )}

                  {painel === 'aprovar' && (
                    <div className="anim-swap flex flex-col gap-4">
                      <h2 className="font-display text-lg font-bold text-primary">{t('orcamento.aprovarTitulo')}</h2>
                      <Input
                        label={t('orcamento.nomeCompleto')}
                        autoComplete="name"
                        value={nome}
                        error={erroNome ?? undefined}
                        onChange={(e) => {
                          setNome(e.target.value);
                          setErroNome(null);
                        }}
                      />
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-divider bg-bg-card p-4 text-base text-ink">
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 shrink-0 accent-primary"
                          checked={concordo}
                          onChange={(e) => setConcordo(e.target.checked)}
                        />
                        <span>{t('orcamento.liEConcordo')}</span>
                      </label>
                      {orc.pagamentoOnline ? (
                        <EscolherPagamento
                          temSinal={orc.sinalPercentual != null}
                          valor={escolha}
                          erro={erroEscolha}
                          onChange={(v) => {
                            setEscolha(v);
                            setErroEscolha(false);
                          }}
                        />
                      ) : (
                        <p className="text-sm text-ink-muted">
                          {orc.sinalPercentual != null ? t('orcamento.pagamentoClinicaSinal') : t('orcamento.pagamentoClinica')}
                        </p>
                      )}
                      {erroEnvio && <p className="text-sm text-status-error" role="alert">{erroEnvio}</p>}
                      <div className="flex flex-col gap-3 sm:flex-row-reverse">
                        <Button size="lg" className="sm:flex-1" disabled={!concordo} loading={enviando} onClick={() => responder(true)}>
                          {t('orcamento.aprovarConfirmar')}
                        </Button>
                        <Button size="lg" variant="cancel" className="sm:flex-1" disabled={enviando} onClick={() => setPainel(null)}>
                          {t('comum.voltar')}
                        </Button>
                      </div>
                    </div>
                  )}

                  {painel === 'recusar' && (
                    <div className="anim-swap flex flex-col gap-4">
                      <h2 className="font-display text-lg font-bold text-primary">{t('orcamento.recusarTitulo')}</h2>
                      <div>
                        <label className="label" htmlFor="orcamento-motivo">
                          {t('orcamento.motivo')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
                        </label>
                        <textarea
                          id="orcamento-motivo"
                          rows={3}
                          maxLength={MOTIVO_MAX}
                          className="input-field resize-none"
                          value={motivo}
                          onChange={(e) => setMotivo(e.target.value)}
                        />
                      </div>
                      {erroEnvio && <p className="text-sm text-status-error" role="alert">{erroEnvio}</p>}
                      <div className="flex flex-col gap-3 sm:flex-row-reverse">
                        <Button size="lg" variant="danger" className="sm:flex-1" loading={enviando} onClick={() => responder(false)}>
                          {t('orcamento.recusarConfirmar')}
                        </Button>
                        <Button size="lg" variant="cancel" className="sm:flex-1" disabled={enviando} onClick={() => setPainel(null)}>
                          {t('comum.voltar')}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
