import { useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Check, MoreVertical, Pencil, Power, Ticket, Trash2 } from 'lucide-react';
import { couponsRepo, type CupomInput } from '@/repositories/coupons';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import type { CicloCobranca, CupomModel, CupomTipo, PlanoModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { FiltroChips, ItemCard, ItemDado, ItemGrid, ItemMiniatura } from '@/components/common/ItemCard';
import { Modal } from '@/components/dialogs/Modal';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Tabs } from '@/components/ui/Tabs';
import { Toggle } from '@/components/ui/Toggle';
import { moeda, dataBR } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError, lerErro } from '@/lib/errors';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { diaLocal } from '@/features/evolucao/evolucao';
import { focarPrimeiroErro } from '@/lib/focarErro';

const Adicionar = iconeSistema('adicionar');
const Cupom = iconeSistema('cupom');

type Filtro = 'todos' | 'ativos' | 'inativos';
type Duracao = 'primeira' | 'n' | 'todas';

type Form = {
  id: string | null;
  codigo: string;
  descricao: string;
  tipo: CupomTipo;
  valor: string;
  duracao: Duracao;
  cobrancas: string;
  planosIds: string[];
  ciclos: CicloCobranca[];
  validade: string;
  maxUsos: string;
  ativo: boolean;
};
type Erros = Partial<Record<'codigo' | 'valor' | 'cobrancas', string>>;

const CICLOS: CicloCobranca[] = ['mensal', 'semestral', 'anual'];
const VAZIO: Form = {
  id: null,
  codigo: '',
  descricao: '',
  tipo: 'percentual',
  valor: '',
  duracao: 'primeira',
  cobrancas: '3',
  planosIds: [],
  ciclos: [],
  validade: '',
  maxUsos: '',
  ativo: true,
};
const SEM_CUPONS: CupomModel[] = [];
const SEM_PLANOS: PlanoModel[] = [];

const hoje = () => diaLocal(new Date().toISOString());
const expirado = (c: CupomModel) => !!c.validade && c.validade.slice(0, 10) < hoje();
const esgotado = (c: CupomModel) => c.maxUsos != null && c.usos >= c.maxUsos;

export default function SuperCuponsPage() {
  const t = useT();
  const qc = useQueryClient();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [form, setForm] = useState<Form | null>(null);

  const { data: lista = SEM_CUPONS, isLoading } = useQuery({ queryKey: ['super', 'cupons'], queryFn: () => couponsRepo.list() });
  const { data: planos = SEM_PLANOS } = useQuery({ queryKey: ['super', 'planos'], queryFn: () => subscriptionsRepo.listAll() });
  const recarregar = () => qc.invalidateQueries({ queryKey: ['super', 'cupons'] });

  const filtrados = useMemo(() => {
    const q = busca.trim().toUpperCase();
    return lista.filter((c) => {
      if (q && !c.codigo.includes(q) && !(c.descricao ?? '').toUpperCase().includes(q)) return false;
      if (filtro === 'ativos' && !c.ativo) return false;
      if (filtro === 'inativos' && c.ativo) return false;
      return true;
    });
  }, [lista, busca, filtro]);

  const filtros: { key: Filtro; label: string }[] = [
    { key: 'todos', label: t('comum.todos') },
    { key: 'ativos', label: t('appCliente.active') },
    { key: 'inativos', label: t('appCliente.inactive') },
  ];

  const novo = () => setForm({ ...VAZIO });
  const editar = (c: CupomModel) =>
    setForm({
      id: c.id,
      codigo: c.codigo,
      descricao: c.descricao ?? '',
      tipo: c.tipo,
      valor: String(c.valor),
      duracao: c.duracaoCobrancas == null ? 'todas' : c.duracaoCobrancas === 1 ? 'primeira' : 'n',
      cobrancas: c.duracaoCobrancas && c.duracaoCobrancas > 1 ? String(c.duracaoCobrancas) : '3',
      planosIds: c.planosIds ?? [],
      ciclos: c.ciclos ?? [],
      validade: c.validade ? c.validade.slice(0, 10) : '',
      maxUsos: c.maxUsos != null ? String(c.maxUsos) : '',
      ativo: c.ativo,
    });

  const alternar = async (c: CupomModel) => {
    try {
      await couponsRepo.update(c.id, { ativo: !c.ativo });
      toast.success(c.ativo ? t('superCupons.deactivated') : t('superCupons.activated'));
      recarregar();
    } catch (e) {
      toast.error(humanizeError(e, t('superCupons.saveError')));
    }
  };

  const excluir = async (c: CupomModel) => {
    const ok = await confirmar({
      variant: 'danger',
      title: t('superCupons.deleteConfirm'),
      message: t('superCupons.deleteDesc'),
      confirmLabel: t('comum.excluir'),
    });
    if (!ok) return;
    try {
      await couponsRepo.remove(c.id);
      toast.success(t('superCupons.deleted'));
      recarregar();
    } catch (e) {
      toast.error(humanizeError(e, t('superCupons.saveError')));
    }
  };

  const nomePlano = (id: string) => planos.find((p) => p.id === id)?.nome ?? '';

  /** "10% de desconto nas 3 primeiras cobranças" */
  const resumo = (c: CupomModel) => {
    const valor = c.tipo === 'percentual' ? `${c.valor}%` : moeda(c.valor);
    const quando =
      c.duracaoCobrancas == null
        ? t('superCupons.durAllShort')
        : c.duracaoCobrancas === 1
          ? t('superCupons.durFirstShort')
          : t('superCupons.durNShort', { n: c.duracaoCobrancas });
    return t('superCupons.summary', { valor, quando });
  };

  const onde = (c: CupomModel) => {
    const p = c.planosIds ? c.planosIds.map(nomePlano).filter(Boolean).join(', ') : t('superCupons.allPlans');
    const ci = c.ciclos ? c.ciclos.map((x) => t(`assinatura.cycle.${x}`)).join(', ') : t('superCupons.allCycles');
    return `${p} · ${ci}`;
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        title={t('superCupons.title')}
        subtitle={t('superCupons.subtitle')}
        actions={
          <>
            <Button leftIcon={<Adicionar />} onClick={novo} className="sm:hidden" aria-label={t('superCupons.new')}>
              <span className="sr-only">{t('superCupons.new')}</span>
            </Button>
            <Button leftIcon={<Adicionar />} onClick={novo} className="hidden sm:inline-flex">
              {t('superCupons.new')}
            </Button>
          </>
        }
      />

      <div className="mb-8 flex flex-col gap-4">
        <CampoBusca
          placeholder={t('superCupons.search')}
          value={busca}
          onChange={setBusca}
          aria-label={t('superCupons.search')}
        />
        <FiltroChips opcoes={filtros} valor={filtro} onChange={setFiltro} />
      </div>

      {isLoading ? (
        <Loading />
      ) : filtrados.length === 0 ? (
        <EmptyState
          icon={<Cupom />}
          title={t('superCupons.empty')}
          action={
            <Button leftIcon={<Adicionar />} onClick={novo}>
              {t('superCupons.new')}
            </Button>
          }
        />
      ) : (
        <section>
          <p className="eyebrow">{filtros.find((f) => f.key === filtro)!.label}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">
            {filtrados.length === 1 ? t('superCupons.countOne') : t('superCupons.countMany', { n: filtrados.length })}
          </h2>
          <ItemGrid>
            {filtrados.map((c) => (
              <ItemCard
                key={c.id}
                onAbrir={() => editar(c)}
                rotuloAbrir={t('superCupons.editAria', { codigo: c.codigo })}
                apagado={!c.ativo}
                midia={<ItemMiniatura icone={<Ticket />} />}
                titulo={<span className="num">{c.codigo}</span>}
                selos={
                  <>
                    {!c.ativo && <Badge tone="neutral">{t('superCupons.inactiveBadge')}</Badge>}
                    {c.ativo && expirado(c) && <Badge tone="error">{t('superCupons.expiredBadge')}</Badge>}
                    {c.ativo && !expirado(c) && esgotado(c) && <Badge tone="warning">{t('superCupons.soldOutBadge')}</Badge>}
                  </>
                }
                menu={<MenuCupom cupom={c} onEditar={() => editar(c)} onAlternar={() => alternar(c)} onExcluir={() => excluir(c)} />}
                rodape={
                  <div className="flex min-w-0 gap-6">
                    <ItemDado rotulo={t('superCupons.validity')} valor={c.validade ? dataBR(c.validade) : t('superCupons.noExpiry')} tom={expirado(c) ? 'erro' : undefined} />
                    <ItemDado
                      rotulo={t('superCupons.uses')}
                      valor={c.maxUsos != null ? t('superCupons.usesOf', { n: c.usos, max: c.maxUsos }) : t('superCupons.usesFree', { n: c.usos })}
                      tom={esgotado(c) ? 'alerta' : undefined}
                    />
                  </div>
                }
              >
                <p className="font-semibold text-ink">{resumo(c)}</p>
                <p className="line-clamp-2">{onde(c)}</p>
                {c.descricao && <p className="truncate">{c.descricao}</p>}
              </ItemCard>
            ))}
          </ItemGrid>
        </section>
      )}

      {form && <CupomModal form={form} setForm={setForm} planos={planos} onSalvo={recarregar} />}
    </div>
  );
}

function MenuCupom({
  cupom,
  onEditar,
  onAlternar,
  onExcluir,
}: {
  cupom: CupomModel;
  onEditar: () => void;
  onAlternar: () => void;
  onExcluir: () => void;
}) {
  const t = useT();
  const [aberto, setAberto] = useState(false);
  const item = (icone: ReactNode, rotulo: string, acao: () => void, perigo = false) => (
    <button
      type="button"
      onClick={() => {
        setAberto(false);
        acao();
      }}
      className={cn(
        'flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold hover:bg-bg [&>svg]:h-4 [&>svg]:w-4',
        perigo ? 'text-status-error' : 'text-ink',
      )}
    >
      {icone}
      {rotulo}
    </button>
  );
  return (
    <div className={cn('relative', aberto && 'z-30')}>
      <button type="button" onClick={() => setAberto((v) => !v)} className="icon-btn" aria-label={t('comum.acoes')} aria-expanded={aberto}>
        <MoreVertical className="h-5 w-5" />
      </button>
      {aberto && (
        <>
          <div role="presentation" className="fixed inset-0 z-40" onClick={() => setAberto(false)} />
          <div className="absolute right-0 z-50 mt-1 w-52 rounded-xl border border-divider bg-bg-card py-1 shadow-elev">
            {item(<Pencil />, t('superCupons.edit'), onEditar)}
            {item(cupom.ativo ? <Power /> : <Check />, cupom.ativo ? t('superCupons.deactivate') : t('superCupons.activate'), onAlternar)}
            <div className="my-1 border-t border-divider" />
            {item(<Trash2 />, t('superCupons.delete'), onExcluir, true)}
          </div>
        </>
      )}
    </div>
  );
}

/** Chips de escolha múltipla. Nada marcado = "todos". */
function ChipsMultiplos<K extends string>({
  todos,
  opcoes,
  valor,
  onChange,
}: {
  todos: string;
  opcoes: { key: K; label: string }[];
  valor: K[];
  onChange: (v: K[]) => void;
}) {
  const chip = (ativo: boolean) =>
    cn(
      'press h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors',
      ativo ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink hover:border-primary/40',
    );
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={valor.length === 0} onClick={() => onChange([])} className={chip(valor.length === 0)}>
        {todos}
      </button>
      {opcoes.map((o) => {
        const ativo = valor.includes(o.key);
        return (
          <button
            key={o.key}
            type="button"
            aria-pressed={ativo}
            onClick={() => onChange(ativo ? valor.filter((k) => k !== o.key) : [...valor, o.key])}
            className={chip(ativo)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function CupomModal({
  form,
  setForm,
  planos,
  onSalvo,
}: {
  form: Form;
  setForm: (f: Form | null) => void;
  planos: PlanoModel[];
  onSalvo: () => void;
}) {
  const t = useT();
  const [erros, setErros] = useState<Erros>({});
  const [salvando, setSalvando] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm({ ...form, [k]: v });
    if (k in erros) setErros({ ...erros, [k]: undefined });
  };

  const salvar = async () => {
    const valorNum = Number(String(form.valor).replace(',', '.'));
    const cobrancasNum = parseInt(form.cobrancas, 10);
    const e: Erros = {};
    if (!form.codigo.trim()) e.codigo = t('superCupons.errCode');
    if (!(valorNum > 0)) e.valor = t('superCupons.errValue');
    else if (form.tipo === 'percentual' && valorNum > 100) e.valor = t('superCupons.errPercent');
    if (form.duracao === 'n' && !(cobrancasNum >= 2)) e.cobrancas = t('superCupons.errCharges');
    setErros(e);
    if (Object.keys(e).length) {
      focarPrimeiroErro();
      return;
    }

    const input: CupomInput = {
      codigo: form.codigo,
      tipo: form.tipo,
      valor: valorNum,
      descricao: form.descricao || null,
      ativo: form.ativo,
      validade: form.validade || null,
      maxUsos: form.maxUsos ? parseInt(form.maxUsos, 10) : null,
      duracaoCobrancas: form.duracao === 'todas' ? null : form.duracao === 'primeira' ? 1 : cobrancasNum,
      planosIds: form.planosIds,
      ciclos: form.ciclos,
    };
    setSalvando(true);
    try {
      if (form.id) await couponsRepo.update(form.id, input);
      else await couponsRepo.create(input);
      toast.success(t('superCupons.saved'));
      setForm(null);
      onSalvo();
    } catch (err) {
      if (lerErro(err).code === '23505') setErros({ codigo: t('superCupons.errCodeTaken') });
      else toast.error(humanizeError(err, t('superCupons.saveError')));
    } finally {
      setSalvando(false);
    }
  };

  const duracoes: { key: Duracao; label: string }[] = [
    { key: 'primeira', label: t('superCupons.durFirst') },
    { key: 'n', label: t('superCupons.durN') },
    { key: 'todas', label: t('superCupons.durAll') },
  ];

  return (
    <Modal
      open
      onClose={() => setForm(null)}
      title={form.id ? t('superCupons.editTitle') : t('superCupons.newTitle')}
      subtitle={t('superCupons.formSub')}
      icon={<Ticket className="h-5 w-5" />}
      size="lg"
      footer={
        <div className="flex justify-end gap-3">
          <Button variant="cancel" onClick={() => setForm(null)}>
            {t('superCupons.cancel')}
          </Button>
          <Button onClick={salvar} loading={salvando}>
            {t('superCupons.save')}
          </Button>
        </div>
      }
    >
      <div className="space-y-8">
        <section className="space-y-4">
          <p className="eyebrow">{t('superCupons.secCode')}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t('superCupons.code')}
              value={form.codigo}
              onChange={(e) => set('codigo', e.target.value.toUpperCase().replace(/\s/g, ''))}
              placeholder="BEMVINDO10"
              error={erros.codigo}
              className="num"
            />
            <Input label={t('superCupons.desc')} value={form.descricao} onChange={(e) => set('descricao', e.target.value)} placeholder={t('superCupons.descPh')} />
          </div>
        </section>

        <section className="space-y-4">
          <p className="eyebrow">{t('superCupons.secDiscount')}</p>
          <Tabs<CupomTipo>
            items={[
              { id: 'percentual', label: t('superCupons.percent') },
              { id: 'reais', label: t('superCupons.reais') },
            ]}
            value={form.tipo}
            onChange={(v) => set('tipo', v)}
          />
          {form.tipo === 'reais' ? (
            <div>
              <span className="label">{t('superCupons.value')}</span>
              <MoneyInput value={Number(form.valor) || null} onChange={(v) => set('valor', v == null ? '' : v.toFixed(2))} />
              {erros.valor && <p data-erro className="mt-1 text-xs text-status-error">{erros.valor}</p>}
            </div>
          ) : (
            <Input
              label={t('superCupons.valuePercent')}
              value={form.valor}
              onChange={(e) => set('valor', e.target.value.replace(/[^\d,.]/g, ''))}
              placeholder="10"
              inputMode="decimal"
              error={erros.valor}
              className="num"
              rightIcon={<span className="text-sm font-semibold">%</span>}
            />
          )}

          <div>
            <span className="label">{t('superCupons.duration')}</span>
            <FiltroChips opcoes={duracoes} valor={form.duracao} onChange={(v) => set('duracao', v)} />
          </div>
          {form.duracao === 'n' && (
            <Input
              label={t('superCupons.howManyCharges')}
              value={form.cobrancas}
              onChange={(e) => set('cobrancas', e.target.value.replace(/\D/g, ''))}
              inputMode="numeric"
              error={erros.cobrancas}
              hint={t('superCupons.howManyHint')}
              className="num sm:max-w-48"
            />
          )}
          <p className="rounded-xl bg-soft-green px-4 py-3 text-sm text-ink">{t('superCupons.durationHelp')}</p>
        </section>

        <section className="space-y-4">
          <p className="eyebrow">{t('superCupons.secWhere')}</p>
          <div>
            <span className="label">{t('superCupons.plans')}</span>
            <ChipsMultiplos
              todos={t('superCupons.allPlans')}
              opcoes={planos.map((p) => ({ key: p.id, label: p.ativo ? p.nome : `${p.nome} (${t('appCliente.inactive').toLowerCase()})` }))}
              valor={form.planosIds}
              onChange={(v) => set('planosIds', v)}
            />
          </div>
          <div>
            <span className="label">{t('superCupons.cycles')}</span>
            <ChipsMultiplos<CicloCobranca>
              todos={t('superCupons.allCycles')}
              opcoes={CICLOS.map((c) => ({ key: c, label: t(`assinatura.cycle.${c}`) }))}
              valor={form.ciclos}
              onChange={(v) => set('ciclos', v)}
            />
          </div>
        </section>

        <section className="space-y-4">
          <p className="eyebrow">{t('superCupons.secLimits')}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={t('superCupons.validity')} type="date" value={form.validade} onChange={(e) => set('validade', e.target.value)} hint={t('superCupons.validityHint')} />
            <Input
              label={t('superCupons.maxUses')}
              value={form.maxUsos}
              onChange={(e) => set('maxUsos', e.target.value.replace(/\D/g, ''))}
              inputMode="numeric"
              hint={t('superCupons.maxUsesHint')}
              className="num"
            />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <div className="min-w-0">
              <p className="font-semibold text-primary">{t('superCupons.active')}</p>
              <p className="text-sm text-ink-muted">{t('superCupons.activeHint')}</p>
            </div>
            <Toggle checked={form.ativo} onChange={(v) => set('ativo', v)} label={t('superCupons.active')} />
          </div>
        </section>
      </div>
    </Modal>
  );
}
