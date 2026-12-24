// Editor do modelo de orientações (14.4): título, texto com as variáveis, a
// lista "Para usar em casa" e os serviços. Prévia como a cliente vê.
import { useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Power } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import toast from 'react-hot-toast';
import { orientacoesRepo } from '@/repositories/orientacoes';
import { servicesRepo } from '@/repositories/services';
import { productsRepo } from '@/repositories/products';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { SecaoForm } from '@/components/common/SecaoForm';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';
import { Loading } from '@/components/common/Loading';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import { LeituraOrientacao } from '@/features/orientacoes/LeituraOrientacao';
import { ProdutosCasaEditor } from '@/features/orientacoes/ProdutosCasaEditor';
import {
  EXEMPLOS,
  LIMITES,
  RASCUNHO_VAZIO,
  VARIAVEIS,
  preencherVariaveis,
  servicosEmOutroModelo,
  validarModelo,
  type ModeloOrientacao,
  type RascunhoModelo,
} from '@/features/orientacoes/orientacoes';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

const Equipe = iconeSistema('equipe');
const Lapis = iconeSistema('lapis');
const Excluir = iconeSistema('excluir');

type Aba = 'editar' | 'previa';

export default function ModeloOrientacaoEditorPage() {
  const { modeloId = '' } = useParams<{ modeloId: string }>();
  const [busca] = useSearchParams();
  const isProf = useLocation().pathname.startsWith('/profissional');
  const base = isProf ? '/profissional/modelos-orientacao' : '/admin/modelos-orientacao';
  const clinicaId = useAuth((s) => s.clinicaAtivaId);

  const { data, isLoading } = useQuery({
    queryKey: ['orientacoes', 'editor', clinicaId],
    enabled: !!clinicaId,
    queryFn: async () => {
      const cId = clinicaId as string;
      const [modelos, servicos, produtos] = await Promise.all([
        orientacoesRepo.modelos(cId),
        servicesRepo.listAll(cId),
        productsRepo.list(cId, true).catch(() => []),
      ]);
      return { modelos, servicos, produtos };
    },
  });

  if (isLoading || !data || !clinicaId) return <Loading variant="formulario" linhas={4} />;

  const isNew = modeloId === 'novo';
  const modelo = isNew ? null : data.modelos.find((m) => m.id === modeloId) ?? null;
  const nExemplo = busca.get('exemplo');
  const exemplo = nExemplo === null ? undefined : EXEMPLOS[Number(nExemplo)];
  const inicial: RascunhoModelo = modelo
    ? { ...modelo }
    : { ...RASCUNHO_VAZIO, compartilhado: true, ...(exemplo ? { titulo: exemplo.titulo, texto: exemplo.texto, produtos: exemplo.produtos } : {}) };

  return (
    <Editor
      key={modeloId}
      clinicaId={clinicaId}
      base={base}
      modelo={modelo}
      isNew={isNew}
      inicial={inicial}
      modelos={data.modelos}
      servicos={data.servicos.map((s) => ({ id: s.id, nome: s.nome }))}
      catalogo={data.produtos.map((p) => ({ id: p.id, nome: p.nome }))}
    />
  );
}

function Editor({
  clinicaId,
  base,
  modelo,
  isNew,
  inicial,
  modelos,
  servicos,
  catalogo,
}: {
  clinicaId: string;
  base: string;
  modelo: ModeloOrientacao | null;
  isNew: boolean;
  inicial: RascunhoModelo;
  modelos: ModeloOrientacao[];
  servicos: { id: string; nome: string }[];
  catalogo: { id: string; nome: string }[];
}) {
  const t = useT();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const userId = useAuth((s) => s.userId);
  const isAdmin = useAuth((s) => s.isAdmin());
  const [r, setR] = useState<RascunhoModelo>(inicial);
  const [aba, setAba] = useState<Aba>('editar');
  const [salvando, setSalvando] = useState(false);
  const textoRef = useRef<HTMLTextAreaElement>(null);

  const editavel = isNew || isAdmin || modelo?.criadoPor === userId;
  const emOutro = servicosEmOutroModelo(modelos, modelo?.id ?? null);
  const muda = <K extends keyof RascunhoModelo>(campo: K, valor: RascunhoModelo[K]) => setR((x) => ({ ...x, [campo]: valor }));
  const alternarServico = (id: string) =>
    muda('servicoIds', r.servicoIds.includes(id) ? r.servicoIds.filter((s) => s !== id) : [...r.servicoIds, id]);

  /** Põe a variável onde o cursor está no texto. */
  const inserir = (v: string) => {
    const el = textoRef.current;
    const marca = `{{${v}}}`;
    const ini = el?.selectionStart ?? r.texto.length;
    const fim = el?.selectionEnd ?? r.texto.length;
    muda('texto', r.texto.slice(0, ini) + marca + r.texto.slice(fim));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(ini + marca.length, ini + marca.length);
    });
  };

  const atualizar = () => qc.invalidateQueries({ queryKey: ['orientacoes'] });

  const salvar = async () => {
    // Desligado ou só meu: os serviços somem da tela e não vão para o banco.
    const final = r.ativo && r.compartilhado ? r : { ...r, servicoIds: [] };
    const erro = validarModelo(final);
    if (erro) { toast.error(t(erro)); return; }
    setSalvando(true);
    try {
      const id = await orientacoesRepo.salvar(clinicaId, modelo?.id ?? null, final);
      toast.success(t('orientacoes.salvo'));
      await atualizar();
      if (isNew) navigate(`${base}/${id}`, { replace: true });
    } catch (e) {
      toast.error(humanizeError(e, t('orientacoes.erroSalvar')));
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async () => {
    if (!modelo) return;
    const ok = await confirmar({
      variant: 'danger',
      title: t('orientacoes.excluirTitulo'),
      message: t('orientacoes.excluirDesc', { nome: modelo.titulo }),
      confirmLabel: t('orientacoes.excluir'),
    });
    if (!ok) return;
    setSalvando(true);
    try {
      await orientacoesRepo.excluir(modelo.id);
      toast.success(t('orientacoes.excluido'));
      await atualizar();
      navigate(base);
    } catch (e) {
      toast.error(humanizeError(e, t('orientacoes.erroExcluir')));
      setSalvando(false);
    }
  };

  if (!isNew && !modelo) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={() => navigate(base)} title={t('orientacoes.modelosTitulo')} />
        <p className="text-ink-muted">{t('orientacoes.naoEncontrado')}</p>
      </div>
    );
  }

  const exemploVars = {
    cliente: t('orientacoes.exemploCliente'),
    servico: servicos.find((s) => r.servicoIds.includes(s.id))?.nome ?? t('orientacoes.exemploServico'),
    profissional: t('orientacoes.exemploProfissional'),
    clinica: t('orientacoes.exemploClinica'),
    data: new Date().toLocaleDateString('pt-BR'),
  };
  const comServicos = r.ativo && r.compartilhado;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate(base)}
        title={isNew ? t('orientacoes.novoModelo') : t('orientacoes.editarModelo')}
        subtitle={editavel ? t('orientacoes.editorSub') : t('orientacoes.soLeitura')}
      />

      <Tabs<Aba>
        className="mb-8"
        value={aba}
        onChange={setAba}
        items={[
          { id: 'editar', label: t('modelos.tabEdit'), icon: <Lapis className="h-4 w-4" /> },
          { id: 'previa', label: t('modelos.preview.open'), icon: <Eye className="h-4 w-4" /> },
        ]}
      />

      {aba === 'previa' ? (
        <div className="rounded-2xl bg-bg-card p-6 shadow-card sm:p-8">
          <LeituraOrientacao
            titulo={preencherVariaveis(r.titulo, exemploVars) || t('orientacoes.tituloLabel')}
            meta={[exemploVars.clinica, exemploVars.data, exemploVars.profissional].join(' · ')}
            texto={preencherVariaveis(r.texto, exemploVars)}
            produtos={r.produtos.filter((p) => p.nome.trim())}
          />
          <p className="mt-6 text-sm text-ink-muted">{t('orientacoes.previaAviso')}</p>
        </div>
      ) : (
        <fieldset disabled={!editavel} className="flex min-w-0 flex-col gap-8">
          <SecaoForm eyebrow={t('modelos.eyebrowModel')} titulo={t('orientacoes.secaoModelo')}>
            <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <div className="p-4">
                <Input
                  label={t('orientacoes.tituloLabel')}
                  placeholder={t('orientacoes.tituloExemplo')}
                  value={r.titulo}
                  maxLength={LIMITES.titulo}
                  onChange={(e) => muda('titulo', e.target.value)}
                />
              </div>
              <div className="divide-y divide-divider border-t border-divider">
                <LinhaInterruptor
                  icone={<Power />}
                  titulo={t('orientacoes.ativo')}
                  descricao={r.ativo ? t('orientacoes.ativoOn') : t('orientacoes.ativoOff')}
                  ligado={r.ativo}
                  onToggle={() => muda('ativo', !r.ativo)}
                  disabled={!editavel}
                />
                <LinhaInterruptor
                  icone={<Equipe />}
                  titulo={t('modelos.share.title')}
                  descricao={r.compartilhado ? t('modelos.share.on') : t('orientacoes.privadoDesc')}
                  ligado={r.compartilhado}
                  onToggle={() => muda('compartilhado', !r.compartilhado)}
                  disabled={!editavel}
                />
              </div>
            </div>
          </SecaoForm>

          <SecaoForm eyebrow={t('modelos.eyebrowSections')} titulo={t('orientacoes.textoLabel')} apoio={t('orientacoes.textoDica')}>
            <div className="rounded-2xl bg-bg-card p-4 shadow-card">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="text-sm text-ink-muted">{t('orientacoes.inserir')}</span>
                {VARIAVEIS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => inserir(v)}
                    className="rounded-full bg-soft-green px-3 py-1 text-sm font-semibold text-primary hover:opacity-80"
                  >
                    {t(`orientacoes.var.${v}`)}
                  </button>
                ))}
              </div>
              <textarea
                ref={textoRef}
                rows={14}
                value={r.texto}
                maxLength={LIMITES.texto}
                onChange={(e) => muda('texto', e.target.value)}
                placeholder={t('orientacoes.textoExemplo')}
                aria-label={t('orientacoes.textoLabel')}
                className="input-field leading-relaxed"
              />
              <p className="mt-2 text-right text-sm text-ink-muted">
                {r.texto.length} / {LIMITES.texto}
              </p>
            </div>
          </SecaoForm>

          <SecaoForm eyebrow={t('orientacoes.eyebrowReceita')} titulo={t('orientacoes.paraCasa')} apoio={t('orientacoes.paraCasaDica')}>
            <div className="rounded-2xl bg-bg-card p-4 shadow-card">
              <ProdutosCasaEditor produtos={r.produtos} onChange={(p) => muda('produtos', p)} catalogo={catalogo} />
            </div>
          </SecaoForm>

          <SecaoForm eyebrow={t('orientacoes.eyebrowEnvio')} titulo={t('orientacoes.servicosTitulo')} apoio={t('orientacoes.servicosDica')}>
            <div className="rounded-2xl bg-bg-card p-4 shadow-card">
              {!comServicos ? (
                <p className="text-sm text-ink-muted">
                  {r.ativo ? t('orientacoes.servicosPrivado') : t('orientacoes.servicosDesligado')}
                </p>
              ) : servicos.length === 0 ? (
                <p className="text-sm text-ink-muted">{t('orientacoes.semServicosClinica')}</p>
              ) : (
                <fieldset>
                  <legend className="sr-only">{t('orientacoes.servicosTitulo')}</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {servicos.map((s) => {
                      const outro = emOutro.get(s.id);
                      return (
                        <label key={s.id} className="flex cursor-pointer items-start gap-2 text-base text-ink">
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 accent-primary"
                            checked={r.servicoIds.includes(s.id)}
                            disabled={!!outro}
                            onChange={() => alternarServico(s.id)}
                          />
                          <span className="min-w-0">
                            <span className="block truncate">{s.nome}</span>
                            {outro && (
                              <span className="block truncate text-sm text-ink-muted">
                                {t('orientacoes.jaEm', { nome: outro })}
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}
            </div>
          </SecaoForm>
        </fieldset>
      )}

      {editavel && (
        <StickyActionBar>
          {!isNew && (
            <Button variant="outline" leftIcon={<Excluir className="h-4 w-4" />} onClick={excluir} disabled={salvando} aria-label={t('orientacoes.excluir')}>
              <span className="hidden sm:inline">{t('orientacoes.excluir')}</span>
            </Button>
          )}
          <Button variant="cancel" onClick={() => navigate(base)} disabled={salvando}>
            {t('comum.cancelar')}
          </Button>
          <Button loading={salvando} onClick={salvar}>
            {t('comum.salvar')}
          </Button>
        </StickyActionBar>
      )}
    </div>
  );
}
