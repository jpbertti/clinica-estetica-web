// Novo cupom e editar cupom (item 12.8). Código (3 a 20 letras ou números),
// desconto em % ou R$, validade (de/até), limites (usos no total e por
// cliente), "só na primeira visita", onde vale (serviço avulso, com todos ou
// alguns serviços, e pacote, com todos ou alguns pacotes) e uma cliente só
// (opcional). Depois do primeiro uso, código, tipo e valor
// ficam travados (o banco também recusa).
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CalendarDays, DollarSign, Percent, TicketPercent } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { cuponsClinicaRepo } from '@/repositories/cuponsClinica';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Button } from '@/components/ui/Button';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Tabs } from '@/components/ui/Tabs';
import { hojeLocal } from '@/features/financeiro/despesas';
import { EscolherCliente, type ClienteEscolhida } from '@/features/orcamentos/EscolherCliente';
import {
  CODIGO_MAX,
  DESCRICAO_MAX,
  MAX_POR_CLIENTE,
  MAX_USOS,
  normalizarCodigo,
  validarCupom,
  type ErrosCupom,
  type RascunhoCupom,
  type TipoCupom,
} from '@/features/cuponsClinica/cupons';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';
import { focarPrimeiroErro } from '@/lib/focarErro';

const Cupom = iconeSistema('cupom');

const novoRascunho = (hoje: string): RascunhoCupom => ({
  codigo: '',
  descricao: '',
  tipo: 'percentual',
  valor: null,
  inicio: hoje,
  fim: '',
  maxUsos: '',
  maxPorCliente: '1',
  primeiraVisita: false,
  valeAvulso: true,
  todosServicos: true,
  servicos: [],
  valePacote: false,
  todosPacotes: true,
  pacotes: [],
  clienteId: null,
});

export default function AdminCupomFormPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const qc = useQueryClient();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const cId = clinicaAtivaId as string;
  const hoje = hojeLocal();

  const [r, setR] = useState<RascunhoCupom>(() => novoRascunho(hoje));
  const [cliente, setCliente] = useState<ClienteEscolhida | null>(null);
  const [erros, setErros] = useState<ErrosCupom>({});
  const [salvando, setSalvando] = useState(false);

  const { data: atual, isLoading: carregando } = useQuery({
    queryKey: ['cuponsClinica', 'detalhe', id],
    enabled: !!id,
    queryFn: () => cuponsClinicaRepo.obter(id as string),
  });
  const { data: servicos = [] } = useQuery({
    queryKey: ['cuponsClinica', 'servicos', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => servicesRepo.listAll(cId),
  });
  const { data: pacotes = [] } = useQuery({
    queryKey: ['cuponsClinica', 'pacotes', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => packagesRepo.listTemplates(cId, false),
  });

  // Editando: preenche uma vez com o cupom salvo.
  const preencheu = useRef(false);
  useEffect(() => {
    if (preencheu.current || !atual) return;
    preencheu.current = true;
    setR({
      codigo: atual.codigo,
      descricao: atual.descricao ?? '',
      tipo: atual.tipo,
      valor: atual.valor,
      inicio: atual.inicio,
      fim: atual.fim ?? '',
      maxUsos: atual.maxUsos != null ? String(atual.maxUsos) : '',
      maxPorCliente: atual.maxPorCliente != null ? String(atual.maxPorCliente) : '',
      primeiraVisita: atual.primeiraVisita,
      valeAvulso: atual.valeAvulso,
      todosServicos: !atual.servicosIds,
      servicos: atual.servicosIds ?? [],
      valePacote: atual.valePacote,
      todosPacotes: !atual.pacotesIds,
      pacotes: atual.pacotesIds ?? [],
      clienteId: atual.clienteId,
    });
    setCliente(atual.clienteId ? { id: atual.clienteId, nome: atual.clienteNome ?? '' } : null);
  }, [atual]);

  const travado = !!atual && atual.usos > 0;
  const mudar = (m: Partial<RascunhoCupom>) => {
    setR((x) => ({ ...x, ...m }));
    const limpar = Object.keys(m) as (keyof ErrosCupom)[];
    setErros((e) => {
      const n = { ...e };
      for (const k of limpar) delete n[k];
      if ('todosServicos' in m || 'valeAvulso' in m) delete n.servicos;
      if ('todosPacotes' in m || 'valePacote' in m) delete n.pacotes;
      if ('valeAvulso' in m || 'valePacote' in m) delete n.onde;
      return n;
    });
  };
  const alternarServico = (sid: string) =>
    mudar({ servicos: r.servicos.includes(sid) ? r.servicos.filter((s) => s !== sid) : [...r.servicos, sid] });
  const alternarPacote = (pid: string) =>
    mudar({ pacotes: r.pacotes.includes(pid) ? r.pacotes.filter((p) => p !== pid) : [...r.pacotes, pid] });

  const voltar = () => navigate(id ? `${base}/cupons/${id}` : `${base}/cupons`);

  const salvar = async () => {
    const e = validarCupom(r);
    setErros(e);
    if (Object.values(e).some(Boolean)) {
      toast.error(t('cupomClinica.erroConfira'));
      focarPrimeiroErro();
      return;
    }
    setSalvando(true);
    try {
      const novoId = await cuponsClinicaRepo.salvar(cId, id ?? null, { ...r, clienteId: cliente?.id ?? null }, atual?.ativo ?? true);
      toast.success(t(id ? 'cupomClinica.salvo' : 'cupomClinica.criado'));
      await qc.invalidateQueries({ queryKey: ['cuponsClinica'] });
      navigate(`${base}/cupons/${novoId}`, { replace: true });
    } catch (err) {
      toast.error(humanizeError(err, t('cupomClinica.erroSalvar')));
    } finally {
      setSalvando(false);
    }
  };

  if (id && carregando) return <Loading variant="detalhe" linhas={4} />;
  if (id && !atual) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={() => navigate(`${base}/cupons`)} title={t('cupomClinica.editar')} />
        <EmptyState icon={<TicketPercent className="h-6 w-6" />} title={t('cupomClinica.naoEncontrado')} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={voltar} title={t(id ? 'cupomClinica.editar' : 'cupomClinica.novo')} />

      <div className="flex flex-col gap-8">
        <section>
          <p className="eyebrow">{t('cupomClinica.codigoEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('cupomClinica.oCupom')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            {travado && (
              <p className="rounded-xl bg-status-warning/10 p-3 text-sm text-ink" role="note">
                {t('cupomClinica.travadoDica')}
              </p>
            )}
            <Input
              label={t('cupomClinica.codigo')}
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={CODIGO_MAX}
              className="num"
              disabled={travado}
              value={r.codigo}
              hint={t('cupomClinica.codigoDica')}
              error={erros.codigo ? t(erros.codigo) : undefined}
              onChange={(e) => mudar({ codigo: normalizarCodigo(e.target.value) })}
            />
            <div>
              <p className="label">{t('cupomClinica.desconto')}</p>
              <Tabs<TipoCupom>
                className="mb-2"
                value={r.tipo}
                onChange={(tipo) => !travado && mudar({ tipo, valor: null })}
                items={[
                  { id: 'percentual', label: '%', icon: <Percent className="h-4 w-4" /> },
                  { id: 'reais', label: 'R$', icon: <DollarSign className="h-4 w-4" /> },
                ]}
              />
              {r.tipo === 'reais' ? (
                <MoneyInput
                  aria-label={t('cupomClinica.valorDesconto')}
                  disabled={travado}
                  value={r.valor}
                  onChange={(v) => mudar({ valor: v })}
                  error={erros.valor ? t(erros.valor) : undefined}
                />
              ) : (
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.01"
                  aria-label={t('cupomClinica.valorDesconto')}
                  disabled={travado}
                  className="num"
                  placeholder="10"
                  rightIcon={<Percent className="h-3.5 w-3.5" />}
                  value={r.valor ?? ''}
                  error={erros.valor ? t(erros.valor) : undefined}
                  onChange={(e) => mudar({ valor: e.target.value === '' ? null : Number(e.target.value.replace(',', '.')) })}
                />
              )}
            </div>
            <div>
              <label className="label" htmlFor="cupom-descricao">
                {t('cupomClinica.descricao')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </label>
              <textarea
                id="cupom-descricao"
                rows={2}
                maxLength={DESCRICAO_MAX}
                className="input-field resize-none"
                placeholder={t('cupomClinica.descricaoDica')}
                value={r.descricao}
                onChange={(e) => mudar({ descricao: e.target.value })}
              />
            </div>
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('cupomClinica.regrasEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('cupomClinica.regras')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={t('cupomClinica.inicio')}
                type="date"
                value={r.inicio}
                leftIcon={<CalendarDays className="h-4 w-4" />}
                onChange={(e) => mudar({ inicio: e.target.value || hoje })}
              />
              <Input
                label={`${t('cupomClinica.fim')} · ${t('formulario.optional')}`}
                type="date"
                min={r.inicio}
                value={r.fim}
                leftIcon={<CalendarDays className="h-4 w-4" />}
                error={erros.fim ? t(erros.fim) : undefined}
                onChange={(e) => mudar({ fim: e.target.value })}
              />
              <Input
                label={`${t('cupomClinica.maxUsos')} · ${t('formulario.optional')}`}
                type="number"
                inputMode="numeric"
                min="1"
                max={MAX_USOS}
                className="num"
                hint={t('cupomClinica.maxUsosDica')}
                value={r.maxUsos}
                error={erros.maxUsos ? t(erros.maxUsos) : undefined}
                onChange={(e) => mudar({ maxUsos: e.target.value.replace(/\D/g, '') })}
              />
              <Input
                label={`${t('cupomClinica.maxPorCliente')} · ${t('formulario.optional')}`}
                type="number"
                inputMode="numeric"
                min="1"
                max={MAX_POR_CLIENTE}
                className="num"
                hint={t('cupomClinica.maxPorClienteDica')}
                value={r.maxPorCliente}
                error={erros.maxPorCliente ? t(erros.maxPorCliente) : undefined}
                onChange={(e) => mudar({ maxPorCliente: e.target.value.replace(/\D/g, '') })}
              />
            </div>
            <label className="flex cursor-pointer items-start gap-2 text-base text-ink">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-primary"
                checked={r.primeiraVisita}
                onChange={(e) => mudar({ primeiraVisita: e.target.checked })}
              />
              <span>
                {t('cupomClinica.primeiraVisita')}
                <span className="block text-sm text-ink-muted">{t('cupomClinica.primeiraVisitaDica')}</span>
              </span>
            </label>
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('cupomClinica.ondeEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('cupomClinica.onde')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <label className="flex cursor-pointer items-start gap-2 text-base text-ink">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-primary"
                checked={r.valeAvulso}
                onChange={(e) => mudar({ valeAvulso: e.target.checked })}
              />
              <span>
                {t('cupomClinica.valeAvulso')}
                <span className="block text-sm text-ink-muted">{t('cupomClinica.valeAvulsoDica')}</span>
              </span>
            </label>
            {r.valeAvulso && (
              <EscolherItens
                todos={r.todosServicos}
                onTodos={(todosServicos) => mudar({ todosServicos })}
                rotuloTodos={t('cupomClinica.todosServicos')}
                rotuloAlguns={t('cupomClinica.algunsServicos')}
                itens={servicos.map((s) => ({ id: s.id, nome: s.nome }))}
                marcados={r.servicos}
                onAlternar={alternarServico}
                erro={erros.servicos ? t(erros.servicos) : undefined}
              />
            )}
            <label className="flex cursor-pointer items-start gap-2 text-base text-ink">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-primary"
                checked={r.valePacote}
                onChange={(e) => mudar({ valePacote: e.target.checked })}
              />
              <span>
                {t('cupomClinica.valePacote')}
                <span className="block text-sm text-ink-muted">{t('cupomClinica.valePacoteDica')}</span>
              </span>
            </label>
            {r.valePacote && (
              <EscolherItens
                todos={r.todosPacotes}
                onTodos={(todosPacotes) => mudar({ todosPacotes })}
                rotuloTodos={t('cupomClinica.todosPacotes')}
                rotuloAlguns={t('cupomClinica.algunsPacotes')}
                itens={pacotes.map((p) => ({ id: p.id, nome: p.titulo }))}
                marcados={r.pacotes}
                onAlternar={alternarPacote}
                erro={erros.pacotes ? t(erros.pacotes) : undefined}
              />
            )}
            {erros.onde && <p data-erro className="text-sm text-status-error">{t(erros.onde)}</p>}
            <div>
              <p className="label">
                {t('cupomClinica.soUmaCliente')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </p>
              <EscolherCliente clinicaId={cId} valor={cliente} onChange={setCliente} />
              <p className="mt-1 text-xs text-ink-muted">{t('cupomClinica.soUmaClienteDica')}</p>
            </div>
          </div>
        </section>

        <StickyActionBar>
          <Button variant="cancel" onClick={voltar} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={salvar} loading={salvando} leftIcon={<Cupom className="h-4 w-4" />}>
            {t(id ? 'comum.salvar' : 'cupomClinica.criar')}
          </Button>
        </StickyActionBar>
      </div>
    </div>
  );
}

/** Todos ou alguns (serviços ou pacotes): as abas e a lista para marcar. */
function EscolherItens({
  todos,
  onTodos,
  rotuloTodos,
  rotuloAlguns,
  itens,
  marcados,
  onAlternar,
  erro,
}: {
  todos: boolean;
  onTodos: (todos: boolean) => void;
  rotuloTodos: string;
  rotuloAlguns: string;
  itens: { id: string; nome: string }[];
  marcados: string[];
  onAlternar: (id: string) => void;
  erro?: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <Tabs<'todos' | 'alguns'>
        value={todos ? 'todos' : 'alguns'}
        onChange={(v) => onTodos(v === 'todos')}
        items={[
          { id: 'todos', label: rotuloTodos },
          { id: 'alguns', label: rotuloAlguns },
        ]}
      />
      {!todos && (
        <fieldset>
          <legend className="sr-only">{rotuloAlguns}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {itens.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-2 text-base text-ink">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-primary"
                  checked={marcados.includes(s.id)}
                  onChange={() => onAlternar(s.id)}
                />
                <span className="min-w-0 truncate">{s.nome}</span>
              </label>
            ))}
          </div>
          {erro && <p className="mt-2 text-sm text-status-error">{erro}</p>}
        </fieldset>
      )}
    </div>
  );
}
