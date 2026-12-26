// Financeiro (item 11.1), PR A: lançar ou editar uma despesa. "Repetir todo
// mês" só aparece ao lançar (o banco cria as 12). Numa série, salvar e excluir
// perguntam se vale para "só esta" ou "esta e as próximas".
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CalendarDays, FileText, Paperclip, Receipt, Repeat, Save, Trash2, Undo2, X } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { despesasRepo, type DadosDespesa, type EscopoDespesa } from '@/repositories/despesas';
import { PageHeader } from '@/components/common/PageHeader';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Button } from '@/components/ui/Button';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { ToggleTrack } from '@/components/ui/Toggle';
import { Modal } from '@/components/dialogs/Modal';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { moeda, parseData } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { useI18n, useT } from '@/i18n';
import {
  CATEGORIAS_DESPESA,
  FORMAS_DESPESA,
  VEZES_MAX,
  VEZES_MIN,
  VEZES_PADRAO,
  somarMes,
  comprovanteAceito,
  hojeLocal,
  validarDespesa,
  type Despesa,
  type ErrosDespesa,
} from '@/features/financeiro/despesas';
import { focarPrimeiroErro } from '@/lib/focarErro';
import { Loading } from '@/components/common/Loading';
import { useRegistroAtual } from '@/hooks/useRegistroAtual';
import { soOQueMudou } from '@/utils/soOQueMudou';

type Pergunta = 'salvar' | 'excluir' | null;

export default function AdminDespesaFormPage() {
  const navigate = useNavigate();
  const t = useT();
  const { state, pathname } = useLocation() as { state: { despesa?: Despesa } | null; pathname: string };
  const base = pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const { registro, carregando } = useRegistroAtual('despesa', state?.despesa?.id, despesasRepo.obter);
  const sumiu = pathname.endsWith('/editar') && !carregando && !registro;
  useEffect(() => {
    if (!sumiu) return;
    toast.error(t('financeiro.naoEncontrada'));
    navigate(`${base}/financeiro`, { replace: true });
  }, [sumiu, base, navigate, t]);
  if (carregando || sumiu) return <Loading variant="formulario" linhas={4} />;
  return <FormDespesa key={registro?.id ?? 'nova'} registro={registro} />;
}

const dadosDa = (d: Despesa): DadosDespesa => ({
  titulo: d.titulo,
  categoria: d.categoria,
  valor: d.valor,
  vencimento: d.vencimento,
  fornecedor: d.fornecedor ?? '',
  forma: d.forma,
  observacao: d.observacao ?? '',
  comprovantePath: d.comprovantePath,
});

function FormDespesa({ registro }: { registro: Despesa | null }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const base = pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const voltar = `${base}/financeiro`;
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const qc = useQueryClient();
  // O que foi lido ao abrir: é contra ele que se vê o que mudou (T-21).
  const [inicial] = useState(registro);
  const editando = !!inicial;
  const paga = inicial?.status === 'pago';
  const fileRef = useRef<HTMLInputElement>(null);

  const [titulo, setTitulo] = useState(inicial?.titulo ?? '');
  const [categoria, setCategoria] = useState(inicial?.categoria ?? 'aluguel');
  const [valor, setValor] = useState<number | null>(inicial?.valor ?? null);
  const [vencimento, setVencimento] = useState(inicial?.vencimento ?? hojeLocal());
  const [fornecedor, setFornecedor] = useState(inicial?.fornecedor ?? '');
  const [forma, setForma] = useState(inicial?.forma ?? '');
  const [observacao, setObservacao] = useState(inicial?.observacao ?? '');
  const [repetir, setRepetir] = useState(false);
  const [vezes, setVezes] = useState<number | null>(VEZES_PADRAO);
  const [comprovante, setComprovante] = useState<string | null>(inicial?.comprovantePath ?? null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<ErrosDespesa>({});
  const [salvando, setSalvando] = useState(false);
  const [pergunta, setPergunta] = useState<Pergunta>(null);
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);
  const [confirmarDesfazer, setConfirmarDesfazer] = useState(false);

  const limparErro = (k: keyof ErrosDespesa) => erros[k] && setErros((e) => ({ ...e, [k]: undefined }));

  const terminar = async (msg: string) => {
    toast.success(msg);
    await qc.invalidateQueries({ queryKey: ['financeiro'] });
    navigate(voltar);
  };

  const salvar = async (escopo: EscopoDespesa = 'esta') => {
    if (!clinicaAtivaId) return;
    setPergunta(null);
    setSalvando(true);
    let enviado: string | null = null;
    try {
      if (arquivo) enviado = await despesasRepo.enviarComprovante(clinicaAtivaId, arquivo);
      const dados: DadosDespesa = {
        titulo,
        categoria,
        valor: valor ?? 0,
        vencimento,
        fornecedor,
        forma: forma || null,
        observacao,
        comprovantePath: enviado ?? comprovante,
      };
      if (inicial) {
        // O banco recebe a despesa inteira: parte do que está lá agora e troca só o que mudou aqui.
        const agora = await despesasRepo.obter(inicial.id);
        await despesasRepo.atualizar(
          inicial.id,
          { ...(agora ? dadosDa(agora) : dados), ...soOQueMudou(dadosDa(inicial), dados) },
          escopo,
        );
        // Comprovante trocado ou removido: o arquivo antigo sai do bucket.
        if (inicial.comprovantePath && inicial.comprovantePath !== dados.comprovantePath) {
          await despesasRepo.apagarComprovante(inicial.comprovantePath);
        }
        await terminar(t('financeiro.salva'));
      } else {
        const n = repetir ? (vezes as number) : 1;
        await despesasRepo.criar(clinicaAtivaId, dados, n);
        await terminar(n > 1 ? t('financeiro.criadaSerie', { n }) : t('financeiro.criada'));
      }
    } catch (e) {
      if (enviado) await despesasRepo.apagarComprovante(enviado);
      toast.error(humanizeError(e));
    } finally {
      setSalvando(false);
    }
  };

  const pedirSalvar = () => {
    const e = validarDespesa({
      titulo,
      categoria,
      valor,
      vencimento,
      fornecedor,
      observacao,
      ...(repetir && !editando ? { vezes } : {}),
    });
    setErros(e);
    if (Object.keys(e).length) return focarPrimeiroErro();
    if (inicial?.serieId && !paga) setPergunta('salvar');
    else void salvar('esta');
  };

  const excluir = async (escopo: EscopoDespesa) => {
    if (!inicial) return;
    setPergunta(null);
    setConfirmarExcluir(false);
    setSalvando(true);
    try {
      await despesasRepo.excluir(inicial.id, escopo);
      await terminar(t('financeiro.excluida'));
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setSalvando(false);
    }
  };

  const desfazer = async () => {
    if (!inicial) return;
    setConfirmarDesfazer(false);
    setSalvando(true);
    try {
      await despesasRepo.desfazerPagamento(inicial.id);
      await qc.invalidateQueries({ queryKey: ['admin', 'caixa'] });
      await terminar(t('financeiro.pagamentoDesfeito'));
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setSalvando(false);
    }
  };

  const escolherArquivo = (f: File | undefined) => {
    if (!f) return;
    if (!comprovanteAceito(f)) {
      toast.error(t('financeiro.comprovanteInvalido'));
      return;
    }
    setArquivo(f);
  };

  const verComprovante = async () => {
    if (!comprovante) return;
    try {
      window.open(await despesasRepo.linkComprovante(comprovante), '_blank', 'noopener');
    } catch (e) {
      toast.error(humanizeError(e));
    }
  };

  // Mês da última despesa da série, ex.: "dezembro de 2027".
  const fimDaSerie = (n: number) => {
    const [ano, mes] = somarMes(vencimento.slice(0, 7), n - 1).split('-').map(Number);
    return new Date(ano, mes - 1, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' });
  };

  const nomeArquivo = arquivo?.name ?? (comprovante ? t('financeiro.comprovanteAnexado') : null);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={voltar}
        title={editando ? t('financeiro.editarTitulo') : t('financeiro.novaTitulo')}
        subtitle={inicial?.serieId ? t('financeiro.daSerie') : undefined}
      />

      <div className="flex flex-col gap-8">
        {paga && inicial && (
          <section className="flex flex-wrap items-center gap-3 rounded-2xl bg-status-success-light p-4">
            <p className="min-w-0 flex-1 text-sm text-status-success">
              <strong className="font-semibold">
                {t('financeiro.pagaEm', {
                  data: inicial.pagoEm ? parseData(inicial.pagoEm).toLocaleDateString(lang) : '',
                })}
              </strong>
              {inicial.forma ? ` · ${t(`formaPagamento.${inicial.forma}`)}` : ''}
              {inicial.caixaId ? ` · ${t('financeiro.saiuDoCaixa')}` : ''}
            </p>
            <Button size="sm" variant="outline" leftIcon={<Undo2 className="h-4 w-4" />} onClick={() => setConfirmarDesfazer(true)} disabled={salvando}>
              {t('financeiro.desfazerPagamento')}
            </Button>
          </section>
        )}

        <section>
          <p className="eyebrow">{t('financeiro.oQueEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('financeiro.oQue')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <Input
              label={t('financeiro.nome')}
              value={titulo}
              maxLength={120}
              error={erros.titulo ? t(erros.titulo) : undefined}
              onChange={(e) => {
                setTitulo(e.target.value);
                limparErro('titulo');
              }}
              leftIcon={<Receipt className="h-4 w-4" />}
              placeholder={t('financeiro.nomeExemplo')}
            />
            <div>
              <label className="label" htmlFor="despesa-categoria">{t('financeiro.categoria')}</label>
              <select id="despesa-categoria" className="input-field" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                {CATEGORIAS_DESPESA.map((c) => (
                  <option key={c} value={c}>{t(`financeiro.cat.${c}`)}</option>
                ))}
              </select>
            </div>
            <Input
              label={t('financeiro.fornecedor')}
              value={fornecedor}
              maxLength={120}
              hint={t('formulario.optional')}
              error={erros.fornecedor ? t(erros.fornecedor) : undefined}
              onChange={(e) => {
                setFornecedor(e.target.value);
                limparErro('fornecedor');
              }}
            />
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('financeiro.quantoEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('financeiro.quanto')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            {/* Um por linha no celular: a data não cabe em meia largura. */}
            <div className="grid gap-3 sm:grid-cols-2">
              <MoneyInput
                label={t('financeiro.valor')}
                value={valor}
                error={erros.valor ? t(erros.valor) : undefined}
                onChange={(v) => {
                  setValor(v);
                  limparErro('valor');
                }}
              />
              <Input
                label={t('financeiro.vencimento')}
                type="date"
                value={vencimento}
                error={erros.vencimento ? t(erros.vencimento) : undefined}
                onChange={(e) => {
                  setVencimento(e.target.value);
                  limparErro('vencimento');
                }}
                leftIcon={<CalendarDays className="h-4 w-4" />}
              />
            </div>
            <div>
              <label className="label" htmlFor="despesa-forma">
                {t('financeiro.formaPrevista')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </label>
              <select id="despesa-forma" className="input-field" value={forma} onChange={(e) => setForma(e.target.value)}>
                <option value="">{t('financeiro.semForma')}</option>
                {FORMAS_DESPESA.map((f) => (
                  <option key={f} value={f}>{t(`formaPagamento.${f}`)}</option>
                ))}
              </select>
            </div>
            {!editando && (
              <button
                type="button"
                role="switch"
                aria-checked={repetir}
                onClick={() => setRepetir(!repetir)}
                className="flex w-full items-center gap-3 rounded-2xl bg-bg p-4 text-left"
              >
                <Repeat className="h-5 w-5 shrink-0 text-accent-bright" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-primary">{t('financeiro.repetir')}</span>
                  <span className="block text-sm text-ink-muted">
                    {repetir && valor && vezes && vezes >= VEZES_MIN && vezes <= VEZES_MAX
                      ? t('financeiro.repetirResumo', { n: vezes, valor: moeda(valor) })
                      : t('financeiro.repetirDica')}
                  </span>
                </span>
                <ToggleTrack checked={repetir} />
              </button>
            )}
            {!editando && repetir && (
              <Input
                className="anim-swap num"
                label={t('financeiro.vezes')}
                type="number"
                inputMode="numeric"
                min={VEZES_MIN}
                max={VEZES_MAX}
                step={1}
                value={vezes ?? ''}
                onChange={(e) => {
                  const n = e.target.value === '' ? null : Math.trunc(Number(e.target.value));
                  // Acima do máximo não entra: volta para 60 e avisa na hora.
                  if (n != null && n > VEZES_MAX) {
                    setVezes(VEZES_MAX);
                    setErros((x) => ({ ...x, vezes: 'financeiro.erroVezesMax' }));
                    return;
                  }
                  setVezes(n);
                  limparErro('vezes');
                }}
                onBlur={() => {
                  if (vezes == null || vezes < VEZES_MIN) setErros((x) => ({ ...x, vezes: 'financeiro.erroVezes' }));
                }}
                hint={vezes && vezes >= VEZES_MIN && vezes <= VEZES_MAX && /^\d{4}-\d{2}-\d{2}$/.test(vencimento)
                  ? t('financeiro.vezesAte', { fim: fimDaSerie(vezes) })
                  : t('financeiro.vezesDica', { max: VEZES_MAX })}
                error={erros.vezes ? t(erros.vezes, { max: VEZES_MAX }) : undefined}
              />
            )}
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('financeiro.extrasEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('financeiro.extras')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <div>
              <label className="label" htmlFor="despesa-obs">
                {t('financeiro.observacao')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </label>
              <textarea
                id="despesa-obs"
                aria-invalid={erros.observacao ? true : undefined}
                value={observacao}
                maxLength={500}
                onChange={(e) => {
                  setObservacao(e.target.value);
                  limparErro('observacao');
                }}
                rows={3}
                className="input-field resize-none"
              />
              {erros.observacao && <p className="mt-1 text-xs text-status-error">{t(erros.observacao)}</p>}
            </div>
            <div>
              <p className="label">{t('financeiro.comprovante')}</p>
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  escolherArquivo(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {nomeArquivo ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-bg p-3">
                  <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{nomeArquivo}</span>
                  {!arquivo && comprovante && (
                    <Button size="sm" variant="text" onClick={verComprovante}>{t('financeiro.verComprovante')}</Button>
                  )}
                  <button
                    type="button"
                    className="icon-btn press"
                    aria-label={t('financeiro.removerComprovante')}
                    onClick={() => {
                      setArquivo(null);
                      setComprovante(null);
                    }}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <Button variant="outline" leftIcon={<Paperclip className="h-4 w-4" />} onClick={() => fileRef.current?.click()}>
                  {t('financeiro.anexarComprovante')}
                </Button>
              )}
              <p className="mt-1 text-xs text-ink-muted">{t('financeiro.comprovanteDica')}</p>
            </div>
          </div>
        </section>

        <StickyActionBar>
          {editando && !paga && (
            <Button
              variant="text"
              className="mr-auto text-status-error"
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => (inicial?.serieId ? setPergunta('excluir') : setConfirmarExcluir(true))}
              disabled={salvando}
              aria-label={t('financeiro.excluir')}
            >
              <span className="hidden sm:inline">{t('financeiro.excluir')}</span>
            </Button>
          )}
          <Button variant="cancel" onClick={() => navigate(voltar)} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={pedirSalvar} loading={salvando} leftIcon={<Save className="h-4 w-4" />}>
            {editando ? t('comum.saveChanges') : t('financeiro.salvar')}
          </Button>
        </StickyActionBar>
      </div>

      {/* Série: só esta ou esta e as próximas */}
      <Modal
        open={pergunta != null}
        onClose={() => setPergunta(null)}
        size="sm"
        title={pergunta === 'excluir' ? t('financeiro.excluirSerieTitulo') : t('financeiro.salvarSerieTitulo')}
        subtitle={t('financeiro.serieTexto')}
        icon={<Repeat className="h-5 w-5" />}
      >
        <div className="flex flex-col gap-2">
          <Button
            variant="outline"
            onClick={() => (pergunta === 'excluir' ? excluir('esta') : salvar('esta'))}
          >
            {t('financeiro.soEsta')}
          </Button>
          <Button
            variant={pergunta === 'excluir' ? 'danger' : 'primary'}
            onClick={() => (pergunta === 'excluir' ? excluir('proximas') : salvar('proximas'))}
          >
            {t('financeiro.estaEProximas')}
          </Button>
          <Button variant="cancel" onClick={() => setPergunta(null)}>
            {t('comum.cancelar')}
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmarExcluir}
        variant="danger"
        title={t('financeiro.excluirTitulo')}
        message={t('financeiro.excluirTexto')}
        confirmLabel={t('financeiro.excluirConfirmar')}
        loading={salvando}
        onConfirm={() => excluir('esta')}
        onCancel={() => setConfirmarExcluir(false)}
      />
      <ConfirmDialog
        open={confirmarDesfazer}
        title={t('financeiro.desfazerTitulo')}
        message={inicial?.caixaId ? t('financeiro.desfazerTextoCaixa') : t('financeiro.desfazerTexto')}
        confirmLabel={t('financeiro.desfazer')}
        loading={salvando}
        onConfirm={desfazer}
        onCancel={() => setConfirmarDesfazer(false)}
      />
    </div>
  );
}
