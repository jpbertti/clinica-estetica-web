import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Camera, Check, Save } from 'lucide-react';
import { packagesRepo } from '@/repositories/packages';
import { planErrorMessage } from '@/features/flags/planErrors';
import { servicesRepo } from '@/repositories/services';
import { useAuth } from '@/stores/auth';
import type { PacoteTemplateModel, ServiceModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { ToggleTrack } from '@/components/ui/Toggle';
import { EmptyState } from '@/components/common/EmptyState';
import { Input } from '@/components/ui/Input';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Button } from '@/components/ui/Button';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Loading } from '@/components/common/Loading';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { atualizarTelas } from '@/lib/queryClient';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { EscolherFotoBiblioteca } from '@/features/biblioteca/EscolherFotoBiblioteca';
import { RemoverFoto } from '@/components/common/RemoverFoto';
import { CategoriaFormModal } from '@/components/admin/CategoriaFormModal';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { focarPrimeiroErro } from '@/lib/focarErro';
import { diaDaPromocao } from '@/utils/promocao';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';
import { useRegistroAtual } from '@/hooks/useRegistroAtual';
import { soOQueMudou } from '@/utils/soOQueMudou';

const Adicionar = iconeSistema('adicionar');
const VazioProcedimentos = iconeSistema('vazio-procedimentos');
const Pacotes = iconeSistema('vazio-pacotes');

interface LocationState {
  pacote?: PacoteTemplateModel;
}

interface ServiceLink {
  servicoId: string;
  quantidade: number;
}

const SESSION_OPTIONS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20];

export default function AdminAddEditPacotePage() {
  const navigate = useNavigate();
  const t = useT();
  const { state, pathname } = useLocation() as { state: LocationState | null; pathname: string };
  const editando = pathname.endsWith('/editar');
  const { registro, carregando } = useRegistroAtual('pacote', state?.pacote?.id, packagesRepo.getTemplate);
  const sumiu = editando && !carregando && !registro;
  useEffect(() => {
    if (!sumiu) return;
    toast.error(t('pacoteForm.notFound'));
    navigate('/admin/servicos?aba=pacotes', { replace: true });
  }, [sumiu, navigate, t]);
  if (carregando || sumiu) return <Loading variant="formulario" linhas={4} />;
  return <FormPacote key={registro?.id ?? 'novo'} registro={registro} />;
}

function FormPacote({ registro }: { registro: PacoteTemplateModel | null }) {
  const navigate = useNavigate();
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  // O que foi lido ao abrir: é contra ele que se vê o que mudou.
  const [initial] = useState(registro);
  const isEdit = !!initial;

  const fileRef = useRef<HTMLInputElement>(null);

  const [titulo, setTitulo] = useState(initial?.titulo ?? '');
  const [descricao, setDescricao] = useState(initial?.descricao ?? '');
  const [categoriaId, setCategoriaId] = useState(initial?.categoriaId ?? '');
  const [valorTotal, setValorTotal] = useState<number>(initial?.valorTotal ?? 0);
  const [precoPromocional, setPrecoPromocional] = useState<number | null>(
    initial?.precoPromocional ?? null
  );
  const [dataInicioPromocao, setDataInicioPromocao] = useState<string>(
    diaDaPromocao(initial?.dataInicioPromocao)
  );
  const [dataFimPromocao, setDataFimPromocao] = useState<string>(
    diaDaPromocao(initial?.dataFimPromocao)
  );
  const [ativo, setAtivo] = useState<boolean>(initial?.ativo ?? true);
  const [imagemUrl, setImagemUrl] = useState<string | null>(initial?.imagemUrl ?? null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const [services, setServices] = useState<ServiceModel[]>([]);
  const [categorias, setCategorias] = useState<{ id: string; nome: string }[]>([]);
  const [novaCategoria, setNovaCategoria] = useState(false);
  const [search, setSearch] = useState('');
  const [links, setLinks] = useState<Map<string, ServiceLink>>(() => {
    const map = new Map<string, ServiceLink>();
    (initial?.servicos ?? []).forEach((s) => {
      map.set(s.servicoId, { servicoId: s.servicoId, quantidade: s.quantidade });
    });
    return map;
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ titulo?: string; valorTotal?: string }>({});

  const carregar = useEvento(() => {
    if (!clinicaAtivaId) {
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const [s, cats] = await Promise.all([
          servicesRepo.listActive(clinicaAtivaId),
          servicesRepo.listCategories(clinicaAtivaId),
        ]);
        setServices(s);
        setCategorias(cats.map((c) => ({ id: c.id, nome: c.nome })));
      } catch (e) {
        falhou(e);
      } finally {
        setLoading(false);
      }
    })();
  });
  useEffect(() => carregar(), [carregar]);

  const onImageFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('procedimentoForm.invalidImage'));
      return;
    }
    setImageFile(file);
    const r = new FileReader();
    r.onload = (e) => setImagePreview(e.target?.result as string);
    r.readAsDataURL(file);
  };

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return services;
    return services.filter((s) => s.nome.toLowerCase().includes(q));
  }, [services, search]);

  // Quanto a cliente pagaria pelas mesmas sessões avulsas: referência para o preço do pacote.
  const valorAvulso = useMemo(() => {
    return Array.from(links.values()).reduce((acc, l) => {
      const svc = services.find((x) => x.id === l.servicoId);
      return acc + (svc ? svc.preco * l.quantidade : 0);
    }, 0);
  }, [links, services]);

  const totalSessoes = useMemo(() => {
    return Array.from(links.values()).reduce((acc, l) => acc + l.quantidade, 0);
  }, [links]);

  const montar = () => ({
    titulo: titulo.trim(),
    descricao: descricao.trim() || null,
    valorTotal,
    quantidadeSessoes: totalSessoes,
    imagemUrl,
    categoriaId: categoriaId || null,
    ativo,
    precoPromocional,
    dataInicioPromocao: dataInicioPromocao || null,
    dataFimPromocao: dataFimPromocao || null,
  });
  const [lido] = useState(() => ({ dados: montar(), sessoes: JSON.stringify(Array.from(links.values())) }));

  const togglePick = (svcId: string) => {
    setLinks((prev) => {
      const next = new Map(prev);
      if (next.has(svcId)) next.delete(svcId);
      else next.set(svcId, { servicoId: svcId, quantidade: 5 });
      return next;
    });
  };

  const setQuantidade = (svcId: string, qtd: number) => {
    setLinks((prev) => {
      const next = new Map(prev);
      const existing = next.get(svcId);
      if (existing) next.set(svcId, { ...existing, quantidade: qtd });
      return next;
    });
  };

  const handleSave = async () => {
    const newErrors: { titulo?: string; valorTotal?: string } = {};
    if (!titulo.trim()) newErrors.titulo = t('comum.requiredField');
    if (valorTotal <= 0) newErrors.valorTotal = t('comum.requiredField');
    if (newErrors.titulo || newErrors.valorTotal) {
      setErrors(newErrors);
      focarPrimeiroErro();
      return;
    }
    if (links.size === 0) {
      toast.error(t('pacoteForm.selectAtLeastOne'));
      return;
    }
    if (precoPromocional != null && precoPromocional >= valorTotal) {
      toast.error(t('pacoteForm.promoLessThanTotal'));
      return;
    }
    setSaving(true);
    try {
      let imagem = imagemUrl;
      if (imageFile) {
        imagem = await servicesRepo.uploadServiceImage(clinicaAtivaId!, imageFile);
      }
      const payload = { ...montar(), imagemUrl: imagem };
      const items = Array.from(links.values());
      if (isEdit && initial) {
        const mudou = soOQueMudou(lido.dados, payload);
        if (Object.keys(mudou).length > 0) await packagesRepo.updateTemplate(initial.id, mudou);
        if (JSON.stringify(items) !== lido.sessoes) {
          await packagesRepo.replaceTemplateServices(
            initial.id,
            items.map((i) => ({ servicoId: i.servicoId, quantidade: i.quantidade }))
          );
        }
        toast.success(t('pacoteForm.updated'));
      } else {
        if (!clinicaAtivaId) {
          toast.error(t('procedimentoForm.selectClinic'));
          return;
        }
        const created = await packagesRepo.createTemplate(clinicaAtivaId, payload);
        const newId = created.id;
        if (newId) {
          await packagesRepo.replaceTemplateServices(
            newId,
            items.map((i) => ({ servicoId: i.servicoId, quantidade: i.quantidade }))
          );
        }
        toast.success(t('pacoteForm.created'));
      }
      void atualizarTelas();
      navigate('/admin/servicos?aba=pacotes');
    } catch (e) {
      toast.error(planErrorMessage(e) ?? humanizeError(e, t('pacoteForm.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading variant="formulario" linhas={4} />;

  const temFoto = !!(imagePreview || imagemUrl);
  const temPromo = precoPromocional != null && precoPromocional > 0;
  const promoInvalida = temPromo && precoPromocional! >= valorTotal && valorTotal > 0;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate('/admin/servicos?aba=pacotes')}
        title={isEdit ? t('pacoteForm.editTitle') : t('pacoteForm.newTitle')}
      />

      <div className="flex flex-col gap-8">
        {/* Foto: opcional, numa linha */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="relative shrink-0"
            aria-label={t('clienteNovo.choosePhoto')}
          >
            <span className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl bg-soft-gold">
              {temFoto ? (
                <img loading="lazy" decoding="async" src={imagePreview ?? imagemUrl ?? ''} alt="" className="h-full w-full object-cover" />
              ) : (
                <Pacotes className="h-8 w-8 text-accent" />
              )}
            </span>
            <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-bg bg-accent text-white">
              <Camera className="h-4 w-4" />
            </span>
          </button>
          <div className="min-w-0">
            {isEdit && titulo && <p className="truncate text-base font-semibold text-primary">{titulo}</p>}
            <div className="flex flex-wrap items-center gap-x-4">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="min-h-10 text-base font-semibold text-primary underline-offset-4 hover:underline"
              >
                {temFoto ? t('formulario.changePhoto') : t('clienteNovo.choosePhoto')}
              </button>
              {temFoto && (
                <RemoverFoto
                  onClick={() => {
                    setImagemUrl(null);
                    setImageFile(null);
                    setImagePreview(null);
                    if (fileRef.current) fileRef.current.value = '';
                  }}
                />
              )}
            </div>
            <EscolherFotoBiblioteca
              atual={imagePreview ? null : imagemUrl}
              onEscolher={(c) => {
                setImagemUrl(c);
                setImageFile(null);
                setImagePreview(null);
              }}
            />
            {!isEdit && <p className="text-sm text-ink-muted">{t('formulario.optional')}</p>}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => onImageFile(e.target.files?.[0] ?? null)}
          />
        </div>

        <section>
          <p className="eyebrow">{t('pacoteForm.infoEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('pacoteForm.info')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <Input
              label={t('pacoteForm.packageTitleLabel')}
              value={titulo}
              error={errors.titulo}
              placeholder={t('pacoteForm.titlePlaceholder')}
              onChange={(e) => {
                setTitulo(e.target.value);
                if (errors.titulo) setErrors((p) => ({ ...p, titulo: undefined }));
              }}
            />
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="label mb-0" htmlFor="pacf-categoria">{t('procedimentoForm.category')}</label>
                <Button size="sm" leftIcon={<Adicionar />} onClick={() => setNovaCategoria(true)}>
                  {t('servicos.newCategory')}
                </Button>
              </div>
              <select
                id="pacf-categoria"
                value={categoriaId}
                onChange={(e) => setCategoriaId(e.target.value)}
                className="input-field"
              >
                <option value="">{t('procedimentoForm.selectDots')}</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
              <CategoriaFormModal
                open={novaCategoria}
                initial={null}
                onClose={() => setNovaCategoria(false)}
                onSaved={(c) => {
                  setNovaCategoria(false);
                  setCategorias((lista) => (lista.some((x) => x.id === c.id) ? lista : [...lista, c]));
                  setCategoriaId(c.id);
                }}
              />
            </div>
            <div>
              <label className="label" htmlFor="pacf-desc">
                {t('procedimentoForm.description')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </label>
              <textarea
                id="pacf-desc"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                rows={3}
                className="input-field resize-none"
                placeholder={t('pacoteForm.descPlaceholder')}
              />
            </div>
          </div>
        </section>

        <section>
          <p className="eyebrow">
            {totalSessoes === 1 ? t('pacoteForm.sessionsOne') : t('pacoteForm.sessionsMany', { n: totalSessoes })}
            {' · '}
            {links.size === 1 ? t('pacoteForm.servicesOne') : t('pacoteForm.servicesMany', { n: links.size })}
          </p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('pacoteForm.includedServices')}</h2>
          {services.length > 6 && (
            <div className="mb-3">
              <CampoBusca
                placeholder={t('pacoteForm.searchService')}
                aria-label={t('pacoteForm.searchService')}
                value={search}
                onChange={setSearch}
              />
            </div>
          )}
          {filteredServices.length === 0 ? (
            <EmptyState variant="compact" icon={<VazioProcedimentos />} title={t('pacoteForm.noActiveServices')} />
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {filteredServices.map((s) => {
                const link = links.get(s.id);
                const isSelected = !!link;
                return (
                  <li key={s.id} className={cn('transition-colors', isSelected && 'bg-primary/5')}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isSelected}
                      onClick={() => togglePick(s.id)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left"
                    >
                      <span
                        className={cn(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                          isSelected ? 'border-primary bg-primary text-white' : 'border-divider'
                        )}
                        aria-hidden
                      >
                        {isSelected && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base font-semibold text-primary">{s.nome}</span>
                        <span className="num block text-sm text-ink-muted">
                          {moeda(s.preco)} · {s.duracaoMinutos} min
                        </span>
                      </span>
                    </button>
                    {isSelected && link && (
                      <div className="anim-swap px-4 pb-4 pl-12">
                        <p className="mb-2 text-sm text-ink-muted">{t('pacoteForm.sessionsOfService')}</p>
                        <GrupoDeslizante valor={link.quantidade} className="no-scrollbar fade-x -mr-4 flex gap-2 overflow-x-auto pr-4">
                          {SESSION_OPTIONS.map((n) => (
                            <button
                              key={n}
                              type="button"
                              aria-pressed={link.quantidade === n}
                              onClick={() => setQuantidade(s.id, n)}
                              className={cn(
                                'num press h-10 min-w-10 shrink-0 rounded-full border px-3 text-sm font-semibold transition-colors',
                                link.quantidade === n
                                  ? 'border-primary bg-primary text-white'
                                  : 'border-divider bg-bg-card text-ink hover:border-primary/40'
                              )}
                            >
                              <span className="relative">{n}</span>
                            </button>
                          ))}
                        </GrupoDeslizante>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <p className="eyebrow">{t('produtoForm.priceEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('procedimentoForm.price')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            {/* Lado a lado a partir de 360px; no celular o rótulo da promoção encurta para "· Opcional" caber na linha */}
            <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
              <MoneyInput
                label={t('pacoteForm.totalValueLabel')}
                value={valorTotal}
                error={errors.valorTotal}
                onChange={(v) => {
                  setValorTotal(v ?? 0);
                  if (errors.valorTotal) setErrors((p) => ({ ...p, valorTotal: undefined }));
                }}
                hint={valorAvulso > 0 ? t('pacoteForm.avulsoHint', { v: moeda(valorAvulso) }) : undefined}
              />
              <div className="min-w-0">
                <label className="label whitespace-nowrap" htmlFor="pacf-promo">
                  <span className="sm:hidden">{t('pacoteForm.promoShort')}</span>
                  <span className="hidden sm:inline">{t('pacoteForm.promoValue')}</span>{' '}
                  <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
                </label>
                <MoneyInput
                  id="pacf-promo"
                  value={precoPromocional}
                  onChange={setPrecoPromocional}
                  error={promoInvalida ? t('pacoteForm.promoLessThanTotal') : undefined}
                />
              </div>
            </div>
            {temPromo && (
              <div className="anim-swap grid grid-cols-2 gap-3">
                <Input
                  label={t('procedimentoForm.promoStart')}
                  type="date"
                  value={dataInicioPromocao}
                  onChange={(e) => setDataInicioPromocao(e.target.value)}
                />
                <Input
                  label={t('procedimentoForm.promoEnd')}
                  type="date"
                  value={dataFimPromocao}
                  onChange={(e) => setDataFimPromocao(e.target.value)}
                />
              </div>
            )}
            <p className="text-sm text-ink-muted">{t('pacoteForm.commissionNote')}</p>
          </div>
        </section>

        {/* Ativo: interruptor numa linha */}
        <button
          type="button"
          role="switch"
          aria-checked={ativo}
          onClick={() => setAtivo(!ativo)}
          className="flex w-full items-center gap-3 rounded-2xl bg-bg-card p-4 text-left shadow-card"
        >
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-primary">{t('pacoteForm.activePackage')}</p>
            <p className="text-sm text-ink-muted">{ativo ? t('pacoteForm.activeOn') : t('pacoteForm.activeOff')}</p>
          </div>
          <ToggleTrack checked={ativo} />
        </button>

        <StickyActionBar>
          <Button variant="cancel" onClick={() => navigate('/admin/servicos?aba=pacotes')} disabled={saving}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
            {isEdit ? t('comum.saveChanges') : t('pacoteForm.createBtn')}
          </Button>
        </StickyActionBar>
      </div>
    </div>
  );
}
