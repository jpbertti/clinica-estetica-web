import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Camera,
  ChevronDown,
  ChevronRight,
  DollarSign,
  Layers,
  Percent,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';
import { packagesRepo } from '@/repositories/packages';
import { servicesRepo } from '@/repositories/services';
import { useAuth } from '@/stores/auth';
import type { PacoteTemplateModel, ServiceModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { currency } from '@/utils/format';
import { cn } from '@/lib/cn';

/** Máscara monetária "0,00" — digitação da direita para a esquerda (em centavos). */
function parseCurrency(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) / 100 : 0;
}
function numberToCurrency(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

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
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const { state } = useLocation() as { state: LocationState | null };
  const initial = state?.pacote ?? null;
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
    initial?.dataInicioPromocao?.slice(0, 10) ?? ''
  );
  const [dataFimPromocao, setDataFimPromocao] = useState<string>(
    initial?.dataFimPromocao?.slice(0, 10) ?? ''
  );
  const [comissaoPercentual, setComissaoPercentual] = useState<number>(
    Number(initial?.comissaoPercentual ?? 0)
  );
  const [ativo, setAtivo] = useState<boolean>(initial?.ativo ?? true);
  const [imagemUrl, setImagemUrl] = useState<string | null>(initial?.imagemUrl ?? null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const [services, setServices] = useState<ServiceModel[]>([]);
  const [categorias, setCategorias] = useState<{ id: string; nome: string }[]>([]);
  const [search, setSearch] = useState('');
  const [links, setLinks] = useState<Map<string, ServiceLink>>(() => {
    const map = new Map<string, ServiceLink>();
    (initial?.servicos ?? []).forEach((s) => {
      map.set(s.servicoId, { servicoId: s.servicoId, quantidade: s.quantidade });
    });
    return map;
  });
  const [expanded, setExpanded] = useState<Set<string>>(new Set(links.keys()));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ titulo?: string; valorTotal?: string }>({});

  useEffect(() => {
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
      } catch (e: any) {
        toast.error(e?.message ?? 'Erro ao carregar dados.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const onImageFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Imagem inválida.');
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

  const totalSessoes = useMemo(() => {
    return Array.from(links.values()).reduce((acc, l) => acc + l.quantidade, 0);
  }, [links]);

  const togglePick = (svcId: string) => {
    setLinks((prev) => {
      const next = new Map(prev);
      if (next.has(svcId)) next.delete(svcId);
      else next.set(svcId, { servicoId: svcId, quantidade: 5 });
      return next;
    });
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(svcId)) next.delete(svcId);
      else next.add(svcId);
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
    if (!titulo.trim()) newErrors.titulo = 'Este campo é obrigatório';
    if (valorTotal <= 0) newErrors.valorTotal = 'Este campo é obrigatório';
    if (newErrors.titulo || newErrors.valorTotal) {
      setErrors(newErrors);
      return;
    }
    if (links.size === 0) {
      toast.error('Selecione ao menos um serviço para o pacote.');
      return;
    }
    if (precoPromocional != null && precoPromocional >= valorTotal) {
      toast.error('Preço promocional deve ser menor que o valor total.');
      return;
    }
    setSaving(true);
    try {
      let imagem = imagemUrl;
      if (imageFile) {
        imagem = await servicesRepo.uploadServiceImage(imageFile);
      }
      const payload: Partial<PacoteTemplateModel> = {
        titulo: titulo.trim(),
        descricao: descricao.trim() || null,
        valorTotal,
        quantidadeSessoes: totalSessoes,
        imagemUrl: imagem,
        categoriaId: categoriaId || null,
        ativo,
        comissaoPercentual,
        precoPromocional,
        dataInicioPromocao: dataInicioPromocao || null,
        dataFimPromocao: dataFimPromocao || null,
      };
      const items = Array.from(links.values());
      if (isEdit && initial) {
        await packagesRepo.updateTemplate(initial.id, payload);
        await packagesRepo.replaceTemplateServices(
          initial.id,
          items.map((i) => ({ servicoId: i.servicoId, quantidade: i.quantidade }))
        );
        toast.success('Pacote atualizado.');
      } else {
        if (!clinicaAtivaId) {
          toast.error('Selecione uma clínica.');
          return;
        }
        const created = await packagesRepo.createTemplate(clinicaAtivaId, payload);
        const newId = (created as any).id;
        if (newId) {
          await packagesRepo.replaceTemplateServices(
            newId,
            items.map((i) => ({ servicoId: i.servicoId, quantidade: i.quantidade }))
          );
        }
        toast.success('Pacote criado.');
      }
      navigate('/admin/servicos');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao salvar pacote.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader
        title={isEdit ? 'Editar Pacote' : 'Novo Pacote'}
      />

      <div className="grid gap-6 md:grid-cols-3">
        {/* Coluna lateral */}
        <div className="flex flex-col gap-6 md:col-span-1">
        <Card className="flex flex-col items-center">
          <div className="relative">
            <div className="h-32 w-32 overflow-hidden rounded-2xl border-4 border-white shadow-elev">
              {imagePreview || imagemUrl ? (
                <img src={imagePreview ?? imagemUrl ?? ''} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-soft-gold">
                  <Layers className="h-12 w-12 text-accent" />
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="absolute bottom-0 right-0 flex h-10 w-10 items-center justify-center rounded-full border-4 border-white bg-accent text-white shadow-card hover:opacity-90"
            >
              <Camera className="h-4 w-4" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => onImageFile(e.target.files?.[0] ?? null)}
            />
          </div>

          <div className="mt-6 w-full rounded-lg bg-bg px-4 py-3">
            <label className="flex items-center justify-between text-sm">
              <span className="font-semibold text-primary">Pacote ativo</span>
              <input
                type="checkbox"
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
                className="h-5 w-5 accent-primary"
              />
            </label>
          </div>

          <div className="mt-3 w-full rounded-lg bg-soft-green px-4 py-3 text-center">
            <p className="text-[11px] uppercase tracking-widest text-primary/70">Total de sessões</p>
            <p className="font-display text-3xl font-bold text-primary">{totalSessoes}</p>
            <p className="text-xs text-ink-muted">somadas dos serviços</p>
          </div>
        </Card>

          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg text-primary">Serviços incluídos</h3>
              <span className="text-xs text-ink-muted">
                {links.size} serviço{links.size === 1 ? '' : 's'} selecionado{links.size === 1 ? '' : 's'}
              </span>
            </div>
            <Input
              leftIcon={<Search className="h-4 w-4" />}
              placeholder="Buscar serviço..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <ul className="mt-3 divide-y divide-divider">
              {filteredServices.map((s) => {
                const link = links.get(s.id);
                const isSelected = !!link;
                const isExpanded = expanded.has(s.id);
                return (
                  <li key={s.id}>
                    <div
                      className={cn(
                        'flex items-center gap-3 py-3 transition',
                        isSelected && 'bg-primary/5'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => togglePick(s.id)}
                        className="h-5 w-5 accent-primary"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="truncate font-semibold text-primary">{s.nome}</p>
                        <p className="text-xs text-ink-muted">
                          {currency(s.preco)} · {s.duracaoMinutos} min
                        </p>
                      </div>
                      {isSelected && (
                        <button
                          onClick={() =>
                            setExpanded((prev) => {
                              const next = new Set(prev);
                              if (next.has(s.id)) next.delete(s.id);
                              else next.add(s.id);
                              return next;
                            })
                          }
                          className="rounded-md p-2 text-ink-muted hover:bg-bg hover:text-primary"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      )}
                    </div>
                    {isSelected && isExpanded && link && (
                      <div className="px-2 pb-3">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                          Sessões deste serviço no pacote
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {SESSION_OPTIONS.map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setQuantidade(s.id, n)}
                              className={cn(
                                'rounded-md border px-3 py-1 text-xs font-bold transition',
                                link.quantidade === n
                                  ? 'border-primary bg-primary text-white'
                                  : 'border-divider bg-white text-primary hover:bg-bg'
                              )}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
              {filteredServices.length === 0 && (
                <li className="py-6 text-center text-sm text-ink-muted">
                  <Sparkles className="mx-auto h-8 w-8 opacity-30" />
                  Nenhum serviço ativo encontrado.
                </li>
              )}
            </ul>
          </Card>
        </div>

        {/* Form principal */}
        <div className="space-y-4 md:col-span-2">
          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">Informações</h3>
            <div className="space-y-3">
              <Input
                label="Título do pacote *"
                value={titulo}
                error={errors.titulo}
                onChange={(e) => {
                  setTitulo(e.target.value);
                  if (errors.titulo) setErrors((p) => ({ ...p, titulo: undefined }));
                }}
              />
              <div>
                <label className="label">Categoria</label>
                <select
                  value={categoriaId}
                  onChange={(e) => setCategoriaId(e.target.value)}
                  className="input-field"
                >
                  <option value="">Selecione...</option>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Descrição</label>
                <textarea
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  rows={4}
                  className="input-field resize-none"
                  placeholder="Detalhes do pacote..."
                />
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">Preço e comissão</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <Input
                label="Valor total *"
                type="text"
                inputMode="numeric"
                value={valorTotal ? numberToCurrency(valorTotal) : ''}
                error={errors.valorTotal}
                onChange={(e) => {
                  setValorTotal(parseCurrency(e.target.value));
                  if (errors.valorTotal) setErrors((p) => ({ ...p, valorTotal: undefined }));
                }}
                placeholder="0,00"
                leftIcon={<DollarSign className="h-4 w-4" />}
              />
              <Input
                label="Valor promocional"
                type="text"
                inputMode="numeric"
                value={
                  precoPromocional != null && precoPromocional > 0
                    ? numberToCurrency(precoPromocional)
                    : ''
                }
                onChange={(e) => {
                  const d = e.target.value.replace(/\D/g, '');
                  setPrecoPromocional(d ? parseCurrency(e.target.value) : null);
                }}
                placeholder="0,00"
                leftIcon={<DollarSign className="h-4 w-4" />}
                hint="Opcional"
              />
              <Input
                label="Comissão profissional"
                type="text"
                inputMode="numeric"
                value={numberToCurrency(comissaoPercentual)}
                onChange={(e) => setComissaoPercentual(parseCurrency(e.target.value))}
                rightIcon={<Percent className="h-3.5 w-3.5" />}
              />
            </div>
            {precoPromocional != null && precoPromocional > 0 && (
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <Input
                  label="Início da promoção"
                  type="date"
                  value={dataInicioPromocao}
                  onChange={(e) => setDataInicioPromocao(e.target.value)}
                />
                <Input
                  label="Fim da promoção"
                  type="date"
                  value={dataFimPromocao}
                  onChange={(e) => setDataFimPromocao(e.target.value)}
                />
              </div>
            )}
          </Card>

        </div>
      </div>

      <div className="mt-6 flex justify-end gap-3">
        <Button
          variant="text"
          onClick={() => navigate('/admin/servicos')}
          disabled={saving}
          className="text-accent hover:bg-accent/10"
        >
          Cancelar
        </Button>
        <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
          {isEdit ? 'Salvar alterações' : 'Criar pacote'}
        </Button>
      </div>
    </div>
  );
}
