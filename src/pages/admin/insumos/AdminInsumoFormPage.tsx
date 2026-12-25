// Novo insumo e editar insumo (item 11.4): nome, unidade de uso (U, ml, g...),
// a embalagem de compra e quanto vem nela (um frasco de 100 U), o estoque
// mínimo para o alerta e se está ativo. Depois do primeiro movimento a unidade
// fica travada (o banco também recusa).
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { insumosRepo } from '@/repositories/insumos';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { SecaoForm } from '@/components/common/SecaoForm';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import {
  EMBALAGEM_MAX,
  NOME_MAX,
  UNIDADES_INSUMO,
  lerUnidade,
  validarInsumo,
  type ErrosInsumo,
  type RascunhoInsumo,
} from '@/features/insumos/insumos';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';
import { focarPrimeiroErro } from '@/lib/focarErro';

const Insumos = iconeSistema('insumos');

const NOVO: RascunhoInsumo = { nome: '', unidade: 'unidade', embalagem: '', conteudo: '1', minimo: '', ativo: true };

export default function AdminInsumoFormPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const qc = useQueryClient();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const [r, setR] = useState<RascunhoInsumo>(NOVO);
  const [erros, setErros] = useState<ErrosInsumo>({});
  const [salvando, setSalvando] = useState(false);

  const { data: atual, isLoading } = useQuery({
    queryKey: ['insumos', 'detalhe', id],
    enabled: !!id,
    queryFn: () => insumosRepo.obter(id as string),
  });
  const { data: movimentos = [] } = useQuery({
    queryKey: ['insumos', 'movimentos', id],
    enabled: !!id,
    queryFn: () => insumosRepo.movimentos(id as string, 1),
  });
  const travada = movimentos.length > 0;

  const preencheu = useRef(false);
  useEffect(() => {
    if (preencheu.current || !atual) return;
    preencheu.current = true;
    setR({
      nome: atual.nome,
      unidade: atual.unidade,
      embalagem: atual.embalagem ?? '',
      conteudo: String(atual.conteudoEmbalagem),
      minimo: atual.estoqueMinimo ? String(atual.estoqueMinimo) : '',
      ativo: atual.ativo,
    });
  }, [atual]);

  const mudar = (m: Partial<RascunhoInsumo>) => {
    setR((x) => ({ ...x, ...m }));
    setErros((e) => {
      const n = { ...e };
      for (const k of Object.keys(m)) delete n[k as keyof ErrosInsumo];
      return n;
    });
  };

  const voltar = () => navigate(id ? `${base}/insumos/${id}` : `${base}/insumos`);

  const salvar = async () => {
    const e = validarInsumo(r);
    setErros(e);
    if (Object.values(e).some(Boolean)) {
      toast.error(t('insumos.erro.confira'));
      focarPrimeiroErro();
      return;
    }
    setSalvando(true);
    try {
      const novoId = await insumosRepo.salvar(clinicaAtivaId as string, id ?? null, r);
      toast.success(t(id ? 'insumos.salvo' : 'insumos.criado'));
      await qc.invalidateQueries({ queryKey: ['insumos'] });
      navigate(`${base}/insumos/${novoId}`, { replace: true });
    } catch (err) {
      toast.error(humanizeError(err, t('insumos.erroSalvar')));
    } finally {
      setSalvando(false);
    }
  };

  if (id && isLoading) return <Loading variant="formulario" linhas={4} />;
  if (id && !atual) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={() => navigate(`${base}/insumos`)} title={t('insumos.editar')} />
        <EmptyState icon={<Insumos />} title={t('insumos.naoEncontrado')} />
      </div>
    );
  }

  const un = r.unidade;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={voltar} title={t(id ? 'insumos.editar' : 'insumos.novo')} />

      <div className="flex flex-col gap-8">
        <SecaoForm eyebrow={t('insumos.form.eyebrow')} titulo={t('insumos.form.titulo')}>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <Input
              label={t('insumos.form.nome')}
              maxLength={NOME_MAX}
              placeholder={t('insumos.form.nomeDica')}
              value={r.nome}
              error={erros.nome ? t(erros.nome) : undefined}
              onChange={(e) => mudar({ nome: e.target.value })}
            />
            <div>
              <label className="label" htmlFor="insumo-unidade">
                {t('insumos.form.unidade')}
              </label>
              <select
                id="insumo-unidade"
                className="input-field"
                value={r.unidade}
                disabled={travada}
                onChange={(e) => mudar({ unidade: lerUnidade(e.target.value) })}
              >
                {UNIDADES_INSUMO.map((u) => (
                  <option key={u} value={u}>
                    {t(`insumos.unidade.${u}`)}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-ink-muted">{t(travada ? 'insumos.form.unidadeTravada' : 'insumos.form.unidadeDica')}</p>
            </div>
          </div>
        </SecaoForm>

        <SecaoForm eyebrow={t('insumos.form.compraEyebrow')} titulo={t('insumos.form.compra')} apoio={t('insumos.form.compraApoio')}>
          <div className="grid gap-4 rounded-2xl bg-bg-card p-4 shadow-card sm:grid-cols-2">
            <Input
              label={`${t('insumos.form.embalagem')} · ${t('formulario.optional')}`}
              maxLength={EMBALAGEM_MAX}
              placeholder={t('insumos.form.embalagemDica')}
              value={r.embalagem}
              error={erros.embalagem ? t(erros.embalagem) : undefined}
              onChange={(e) => mudar({ embalagem: e.target.value })}
            />
            <Input
              label={t('insumos.form.conteudo', { un })}
              inputMode="decimal"
              className="num"
              value={r.conteudo}
              rightIcon={<span className="text-xs text-ink-muted">{un}</span>}
              error={erros.conteudo ? t(erros.conteudo) : undefined}
              onChange={(e) => mudar({ conteudo: e.target.value })}
            />
            <Input
              label={`${t('insumos.form.minimo')} · ${t('formulario.optional')}`}
              inputMode="decimal"
              className="num"
              value={r.minimo}
              hint={t('insumos.form.minimoDica')}
              rightIcon={<span className="text-xs text-ink-muted">{un}</span>}
              error={erros.minimo ? t(erros.minimo) : undefined}
              onChange={(e) => mudar({ minimo: e.target.value })}
            />
          </div>
        </SecaoForm>

        {id && (
          <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <LinhaInterruptor
              titulo={t('insumos.form.ativo')}
              descricao={t('insumos.form.ativoDica')}
              ligado={r.ativo}
              onToggle={() => mudar({ ativo: !r.ativo })}
            />
          </div>
        )}

        <StickyActionBar>
          <Button variant="cancel" onClick={voltar} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={salvar} loading={salvando} leftIcon={<Save className="h-4 w-4" />}>
            {t(id ? 'comum.salvar' : 'insumos.criar')}
          </Button>
        </StickyActionBar>
      </div>
    </div>
  );
}
