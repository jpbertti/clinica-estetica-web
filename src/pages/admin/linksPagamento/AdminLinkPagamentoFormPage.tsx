// Novo link de pagamento (item 14.3). Para quem: uma cliente cadastrada ou
// qualquer pessoa (nome e telefone). Itens: agendamentos marcados da cliente
// (o valor que falta pagar), produtos do catálogo (quantidade e preço) e itens
// livres (descrição e valor). Responsável opcional (comissão dos produtos),
// Pix e/ou cartão (até N vezes), validade de 1 a 30 dias. O total é uma
// prévia: o banco recalcula ao criar. Abre do menu ou da ficha (?cliente=<id>).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CalendarDays, Link2, Minus, Plus, Trash2 } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { linksPagamentoRepo, type AgendamentoEmAberto } from '@/repositories/linksPagamento';
import { pagamentosRepo } from '@/repositories/pagamentos';
import { productsRepo } from '@/repositories/products';
import { professionalsRepo } from '@/repositories/professionals';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Button } from '@/components/ui/Button';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Tabs } from '@/components/ui/Tabs';
import { hojeLocal } from '@/features/financeiro/despesas';
import { CatalogoModal, type ItemCatalogo } from '@/features/orcamentos/CatalogoModal';
import { EscolherCliente, type ClienteEscolhida } from '@/features/orcamentos/EscolherCliente';
import { IconeItemLink } from '@/features/linksPagamento/ItensLink';
import {
  ITENS_MAX,
  NOME_ITEM_MAX,
  OBSERVACOES_MAX,
  QUANTIDADE_MAX,
  VALIDADE_MAX_DIAS,
  VALIDADE_PADRAO_DIAS,
  opcoesParcelas,
  somarDias,
  totalDoRascunho,
  validarLink,
  type ErrosLink,
  type ItemRascunhoLink,
} from '@/features/linksPagamento/linksPagamento';
import { humanizeError } from '@/lib/errors';
import { dataHoraBR, mascaraTelefone, moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { cn } from '@/lib/cn';
import { focarPrimeiroErro } from '@/lib/focarErro';

const ValorLivre = iconeSistema('valor-livre');
const Adicionar = iconeSistema('adicionar');
const Agendar = iconeSistema('calendario-agendar');
const LinkPagamento = iconeSistema('link-pagamento');

let seq = 0;
const novaChave = () => `l${++seq}`;
type Quem = 'cliente' | 'avulsa';

export default function AdminLinkPagamentoFormPage() {
  const navigate = useNavigate();
  const { pathname, state } = useLocation() as { pathname: string; state: { clienteNome?: string } | null };
  const base = pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const [params] = useSearchParams();
  const t = useT();
  const qc = useQueryClient();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const cId = clinicaAtivaId as string;
  const hoje = hojeLocal();

  const clienteDaFicha = params.get('cliente');
  const agendamentoDaAgenda = params.get('agendamento');
  const [quem, setQuem] = useState<Quem>('cliente');
  const [cliente, setCliente] = useState<ClienteEscolhida | null>(
    clienteDaFicha && state?.clienteNome ? { id: clienteDaFicha, nome: state.clienteNome } : null,
  );
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [profissionalId, setProfissionalId] = useState('');
  const [itens, setItens] = useState<ItemRascunhoLink[]>([]);
  const [aceitaPix, setAceitaPix] = useState(true);
  const [aceitaCartao, setAceitaCartao] = useState(true);
  const [parcelasMax, setParcelasMax] = useState(1);
  const [validade, setValidade] = useState(somarDias(hoje, VALIDADE_PADRAO_DIAS));
  const [observacoes, setObservacoes] = useState('');
  const [erros, setErros] = useState<ErrosLink>({});
  const [modal, setModal] = useState<'agendamento' | 'produto' | null>(null);
  const [salvando, setSalvando] = useState(false);

  const { data: cfg, isLoading: carregandoCfg } = useQuery({
    queryKey: ['linksPagamento', 'config', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => pagamentosRepo.getConfig(cId),
  });
  const { data: produtos = [] } = useQuery({
    queryKey: ['linksPagamento', 'produtos', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => productsRepo.list(cId, true),
  });
  const { data: equipe = [] } = useQuery({
    queryKey: ['linksPagamento', 'equipe', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => professionalsRepo.list(cId, false),
  });
  const clienteId = quem === 'cliente' ? (cliente?.id ?? null) : null;
  const { data: agendamentos = [], isFetching: buscandoAg } = useQuery({
    queryKey: ['linksPagamento', 'agendamentos', clinicaAtivaId, clienteId],
    enabled: !!clinicaAtivaId && !!clienteId,
    queryFn: () => linksPagamentoRepo.agendamentosEmAberto(cId, clienteId as string),
  });

  // Vindo da agenda (?agendamento=): o agendamento entra sozinho, uma vez.
  const jaPreencheu = useRef(false);
  useEffect(() => {
    if (jaPreencheu.current || !agendamentoDaAgenda) return;
    const a = agendamentos.find((x) => x.id === agendamentoDaAgenda);
    if (!a) return;
    jaPreencheu.current = true;
    setItens((l) => [...l, { chave: novaChave(), tipo: 'agendamento', refId: a.id, nome: `${a.servicoNome} · ${dataHoraBR(a.dataHora)}`, quantidade: 1, valorUnitario: a.aPagar }]);
  }, [agendamentos, agendamentoDaAgenda]);

  const online = !!cfg && cfg.ativo && cfg.provedor === 'asaas';
  const podePix = !!cfg?.aceitaPix;
  const podeCartao = !!cfg?.aceitaCartao;
  const pix = aceitaPix && podePix;
  const cartao = aceitaCartao && podeCartao;
  const total = useMemo(() => totalDoRascunho(itens), [itens]);
  const limpar = (k: keyof ErrosLink) => erros[k] && setErros((e) => ({ ...e, [k]: undefined }));

  const trocarQuem = (q: Quem) => {
    setQuem(q);
    // Agendamento só vale para a cliente cadastrada.
    if (q === 'avulsa') setItens((l) => l.filter((i) => i.tipo !== 'agendamento'));
    setErros({});
  };
  const trocarCliente = (c: ClienteEscolhida | null) => {
    setCliente(c);
    setItens((l) => l.filter((i) => i.tipo !== 'agendamento'));
    limpar('quem');
  };
  const adicionar = (i: Omit<ItemRascunhoLink, 'chave'>) => {
    setItens((l) => (l.length >= ITENS_MAX ? l : [...l, { ...i, chave: novaChave() }]));
    setModal(null);
    limpar('itens');
  };
  const adicionarAgendamento = (a: AgendamentoEmAberto) =>
    adicionar({ tipo: 'agendamento', refId: a.id, nome: `${a.servicoNome} · ${dataHoraBR(a.dataHora)}`, quantidade: 1, valorUnitario: a.aPagar });
  const adicionarProduto = (p: ItemCatalogo) =>
    adicionar({ tipo: 'produto', refId: p.refId, nome: p.nome, quantidade: 1, valorUnitario: p.valorUnitario });
  const mudar = (chave: string, m: Partial<ItemRascunhoLink>) => {
    setItens((l) => l.map((i) => (i.chave === chave ? { ...i, ...m } : i)));
    limpar('itens');
  };
  const remover = (chave: string) => setItens((l) => l.filter((i) => i.chave !== chave));

  const voltar = () => navigate(clienteDaFicha ? `${base}/clientes/${clienteDaFicha}` : `${base}/links-pagamento`);

  const criar = async () => {
    const e = validarLink(
      { clienteId, nome, telefone, itens, aceitaPix: pix, aceitaCartao: cartao, validade, observacoes },
      hoje,
    );
    if (quem === 'cliente' && !clienteId) e.quem = 'link.erro.cliente';
    setErros(e);
    if (Object.values(e).some(Boolean)) {
      toast.error(t('link.erroConfira'));
      focarPrimeiroErro();
      return;
    }
    setSalvando(true);
    try {
      const { id } = await linksPagamentoRepo.criar({
        clinicaId: cId,
        clienteId,
        nome,
        telefone,
        profissionalId: profissionalId || null,
        itens,
        aceitaPix: pix,
        aceitaCartao: cartao,
        parcelasMax,
        validade,
        observacoes,
      });
      toast.success(t('link.criado'));
      await qc.invalidateQueries({ queryKey: ['linksPagamento'] });
      navigate(`${base}/links-pagamento/${id}`, { replace: true, state: { novo: true } });
    } catch (err) {
      toast.error(humanizeError(err, t('link.erroCriar')));
    } finally {
      setSalvando(false);
    }
  };

  if (carregandoCfg) return <Loading variant="detalhe" linhas={4} />;
  if (!online || (!podePix && !podeCartao)) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={voltar} title={t('link.novo')} />
        <EmptyState
          icon={<Link2 className="h-6 w-6" />}
          title={t('link.semOnline')}
          description={t('link.semOnlineTexto')}
          action={
            base === '/admin' ? (
              <Button onClick={() => navigate('/admin/configuracoes/pagamentos')}>{t('link.ligarOnline')}</Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  const jaNoLink = new Set(itens.filter((i) => i.tipo === 'agendamento').map((i) => i.refId));
  const livresDoModal = agendamentos.filter((a) => !jaNoLink.has(a.id));

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={voltar} title={t('link.novo')} />

      <div className="flex flex-col gap-8">
        <section>
          <p className="eyebrow">{t('link.paraQuemEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('link.paraQuem')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <Tabs<Quem>
              value={quem}
              onChange={trocarQuem}
              items={[
                { id: 'cliente', label: t('link.quem.cliente') },
                { id: 'avulsa', label: t('link.quem.avulsa') },
              ]}
            />
            {quem === 'cliente' ? (
              <EscolherCliente clinicaId={cId} valor={cliente} onChange={trocarCliente} erro={erros.quem ? t(erros.quem) : undefined} />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t('link.nome')}
                  autoComplete="off"
                  maxLength={120}
                  value={nome}
                  error={erros.quem ? t(erros.quem) : undefined}
                  onChange={(e) => {
                    setNome(e.target.value);
                    limpar('quem');
                  }}
                />
                <Input
                  label={t('link.telefone')}
                  type="tel"
                  inputMode="tel"
                  className="num"
                  value={mascaraTelefone(telefone)}
                  hint={t('link.telefoneDica')}
                  error={erros.telefone ? t(erros.telefone) : undefined}
                  onChange={(e) => {
                    setTelefone(e.target.value.replace(/\D/g, '').slice(0, 13));
                    limpar('telefone');
                  }}
                />
              </div>
            )}
            <div>
              <label className="label" htmlFor="link-responsavel">
                {t('link.responsavel')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </label>
              <select
                id="link-responsavel"
                className="input-field"
                value={profissionalId}
                onChange={(e) => setProfissionalId(e.target.value)}
              >
                <option value="">{t('link.semResponsavel')}</option>
                {equipe.map((p) => (
                  <option key={p.id} value={p.id}>{p.nomeCompleto}</option>
                ))}
              </select>
              <p className="mt-1 text-xs text-ink-muted">{t('link.responsavelDica')}</p>
            </div>
          </div>
        </section>

        <section>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <p className="eyebrow">{t('link.itensEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('link.itens')}</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {quem === 'cliente' && (
                <Button
                  variant="outline"
                  leftIcon={<Agendar className="h-4 w-4" />}
                  disabled={!clienteId}
                  title={!clienteId ? t('link.agendamentoDica') : undefined}
                  onClick={() => setModal('agendamento')}
                >
                  {t('link.addAgendamento')}
                </Button>
              )}
              <Button leftIcon={<Adicionar />} onClick={() => setModal('produto')}>
                {t('link.addProduto')}
              </Button>
              <Button
                variant="outline"
                leftIcon={<ValorLivre className="h-4 w-4" />}
                onClick={() => adicionar({ tipo: 'livre', refId: null, nome: '', quantidade: 1, valorUnitario: 0 })}
              >
                {t('link.addLivre')}
              </Button>
            </div>
          </div>
          <div className="rounded-2xl bg-bg-card p-4 shadow-card">
            {itens.length === 0 ? (
              <p className="py-4 text-center text-sm text-ink-muted">{t('link.semItens')}</p>
            ) : (
              <ul className="divide-y divide-divider">
                {itens.map((i) => (
                  <li key={i.chave} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-3">
                      <IconeItemLink tipo={i.tipo} />
                      <div className="min-w-0 flex-1">
                        {i.tipo === 'livre' ? (
                          <Input
                            aria-label={t('link.descricao')}
                            placeholder={t('link.descricaoDica')}
                            maxLength={NOME_ITEM_MAX}
                            value={i.nome}
                            onChange={(e) => mudar(i.chave, { nome: e.target.value })}
                          />
                        ) : (
                          <>
                            <p className="font-semibold text-ink">{i.nome}</p>
                            <p className="text-sm text-ink-muted">{t(`link.tipo.${i.tipo}`)}</p>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        className="icon-btn press"
                        aria-label={t('link.removerItem', { nome: i.nome || t('link.tipo.livre') })}
                        onClick={() => remover(i.chave)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {i.tipo === 'agendamento' ? (
                      <p className="num flex justify-between text-sm text-ink-muted">
                        <span>{t('link.aPagarAgendamento')}</span>
                        <span className="font-semibold text-ink">{moeda(i.valorUnitario)}</span>
                      </p>
                    ) : (
                      <div className={cn('grid items-end gap-3', i.tipo === 'produto' ? 'grid-cols-2' : 'grid-cols-1')}>
                        {i.tipo === 'produto' ? (
                          <div>
                            <p className="label">{t('link.quantidade')}</p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                className="icon-btn press"
                                aria-label={t('link.menos', { nome: i.nome })}
                                disabled={i.quantidade <= 1}
                                onClick={() => mudar(i.chave, { quantidade: Math.max(1, i.quantidade - 1) })}
                              >
                                <Minus className="h-4 w-4" />
                              </button>
                              <span className="num min-w-8 text-center font-semibold text-ink" aria-live="polite">{i.quantidade}</span>
                              <button
                                type="button"
                                className="icon-btn press"
                                aria-label={t('link.mais', { nome: i.nome })}
                                disabled={i.quantidade >= QUANTIDADE_MAX}
                                onClick={() => mudar(i.chave, { quantidade: Math.min(QUANTIDADE_MAX, i.quantidade + 1) })}
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ) : null}
                        <MoneyInput
                          label={i.tipo === 'produto' ? t('link.valorUnidade') : t('link.valor')}
                          aria-label={t('link.valorDe', { nome: i.nome || t('link.tipo.livre') })}
                          value={i.valorUnitario}
                          onChange={(v) => mudar(i.chave, { valorUnitario: v ?? 0 })}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {erros.itens && <p data-erro className="mt-2 text-sm text-status-error">{t(erros.itens)}</p>}
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('link.pagamentoEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('link.pagamento')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <fieldset>
              <legend className="label">{t('link.formas')}</legend>
              <div className="flex flex-wrap gap-4">
                {podePix && (
                  <label className="flex cursor-pointer items-center gap-2 text-base text-ink">
                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={aceitaPix} onChange={(e) => { setAceitaPix(e.target.checked); limpar('formas'); }} />
                    {t('formaPagamento.pix')}
                  </label>
                )}
                {podeCartao && (
                  <label className="flex cursor-pointer items-center gap-2 text-base text-ink">
                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={aceitaCartao} onChange={(e) => { setAceitaCartao(e.target.checked); limpar('formas'); }} />
                    {t('link.cartao')}
                  </label>
                )}
              </div>
              {erros.formas && <p data-erro className="mt-1 text-sm text-status-error">{t(erros.formas)}</p>}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              {cartao && (
                <div>
                  <label className="label" htmlFor="link-parcelas">{t('link.parcelasMax')}</label>
                  <select id="link-parcelas" className="input-field" value={parcelasMax} onChange={(e) => setParcelasMax(Number(e.target.value))}>
                    {opcoesParcelas(12).map((n) => (
                      <option key={n} value={n}>{n === 1 ? t('link.aVista') : t('link.ateVezes', { n })}</option>
                    ))}
                  </select>
                </div>
              )}
              <Input
                label={t('link.validoAte')}
                type="date"
                min={hoje}
                max={somarDias(hoje, VALIDADE_MAX_DIAS)}
                value={validade}
                leftIcon={<CalendarDays className="h-4 w-4" />}
                error={erros.validade ? t(erros.validade, { max: VALIDADE_MAX_DIAS }) : undefined}
                onChange={(e) => {
                  setValidade(e.target.value);
                  limpar('validade');
                }}
              />
            </div>
            <div>
              <label className="label" htmlFor="link-obs">
                {t('link.observacoes')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </label>
              <textarea
                id="link-obs"
                rows={3}
                maxLength={OBSERVACOES_MAX}
                className="input-field resize-none"
                placeholder={t('link.observacoesDica')}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
              />
            </div>
          </div>
        </section>

        <section aria-label={t('link.resumo')} className="rounded-2xl bg-bg-card p-4 shadow-card">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-semibold text-ink">{t('link.total')}</span>
            <span className="num font-display text-2xl font-bold text-primary" data-testid="total">{moeda(total)}</span>
          </div>
          <p className="mt-2 text-xs text-ink-muted">{t('link.previaDica')}</p>
        </section>

        <StickyActionBar>
          <Button variant="cancel" onClick={voltar} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={criar} loading={salvando} leftIcon={<LinkPagamento className="h-4 w-4" />}>
            {t('link.criar')}
          </Button>
        </StickyActionBar>
      </div>

      <Modal open={modal === 'agendamento'} onClose={() => setModal(null)} size="lg" title={t('link.addAgendamento')}>
        {buscandoAg ? (
          <Loading variant="lista" />
        ) : livresDoModal.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-muted">{t('link.semAgendamentos')}</p>
        ) : (
          <ul className="-mx-2 max-h-[50dvh] overflow-y-auto">
            {livresDoModal.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => adicionarAgendamento(a)}
                  className="press flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-bg"
                >
                  <IconeItemLink tipo="agendamento" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{a.servicoNome}</span>
                    <span className="num block truncate text-sm text-ink-muted">{dataHoraBR(a.dataHora)}</span>
                  </span>
                  <span className="num shrink-0 font-semibold text-ink">{moeda(a.aPagar)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
      <CatalogoModal
        key={modal ?? 'fechado'}
        open={modal === 'produto'}
        modo="produtos"
        onClose={() => setModal(null)}
        onEscolher={adicionarProduto}
        servicos={[]}
        pacotes={[]}
        produtos={produtos}
      />
    </div>
  );
}
