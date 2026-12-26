// Evolução do atendimento (item 11.3): uma por agendamento. Edita por 24 h
// depois de criada; depois disso, só adendo. A trava e quem pode escrever ficam
// no banco; a tela só avisa antes.
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Images, Lock, Save, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { appointmentsRepo, evolucoesRepo, fotosAntesDepoisRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { ProntuarioRestrito } from '@/features/clientes/ProntuarioRestrito';
import { useVeProntuario } from '@/features/clientes/useVeProntuario';
import { cn } from '@/lib/cn';
import { humanizeError } from '@/lib/errors';
import { dataBR, dataHoraBR } from '@/utils/format';
import { useT } from '@/i18n';
import {
  AREAS_SUGERIDAS,
  LIMITES,
  UNIDADES,
  conferir,
  editavel,
  podeTerEvolucao,
  parametroVazio,
  produtoVazio,
  validadeVencida,
  type Evolucao,
  type ParametroEvolucao,
  type PontoMapa,
  type ProdutoEvolucao,
} from '@/features/evolucao/evolucao';
import { MapaAplicacao } from '@/features/evolucao/MapaAplicacao';
import type { ProdutoRecente } from '@/repositories/evolucoes';
import { LeituraEvolucao } from '@/features/evolucao/LeituraEvolucao';
import { insumosRepo, type LoteInsumo } from '@/repositories/insumos';
import { EstoqueDoProduto } from '@/features/insumos/EstoqueDoProduto';
import type { InsumoResumo } from '@/features/insumos/insumos';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { CuidarDoRascunho } from '@/components/common/CuidarDoRascunho';
import { useRascunho } from '@/hooks/useRascunho';

const Adicionar = iconeSistema('adicionar');
const MinhaEvolucao = iconeSistema('minha-evolucao');
const VazioFotos = iconeSistema('vazio-fotos');

interface Form {
  procedimento: string;
  areas: string[];
  parametros: ParametroEvolucao[];
  intercorrencias: string;
  orientacoes: string;
  produtos: ProdutoEvolucao[];
  mapa: PontoMapa[];
}

const formDe = (ev: Evolucao | null, parametros: ParametroEvolucao[]): Form => ({
  procedimento: ev?.procedimento ?? '',
  areas: ev?.areas ?? [],
  parametros: ev ? (ev.parametros.length ? ev.parametros : [parametroVazio()]) : parametros.length ? parametros : [parametroVazio()],
  intercorrencias: ev?.intercorrencias ?? '',
  orientacoes: ev?.orientacoes ?? '',
  produtos: ev?.produtos.length ? ev.produtos : [produtoVazio()],
  mapa: ev?.mapa ?? [],
});

export default function EvolucaoPage() {
  const { id = '', agendamentoId = '' } = useParams<{ id: string; agendamentoId: string }>();
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const isProf = location.pathname.startsWith('/profissional');
  const basePath = `${isProf ? '/profissional' : '/admin'}/clientes/${id}`;
  const voltar = () => navigate(`${basePath}?tab=evolucoes`);

  const userId = useAuth((s) => s.userId);
  const ehAdmin = useAuth((s) => s.isAdmin());
  const clinicaId = useAuth((s) => s.clinicaAtivaId);

  const q = useQuery({
    queryKey: ['evolucao', agendamentoId],
    enabled: !!agendamentoId,
    queryFn: async () => {
      const [appt, evolucao] = await Promise.all([
        appointmentsRepo.getById(agendamentoId),
        evolucoesRepo.porAgendamento(agendamentoId),
      ]);
      // Evolução nova: repete os parâmetros da última sessão do mesmo serviço.
      const parametros =
        !evolucao && appt?.servicoId
          ? await evolucoesRepo.ultimosParametros(appt.clienteId, appt.servicoId, agendamentoId).catch(() => [])
          : [];
      return { appt, evolucao, parametros };
    },
  });
  const recentes = useQuery({
    queryKey: ['evolucao', 'produtosRecentes', clinicaId],
    enabled: !!clinicaId,
    queryFn: () => evolucoesRepo.produtosRecentes(clinicaId as string),
  });
  // Estoque de insumos (11.4): ligar o produto ao insumo e ao lote. Sem insumo, nada muda na tela.
  const insumos = useQuery({
    queryKey: ['insumos', 'lista', clinicaId],
    enabled: !!clinicaId,
    queryFn: () => insumosRepo.listar(clinicaId as string),
  });
  const lotes = useQuery({
    queryKey: ['insumos', 'lotesClinica', clinicaId],
    enabled: !!clinicaId && (insumos.data?.length ?? 0) > 0,
    queryFn: () => insumosRepo.lotesDaClinica(clinicaId as string),
  });

  const appt = q.data?.appt ?? null;
  const semProntuario = useVeProntuario(clinicaId, appt?.clienteId) === false;
  const evolucao = q.data?.evolucao ?? null;
  const [form, setForm] = useState<Form | null>(null);
  const [erroLinha, setErroLinha] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (q.data) setForm(formDe(q.data.evolucao, q.data.parametros));
  }, [q.data]);

  const inicial = useMemo(() => (q.data ? formDe(q.data.evolucao, q.data.parametros) : null), [q.data]);
  const podeEditar =
    !!appt &&
    (ehAdmin || userId === appt.profissionalId) &&
    editavel(evolucao?.fechaEm) &&
    (!!evolucao || podeTerEvolucao(appt));
  const rascunho = useRascunho<Form | null>({
    tela: form && podeEditar && !semProntuario ? `evolucao:${agendamentoId}` : null,
    base: inicial,
    valor: form,
    aplicar: setForm,
  });

  if (q.isLoading || (q.data && !form)) return <Loading variant="detalhe" linhas={5} />;
  if (q.isError || !appt || !form) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={voltar} title={t('evolucao.title')} />
        <EmptyState title={q.isError ? humanizeError(q.error, t('evolucao.loadError')) : t('evolucao.apptNotFound')} />
      </div>
    );
  }

  if (semProntuario) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={voltar} title={t('evolucao.title')} />
        <ProntuarioRestrito />
      </div>
    );
  }

  const podeEscrever = ehAdmin || userId === appt.profissionalId;
  const aberta = editavel(evolucao?.fechaEm);
  // Atendimento futuro, cancelado ou falta não recebe evolução nova.
  const aceita = !!evolucao || podeTerEvolucao(appt);
  const subtitulo = [appt.servicoNome, dataHoraBR(appt.dataHora), appt.profissionalNome].filter(Boolean).join(' · ');

  const salvar = async () => {
    const problema = conferir(form);
    if (problema) {
      setErroLinha(problema.linha ?? null);
      toast.error(t(`evolucao.erro.${problema.erro}`));
      return;
    }
    setErroLinha(null);
    setSalvando(true);
    try {
      await evolucoesRepo.salvar(agendamentoId, form);
      rascunho.concluir();
      toast.success(t('evolucao.saved'));
      await qc.invalidateQueries({ queryKey: ['evolucao'] });
      // A agenda mostra o aviso "Evolução pendente": recarrega.
      await qc.invalidateQueries({ predicate: (x) => x.queryKey.includes('agenda') });
    } catch (e) {
      toast.error(humanizeError(e, t('evolucao.saveError')));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={voltar} title={t('evolucao.title')} subtitle={subtitulo || undefined} />

      <CuidarDoRascunho rascunho={rascunho} />

      <Prazo evolucao={evolucao} podeEscrever={podeEscrever && aceita} />

      <FotosDoAtendimento
        agendamentoId={agendamentoId}
        basePath={basePath}
        podeRegistrar={podeEscrever && aceita}
      />

      {podeEditar ? (
        <FormularioEvolucao
          form={form}
          setForm={setForm}
          dataAtendimento={appt.dataHora}
          recentes={recentes.data ?? []}
          insumos={insumos.data ?? []}
          lotes={lotes.data ?? []}
          erroLinha={erroLinha}
        />
      ) : evolucao ? (
        <LeituraEvolucao evolucao={evolucao} />
      ) : (
        <EmptyState icon={<MinhaEvolucao />}
          title={t('evolucao.notRegistered')}
          description={t(aceita ? 'evolucao.onlyAuthor' : 'evolucao.naoAceita')}
        />
      )}

      {evolucao && <Adendos evolucao={evolucao} podeAdicionar={podeEscrever && !aberta} />}

      {podeEditar && (
        // Ação do formulário no fim (DESIGN.md › Formulários do admin).
        <div className="mt-6 flex justify-end">
          <Button leftIcon={<Save className="h-4 w-4" />} loading={salvando} onClick={salvar} className="w-full sm:w-auto">
            {t('evolucao.save')}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Até quando dá para editar, ou que já fechou. */
function Prazo({ evolucao, podeEscrever }: { evolucao: Evolucao | null; podeEscrever: boolean }) {
  const t = useT();
  if (!podeEscrever && !evolucao) return null;
  const aberta = editavel(evolucao?.fechaEm);
  const texto = !evolucao
    ? t('evolucao.prazoNova')
    : aberta
      ? t('evolucao.prazoAte', { data: dataHoraBR(evolucao.fechaEm) })
      : t('evolucao.prazoFechada', { data: dataHoraBR(evolucao.fechaEm) });
  return (
    <p
      className={cn(
        'mb-4 flex items-start gap-2 rounded-xl px-3 py-2 text-sm',
        aberta ? 'bg-soft-green text-primary' : 'bg-bg-card text-ink-muted',
      )}
    >
      {!aberta && <Lock className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{texto}</span>
    </p>
  );
}

function FormularioEvolucao({
  form,
  setForm,
  dataAtendimento,
  recentes,
  insumos,
  lotes,
  erroLinha,
}: {
  form: Form;
  setForm: (f: Form) => void;
  dataAtendimento: string;
  recentes: ProdutoRecente[];
  insumos: InsumoResumo[];
  lotes: LoteInsumo[];
  erroLinha: number | null;
}) {
  const t = useT();
  const [outraArea, setOutraArea] = useState('');
  const muda = <K extends keyof Form>(k: K, v: Form[K]) => setForm({ ...form, [k]: v });
  const areasNaTela = useMemo(
    () => [...AREAS_SUGERIDAS, ...form.areas.filter((a) => !(AREAS_SUGERIDAS as readonly string[]).includes(a))],
    [form.areas],
  );

  const alternaArea = (a: string) =>
    muda('areas', form.areas.includes(a) ? form.areas.filter((x) => x !== a) : [...form.areas, a]);
  const addArea = () => {
    const a = outraArea.trim().slice(0, LIMITES.area);
    if (a && !form.areas.includes(a)) muda('areas', [...form.areas, a]);
    setOutraArea('');
  };

  const mudaProduto = (i: number, p: Partial<ProdutoEvolucao>) => {
    const lista = form.produtos.map((x, j) => (j === i ? { ...x, ...p } : x));
    // Produto conhecido: traz lote, validade e unidade do último uso, se vazios.
    if (p.produto !== undefined) {
      const r = recentes.find((x) => x.produto.toLowerCase() === p.produto?.trim().toLowerCase());
      const atual = lista[i];
      if (r) {
        lista[i] = {
          ...atual,
          lote: atual.lote || r.lote,
          validade: atual.validade || r.validade,
          unidade: atual.unidade || r.unidade,
        };
      }
    }
    muda('produtos', lista);
  };
  // Do estoque: o nome, a unidade e o lote vêm do insumo, sem puxar o último uso digitado.
  const mudaEstoque = (i: number, p: Partial<ProdutoEvolucao>) =>
    muda('produtos', form.produtos.map((x, j) => (j === i ? { ...x, ...p } : x)));

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <Textarea
          label={t('evolucao.procedimento')}
          value={form.procedimento}
          maxLength={LIMITES.texto}
          onChange={(e) => muda('procedimento', e.target.value)}
          placeholder={t('evolucao.procedimentoPlaceholder')}
        />
        <fieldset>
          <legend className="label">{t('evolucao.areas')}</legend>
          <div className="flex flex-wrap gap-2">
            {areasNaTela.map((a) => {
              const marcada = form.areas.includes(a);
              return (
                <button
                  type="button"
                  key={a}
                  aria-pressed={marcada}
                  onClick={() => alternaArea(a)}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-sm transition-colors',
                    marcada ? 'border-primary bg-primary text-white' : 'border-divider text-ink hover:border-primary',
                  )}
                >
                  {a}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex gap-2">
            <Input
              aria-label={t('evolucao.outraArea')}
              placeholder={t('evolucao.outraArea')}
              value={outraArea}
              maxLength={LIMITES.area}
              onChange={(e) => setOutraArea(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addArea();
                }
              }}
            />
            <Button variant="outline" onClick={addArea} disabled={!outraArea.trim()}>
              {t('comum.adicionar')}
            </Button>
          </div>
        </fieldset>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-lg text-primary">{t('evolucao.produtos')}</h2>
        <datalist id="evolucao-produtos">
          {recentes.map((r) => (
            <option key={r.produto} value={r.produto} />
          ))}
        </datalist>
        {form.produtos.map((p, i) => {
          const vencido = validadeVencida(p.validade, dataAtendimento);
          const n = i + 1;
          return (
            <div
              key={i}
              role="group"
              aria-label={t('evolucao.produtoN', { n })}
              className={cn('space-y-3 rounded-xl border p-3', erroLinha === i ? 'border-status-error' : 'border-divider')}
            >
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Input
                    label={t('evolucao.produto')}
                    list="evolucao-produtos"
                    value={p.produto}
                    maxLength={LIMITES.produto}
                    onChange={(e) => mudaProduto(i, { produto: e.target.value })}
                    placeholder={t('evolucao.produtoPlaceholder')}
                  />
                </div>
                <Button
                  variant="text"
                  aria-label={t('evolucao.removerProduto', { n })}
                  onClick={() => {
                    const resto = form.produtos.filter((_, j) => j !== i);
                    muda('produtos', resto.length ? resto : [produtoVazio()]);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              {insumos.length > 0 && (
                <EstoqueDoProduto indice={i} produto={p} insumos={insumos} lotes={lotes} onChange={(m) => mudaEstoque(i, m)} />
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t('evolucao.lote')}
                  value={p.lote}
                  maxLength={LIMITES.lote}
                  disabled={!!p.loteId}
                  onChange={(e) => mudaProduto(i, { lote: e.target.value })}
                />
                <Input
                  label={t('evolucao.validade')}
                  type="date"
                  disabled={!!p.loteId}
                  value={p.validade}
                  onChange={(e) => mudaProduto(i, { validade: e.target.value })}
                  error={vencido ? t('evolucao.vencido') : undefined}
                />
                <Input
                  label={t('evolucao.quantidade')}
                  inputMode="decimal"
                  value={p.quantidade}
                  onChange={(e) => mudaProduto(i, { quantidade: e.target.value })}
                />
                <div>
                  <label className="label" htmlFor={`unidade-${i}`}>{t('evolucao.unidade')}</label>
                  <select
                    id={`unidade-${i}`}
                    className="input-field"
                    value={p.unidade}
                    disabled={!!p.insumoId}
                    onChange={(e) => mudaProduto(i, { unidade: e.target.value as ProdutoEvolucao['unidade'] })}
                  >
                    <option value="">{t('evolucao.semUnidade')}</option>
                    {UNIDADES.map((u) => (
                      <option key={u} value={u}>{t(`evolucao.un.${u}`)}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          );
        })}
        {form.produtos.length < LIMITES.produtos && (
          <Button leftIcon={<Adicionar />} onClick={() => muda('produtos', [...form.produtos, produtoVazio()])}>
            {t('evolucao.addProduto')}
          </Button>
        )}
      </Card>

      <MapaAplicacao mapa={form.mapa} onChange={(mapa) => muda('mapa', mapa)} produtos={form.produtos} />

      <Card className="space-y-3">
        <h2 className="font-display text-lg text-primary">{t('evolucao.parametros')}</h2>
        <p className="text-sm text-ink-muted">{t('evolucao.parametrosHint')}</p>
        {form.parametros.map((x, i) => (
          <div key={i} className="flex items-end gap-2">
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
              <Input
                aria-label={t('evolucao.parametroNome')}
                placeholder={t('evolucao.parametroNome')}
                value={x.nome}
                maxLength={60}
                onChange={(e) => muda('parametros', form.parametros.map((y, j) => (j === i ? { ...y, nome: e.target.value } : y)))}
              />
              <Input
                aria-label={t('evolucao.parametroValor')}
                placeholder={t('evolucao.parametroValor')}
                value={x.valor}
                maxLength={120}
                onChange={(e) => muda('parametros', form.parametros.map((y, j) => (j === i ? { ...y, valor: e.target.value } : y)))}
              />
            </div>
            <Button
              variant="text"
              aria-label={t('evolucao.removerParametro')}
              onClick={() => {
                const resto = form.parametros.filter((_, j) => j !== i);
                muda('parametros', resto.length ? resto : [parametroVazio()]);
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        {form.parametros.length < LIMITES.parametros && (
          <Button leftIcon={<Adicionar />} onClick={() => muda('parametros', [...form.parametros, parametroVazio()])}>
            {t('evolucao.addParametro')}
          </Button>
        )}
      </Card>

      <Card className="space-y-4">
        <Textarea
          label={t('evolucao.intercorrencias')}
          value={form.intercorrencias}
          maxLength={LIMITES.texto}
          onChange={(e) => muda('intercorrencias', e.target.value)}
          placeholder={t('evolucao.intercorrenciasPlaceholder')}
        />
        <Textarea
          label={t('evolucao.orientacoes')}
          value={form.orientacoes}
          maxLength={LIMITES.texto}
          onChange={(e) => muda('orientacoes', e.target.value)}
        />
      </Card>
    </div>
  );
}

/** As fotos do dia ficam a um toque (item 11.3, PR C). */
function FotosDoAtendimento({
  agendamentoId,
  basePath,
  podeRegistrar,
}: {
  agendamentoId: string;
  basePath: string;
  podeRegistrar: boolean;
}) {
  const t = useT();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['fotos', 'agendamento', agendamentoId],
    queryFn: () => fotosAntesDepoisRepo.listByAppointment(agendamentoId),
  });
  const sessoes = q.data ?? [];
  // Carregando, com erro, ou sem fotos e sem poder registrar: não ocupa espaço.
  if (q.isLoading || q.isError || (!sessoes.length && !podeRegistrar)) return null;

  return (
    <Card className="mb-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-lg text-primary">
          <VazioFotos className="h-5 w-5" aria-hidden />
          {t('evolucao.fotosTitulo')}
        </h2>
        {!sessoes.length && (
          <Button size="sm" variant="outline" onClick={() => navigate(`${basePath}/foto/nova?ag=${agendamentoId}`)}>
            {t('evolucao.fotosRegistrar')}
          </Button>
        )}
      </div>
      {sessoes.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('evolucao.fotosNenhuma')}</p>
      ) : (
        sessoes.map((s) => {
          const comUrl = (s.arquivos ?? []).filter((a) => a.url);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => navigate(`${basePath}/foto/${s.id}`)}
              className="flex w-full items-center gap-3 rounded-xl text-left transition-colors hover:bg-bg"
            >
              <span className="flex shrink-0 gap-1.5">
                {comUrl.slice(0, 3).map((a) => (
                  <img key={a.id} src={a.url as string} alt="" loading="lazy" decoding="async" className="h-12 w-12 rounded-xl object-cover" />
                ))}
                {!comUrl.length && (
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-soft-green">
                    <Images className="h-5 w-5 text-primary" aria-hidden />
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink">{s.titulo}</span>
                <span className="block truncate text-sm text-ink-muted">
                  {[dataBR(s.dataSessao ?? s.criadoEm), s.regiao].filter(Boolean).join(' · ')}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
            </button>
          );
        })
      )}
    </Card>
  );
}

function Adendos({ evolucao, podeAdicionar }: { evolucao: Evolucao; podeAdicionar: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  if (!evolucao.adendos.length && !podeAdicionar) return null;

  const adicionar = async () => {
    if (!texto.trim()) {
      toast.error(t('evolucao.adendoVazio'));
      return;
    }
    setEnviando(true);
    try {
      await evolucoesRepo.adicionarAdendo(evolucao.id, texto);
      setTexto('');
      toast.success(t('evolucao.adendoSalvo'));
      await qc.invalidateQueries({ queryKey: ['evolucao'] });
    } catch (e) {
      toast.error(humanizeError(e, t('evolucao.saveError')));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Card className="mt-4 space-y-3">
      <h2 className="font-display text-lg text-primary">{t('evolucao.adendos')}</h2>
      {evolucao.adendos.map((a) => (
        <div key={a.id} className="border-l-2 border-accent pl-3">
          <p className="whitespace-pre-line text-sm text-ink">{a.texto}</p>
          <p className="mt-1 text-xs text-ink-muted">
            {[a.autorNome, dataHoraBR(a.criadoEm)].filter(Boolean).join(' · ')}
          </p>
        </div>
      ))}
      {podeAdicionar && (
        <>
          <Textarea
            label={t('evolucao.novoAdendo')}
            value={texto}
            maxLength={LIMITES.texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={t('evolucao.novoAdendoPlaceholder')}
          />
          <div className="flex justify-end">
            <Button loading={enviando} onClick={adicionar} className="w-full sm:w-auto">
              {t('evolucao.addAdendo')}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
